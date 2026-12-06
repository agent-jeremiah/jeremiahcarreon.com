<?php

namespace App\PriorAuth;

use RuntimeException;

/**
 * Drafts the letter from data/letter.txt. Each blank in the template,
 * such as {patient}, is filled with a picked value.
 */
final class LetterTemplate
{
    public function __construct(private readonly string $file)
    {
    }

    /**
     * @param  array<string, string>  $values
     * @return array{to: string, subject: string, text: string}
     */
    public function draft(array $values): array
    {
        $template = file_get_contents($this->file);
        preg_match_all('/\{([a-z_]+)\}/', $template, $blanks);

        $fill = [];
        foreach (array_unique($blanks[1]) as $blank) {
            if (! array_key_exists($blank, $values)) {
                throw new RuntimeException("The letter needs {$blank}, and it was not picked.");
            }
            $fill['{'.$blank.'}'] = $values[$blank];
        }

        return [
            'to' => $values['plan'],
            'subject' => "Prior authorization for {$values['requested']}",
            'text' => strtr($template, $fill),
        ];
    }
}
