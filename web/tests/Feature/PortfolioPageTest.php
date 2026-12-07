<?php

namespace Tests\Feature;

use Dom\HTMLDocument;
use Dom\Node;
use Tests\Support\Page;
use Tests\TestCase;

class PortfolioPageTest extends TestCase
{
    /**
     * Numbers the page may show that are not in the resume file.
     * Only the step counters in the inspector: no workflow has more than five
     * steps. Every other number must be in data/resume.json.
     */
    private const ALLOWED_NUMBERS = ['1', '2', '3', '4', '5'];

    private function resumeData(): array
    {
        return json_decode(file_get_contents(base_path('../data/resume.json')), true, flags: JSON_THROW_ON_ERROR);
    }

    private function html(): string
    {
        $response = $this->get('/');
        $response->assertOk();

        return $response->getContent();
    }

    private function doc(): HTMLDocument
    {
        return Page::parse($this->html());
    }

    public function test_the_page_renders_every_section(): void
    {
        $doc = $this->doc();

        $this->assertNotNull($doc->querySelector('nav[data-section="nav"]'));
        $this->assertNotNull($doc->querySelector('#hero h1'));
        $this->assertCount(3, $doc->querySelectorAll('#hero [data-proof]'));
        $this->assertNotNull($doc->querySelector('#inspector'));
        $this->assertNotNull($doc->querySelector('#systems'));
        $this->assertNotNull($doc->querySelector('#how'));
        $this->assertNotNull($doc->querySelector('footer[data-section="footer"]'));

        foreach (['#inspector', '#systems', '#how'] as $id) {
            $this->assertNotNull(
                $doc->querySelector('nav[data-section="nav"] a[href="'.$id.'"]'),
                "The nav links to $id.",
            );
        }
    }

    public function test_the_inspector_holds_four_workflows_each_with_steps(): void
    {
        $workflows = $this->doc()->querySelectorAll('#inspector [data-workflow]');

        $this->assertCount(4, $workflows);
        foreach ($workflows as $workflow) {
            $name = $workflow->getAttribute('data-workflow');
            $steps = $workflow->querySelectorAll('[data-step]');
            $this->assertGreaterThanOrEqual(3, $steps->length, "$name has at least three steps.");
            $this->assertLessThanOrEqual(5, $steps->length, "$name has at most five steps, as the allow list assumes.");
            $this->assertNotNull($workflow->querySelector('[data-resume-line]'), "$name says what the resume says about it.");
            foreach ($steps as $step) {
                $this->assertNotNull($step->querySelector('[data-step-payload]'), "Each step of $name shows its payload.");
                $this->assertNotNull($step->querySelector('[data-step-kind]'), "Each step of $name says who or what does it.");
            }
        }
    }

    public function test_the_inspector_says_it_is_an_illustration_before_anything_else(): void
    {
        $doc = $this->doc();
        $notice = $doc->querySelector('#inspector [data-illustration-notice]');

        $this->assertNotNull($notice);
        $this->assertStringContainsStringIgnoringCase('illustration', $notice->textContent);
        $this->assertStringContainsStringIgnoringCase('invented', $notice->textContent);

        // The notice comes before the first workflow in the page's order.
        $first = $doc->querySelector('#inspector [data-workflow]');
        $this->assertSame(
            Node::DOCUMENT_POSITION_FOLLOWING,
            $notice->compareDocumentPosition($first) & Node::DOCUMENT_POSITION_FOLLOWING,
        );
    }

    public function test_four_production_systems_are_shown(): void
    {
        $systems = $this->doc()->querySelectorAll('#systems [data-system]');

        $this->assertCount(4, $systems);
        $names = array_map(fn ($s) => $s->getAttribute('data-system'), iterator_to_array($systems));
        $this->assertSame(['erp', 'order-to-cash', 'storefront', 'security-audit'], $names);
    }

    public function test_the_saving_from_the_order_system_stays_off_the_erp_card(): void
    {
        // The $96K a year came from bringing the outsourced order management
        // system in-house, at the earlier job. It is not the ERP migration's.
        $erp = $this->doc()->querySelector('#systems [data-system="erp"]');

        $this->assertStringNotContainsString('96', $erp->textContent);
        $this->assertStringNotContainsString('8,000', $erp->textContent);
    }

    public function test_every_number_is_in_the_resume_or_the_allow_list(): void
    {
        $text = Page::visibleText($this->html());
        $resume = Page::stringsOf($this->resumeData());

        $this->assertSame([], Page::unknownNumbers($text, $resume, self::ALLOWED_NUMBERS));

        // The check above would pass on a page with no numbers. These prove it
        // read the real ones.
        $found = Page::numbersIn($text);
        foreach (['1,500', '83', '40', '4,800', '90', '34.7', '3.2', '2,893', '9,000', '12'] as $number) {
            $this->assertContains($number, $found, "The page shows $number.");
        }
    }

