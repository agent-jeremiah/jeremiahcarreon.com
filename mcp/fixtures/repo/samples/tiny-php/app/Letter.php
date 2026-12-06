<?php

// A stand-in for a real sample file. The MCP server's tests read it.
final class Letter
{
    public function __construct(public readonly string $medication)
    {
    }
}
