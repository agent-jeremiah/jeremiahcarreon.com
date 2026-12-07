<?php

namespace Tests\Support;

use Dom\HTMLDocument;

/**
 * Reads a rendered page the way a visitor sees it: the text, not the markup.
 */
final class Page
{
    /** Attributes a visitor can see or hear, beside the text itself. */
    private const SEEN_ATTRIBUTES = ['alt', 'title', 'aria-label', 'placeholder'];

    public static function parse(string $html): HTMLDocument
    {
        return HTMLDocument::createFromString($html, LIBXML_NOERROR);
    }

    /**
     * The words a visitor can see or hear, one line per text run. Scripts and
     * styles are left out.
     */
    public static function visibleText(string $html): string
    {
        $doc = self::parse($html);
        foreach ($doc->querySelectorAll('script, style, template') as $hidden) {
            $hidden->remove();
        }
        $parts = [];
        foreach ($doc->querySelectorAll('*') as $element) {
            foreach (self::SEEN_ATTRIBUTES as $name) {
                if ($element->hasAttribute($name)) {
                    $parts[] = $element->getAttribute($name);
                }
            }
        }
        $parts[] = $doc->body?->textContent ?? '';

        return implode("\n", $parts);
    }

    /**
     * Every number written in a text, as written: "1,500+" gives "1,500",
     * "34.7s" gives "34.7", and "0-to-1" gives "0" and "1".
     *
     * @return list<string>
     */
    public static function numbersIn(string $text): array
    {
        preg_match_all('/\d+(?:[.,]\d+)*/', $text, $found);

        return $found[0];
    }

    /**
     * The numbers in a text that are neither in the allowed list nor in the
     * resume's own text.
     *
     * @param  list<string>  $allowed
     * @return list<string>
     */
    public static function unknownNumbers(string $text, string $resumeText, array $allowed): array
    {
        $known = array_merge(self::numbersIn($resumeText), $allowed);

        return array_values(array_unique(array_diff(self::numbersIn($text), $known)));
    }

    /**
     * Every string in a decoded JSON value, joined with line breaks.
     */
    public static function stringsOf(mixed $value): string
    {
        if (is_string($value)) {
            return $value;
        }
        if (is_array($value)) {
            return implode("\n", array_map(self::stringsOf(...), $value));
        }

        return '';
    }
}