    public function test_contact_details_and_links_come_from_the_resume(): void
    {
        $basics = $this->resumeData()['basics'];
        $doc = $this->doc();

        $this->assertNotNull($doc->querySelector('a[href="mailto:'.$basics['email'].'"]'));
        foreach ($basics['profiles'] as $profile) {
            $this->assertNotNull(
                $doc->querySelector('a[href="'.$profile['url'].'"]'),
                "The page links to {$profile['network']}.",
            );
        }

        // Every outside link on the page is one of those.
        $allowed = array_merge(['mailto:'.$basics['email']], array_column($basics['profiles'], 'url'));
        foreach ($doc->querySelectorAll('a[href]') as $link) {
            $href = $link->getAttribute('href');
            if (str_starts_with($href, '#') || str_starts_with($href, '/')) {
                continue;
            }
            $this->assertContains($href, $allowed, "$href is a link the resume names.");
        }
    }

    public function test_the_page_reads_the_resume_file_at_request_time(): void
    {
        $data = $this->resumeData();
        $data['basics']['email'] = 'someone@example.com';
        $data['basics']['label'] = 'A label only this test uses';
        $path = tempnam(sys_get_temp_dir(), 'resume');
        file_put_contents($path, json_encode($data));
        config(['portfolio.resume' => $path]);

        try {
            $html = $this->html();
        } finally {
            unlink($path);
        }

        $this->assertStringContainsString('mailto:someone@example.com', $html);
        $this->assertStringNotContainsString('me@jeremiahcarreon.com', $html);
        $this->assertStringContainsString('A label only this test uses', $html);
    }

    public function test_words_that_must_not_appear(): void
    {
        $text = Page::visibleText($this->html());

        $banned = [
            '/production trace/i' => 'the inspector is an illustration',
            '/\blive\b/i' => 'nothing on the page is live',
            '/Menifee/' => 'the city shows only in the resume formats',
            '/remediated/i' => 'the resume says he gave remediation steps',
            '/QuickBooks Online/' => 'the resume says QuickBooks Desktop',
            '/data warehouse/i' => 'not on the resume',
            '/latency/i' => 'nobody measured one',
            '/FHIR R\d/' => 'the resume names no FHIR version',
            '/—/u' => 'no em dashes',
            '/;/' => 'no semicolons',
        ];
        foreach ($banned as $pattern => $why) {
            $this->assertDoesNotMatchRegularExpression($pattern, $text, $why);
        }
    }

    public function test_there_is_no_mcp_tool_section_yet(): void
    {
        $doc = $this->doc();
        $text = Page::visibleText($this->html());

        $this->assertNull($doc->querySelector('[id*="mcp" i]'));
        $this->assertNull($doc->querySelector('a[href*="mcp" i]'));
        $this->assertDoesNotMatchRegularExpression('/free (mcp )?tool|automation builder|connect my mcp/i', $text);
    }

    public function test_the_page_asks_no_other_site_for_anything(): void
    {
        $doc = $this->doc();

        $loaded = $doc->querySelectorAll('script[src], link[href], img[src], source[src], iframe[src], video[src], audio[src]');
        $this->assertGreaterThan(0, $loaded->length);
        foreach ($loaded as $element) {
            $url = $element->getAttribute('src') ?: $element->getAttribute('href');
            $this->assertMatchesRegularExpression('#^/[^/]#', $url, "$url is served by this app.");
        }

        $css = file_get_contents(resource_path('css/app.css'));
        $this->assertDoesNotMatchRegularExpression('#url\(\s*["\']?(https?:)?//#i', $css);
        preg_match_all('#url\(\s*["\']?(/[^"\')]+)#', $css, $fonts);
        $this->assertNotEmpty($fonts[1]);
        foreach ($fonts[1] as $file) {
            $this->assertFileExists(public_path($file));
        }
    }

    public function test_no_route_sets_a_cookie(): void
    {
        // The site has no forms and no sign-in, so it has no reason to set one.
        foreach (['/', '/up'] as $path) {
            $response = $this->get($path);
            $response->assertOk();
            $this->assertSame([], $response->headers->getCookies(), "$path sets no cookie.");
            $this->assertFalse($response->headers->has('Set-Cookie'), "$path sends no Set-Cookie header.");
        }
    }

    public function test_the_city_is_not_on_the_page_but_the_region_is(): void
    {
        $text = Page::visibleText($this->html());

        $this->assertStringContainsString('Southern California', $text);
        $this->assertStringNotContainsString($this->resumeData()['basics']['location']['city'], $text);
    }
}
