<?php

namespace App\PriorAuth;

use RuntimeException;

/**
 * The agent's pick of the fields the letter needs. In a live system a
 * model would make this pick. Here it is a recorded model reply, read from
 * data/recorded-pick.json. No model is called and no API key is used.
 */
final class RecordedModelReply
{
    public function __construct(private readonly string $file)
    {
    }

    /**
     * The fields the recorded model reply names, with their values from
     * the record, in the order the reply gives them.
     *
     * @param  array<string, string>  $record
     * @return array<string, string>
     */
    public function pick(array $record): array
    {
        $reply = json_decode(file_get_contents($this->file), true, 512, JSON_THROW_ON_ERROR);
        $picked = [];

        foreach ($reply['reply']['fields'] as $field) {
            // A model can name a field that is not there. The code checks
            // the reply and never trusts it blindly.
            if (! array_key_exists($field, $record)) {
                throw new RuntimeException("The recorded model reply names {$field}, and the record has no such field.");
            }
            $picked[$field] = $record[$field];
        }

        return $picked;
    }
}
