<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * The site's code view reads site.json and the step markers in the flow
 * file at build time. These tests hold both to the shape the site expects.
 */
class SiteFilesTest extends TestCase
{
    private function site(): array
    {
        return json_decode(file_get_contents(base_path('site.json')), true, 512, JSON_THROW_ON_ERROR);
    }

    public function test_site_json_names_the_sample_and_its_two_commands(): void
    {
        $site = $this->site();

        $this->assertSame(
            ['language', 'framework', 'beta', 'flow', 'files', 'run', 'test'],
            array_keys($site),
        );
        $this->assertSame('PHP', $site['language']);
        $this->assertSame('Laravel', $site['framework']);
        $this->assertFalse($site['beta']);
        $this->assertSame('docker compose run --rm sample php artisan prior-auth:run', $site['run']);
        $this->assertSame('docker compose run --rm sample php artisan test', $site['test']);
    }

    public function test_every_file_site_json_lists_exists_and_has_a_title(): void
    {
        $site = $this->site();

        $this->assertNotEmpty($site['files']);
        $this->assertSame($site['flow'], $site['files'][0]['path'], 'The flow file should be shown first.');
        foreach ($site['files'] as $file) {
            $this->assertSame(['path', 'title'], array_keys($file));
            $this->assertFileExists(base_path($file['path']));
            $this->assertNotSame('', trim($file['title']));
        }
    }

    public function test_the_flow_file_marks_each_step_once_in_the_order_it_runs(): void
    {
        $lines = file(base_path($this->site()['flow']), FILE_IGNORE_NEW_LINES);
        $opened = [];
        $open = null;

        foreach ($lines as $number => $line) {
            $where = 'line '.($number + 1);
            if (preg_match('#^\s*// step: ([a-z]+)$#', $line, $match)) {
                $this->assertNull($open, "A step opens inside the {$open} step at {$where}.");
                $open = $match[1];
                $opened[] = $open;
            } elseif (preg_match('#^\s*// end step$#', $line)) {
                $this->assertNotNull($open, "A step ends that never opened at {$where}.");
                $open = null;
            } else {
                $this->assertStringNotContainsString('// step:', $line, "A marker shares {$where} with code.");
                $this->assertStringNotContainsString('// end step', $line, "A marker shares {$where} with code.");
            }
        }

        $this->assertNull($open, "The {$open} step never ends.");
        $this->assertSame(
            ['press', 'request', 'watch', 'alert', 'retry', 'answer', 'pick', 'letter', 'send'],
            $opened,
        );
    }

    public function test_each_marked_step_writes_its_own_beat_to_the_trace(): void
    {
        // So the site can light the lines for any beat in the trace.
        $text = file_get_contents(base_path($this->site()['flow']));
        preg_match_all('#// step: ([a-z]+)\n(.*?)// end step#s', $text, $blocks, PREG_SET_ORDER);

        $this->assertCount(9, $blocks);
        foreach ($blocks as [, $step, $body]) {
            $this->assertStringContainsString("beat('{$step}'", $body, "The {$step} step writes no beat of its own.");
        }
    }

    public function test_the_sample_data_holds_no_number_but_the_member_id(): void
    {
        foreach (['data/ehr.json', 'data/recorded-pick.json', 'data/letter.txt'] as $file) {
            $text = str_replace('SAMPLE-0001', '', file_get_contents(base_path($file)));
            $this->assertDoesNotMatchRegularExpression('/\d/', $text, "{$file} holds a number.");
        }
    }

    public function test_the_recorded_model_reply_says_what_it_is(): void
    {
        $reply = json_decode(file_get_contents(base_path('data/recorded-pick.json')), true);

        $this->assertStringContainsString('recorded model reply', $reply['note']);
        $this->assertStringContainsString('No model is called', $reply['note']);
    }
}
