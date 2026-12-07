<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use Tests\Support\Page;

/**
 * The number check is only as good as the way it finds numbers. These hold
 * that part on its own.
 */
class PageTest extends TestCase
{
    public function test_it_finds_numbers_as_they_are_written(): void
    {
        $this->assertSame(
            ['1,500', '34.7', '3.2', '0', '1', '90', '8,000'],
            Page::numbersIn('1,500+ dealers, 34.7s to 3.2s, 0-to-1, (>90% coverage), $8,000/month'),
        );
    }

    public function test_a_number_missing_from_the_resume_is_reported(): void
    {
        $resume = 'migrating 9,000+ indexed URLs';

        $this->assertSame(
            ['9,140'],
            Page::unknownNumbers('Indexed URLs migrated: 9,140, and 9,000+ kept', $resume, []),
        );
    }

    public function test_the_allow_list_lets_a_number_through(): void
    {
        $this->assertSame([], Page::unknownNumbers('Step 2', 'no numbers here', ['2']));
        $this->assertSame(['2'], Page::unknownNumbers('Step 2', 'no numbers here', []));
    }

    public function test_a_close_number_is_not_the_same_number(): void
    {
        // 90.8% is worked out from two numbers on the resume. It is not on it.
        $this->assertSame(['90.8'], Page::unknownNumbers('90.8% faster', 'over 90% coverage', []));
    }

    public function test_visible_text_skips_scripts_and_reads_labels(): void
    {
        $html = '<html><body><p>Seen 12</p><script>var hidden = 77;</script>'
            .'<button aria-label="Step 4">x</button><style>.a{width:55px}</style></body></html>';
        $text = Page::visibleText($html);

        $this->assertStringContainsString('Seen 12', $text);
        $this->assertStringContainsString('Step 4', $text);
        $this->assertStringNotContainsString('77', $text);
        $this->assertStringNotContainsString('55', $text);
    }

    public function test_strings_of_walks_nested_json(): void
    {
        $text = Page::stringsOf(['a' => 'one 1', 'b' => [['c' => 'two 2'], 3]]);

        $this->assertSame(['1', '2'], Page::numbersIn($text));
    }
}
