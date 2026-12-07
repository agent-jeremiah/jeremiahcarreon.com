<?php

namespace App;

use RuntimeException;

/**
 * The resume file, read as it is. The page takes the owner's name, title,
 * contact details, and links from here, and nowhere else.
 */
final class Resume
{
    private function __construct(private readonly array $data) {}

    public static function load(string $path): self
    {
        $json = @file_get_contents($path);
        if ($json === false) {
            throw new RuntimeException("The resume file is missing at $path.");
        }

        return new self(json_decode($json, true, flags: JSON_THROW_ON_ERROR));
    }

    public static function current(): self
    {
        return self::load(config('portfolio.resume'));
    }

    public function name(): string
    {
        return $this->data['basics']['name'];
    }

    public function label(): string
    {
        return $this->data['basics']['label'];
    }

    public function email(): string
    {
        return $this->data['basics']['email'];
    }

    public function availability(): string
    {
        return $this->data['basics']['custom']['jeremiahcarreon.com']['availability'];
    }

    /**
     * The profile links, by network name, such as "GitHub".
     *
     * @return array<string, string>
     */
    public function profiles(): array
    {
        return array_column($this->data['basics']['profiles'], 'url', 'network');
    }
}
