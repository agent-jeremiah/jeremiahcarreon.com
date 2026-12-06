<?php

namespace App\PriorAuth;

/**
 * Where the alert channels write in this sample. Nothing in it is sent.
 */
final class Outbox
{
    /** @var list<array{channel: string, text: string}> */
    public array $messages = [];
}
