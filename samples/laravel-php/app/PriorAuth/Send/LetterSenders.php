<?php

namespace App\PriorAuth\Send;

use RuntimeException;

/** The ways a letter can go out, found by name. */
final class LetterSenders
{
    /** @var array<string, LetterSender> */
    private array $byName = [];

    public function __construct(LetterSender ...$senders)
    {
        foreach ($senders as $sender) {
            $this->byName[$sender->name()] = $sender;
        }
    }

    public function for(string $name): LetterSender
    {
        return $this->byName[$name]
            ?? throw new RuntimeException("There is no way to send a letter by {$name}.");
    }
}
