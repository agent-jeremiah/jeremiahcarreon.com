<?php

namespace App\PriorAuth;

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
     * The fields the recorded model reply names, in its order.
     *
     * @return list<string>
     */
    public function fields(): array
    {
        $reply = json_decode(file_get_contents($this->file), true, 512, JSON_THROW_ON_ERROR);

        return $reply['reply']['fields'];
    }
}
