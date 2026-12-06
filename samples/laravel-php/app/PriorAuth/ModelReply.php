<?php

namespace App\PriorAuth;

/**
 * The model that picks the fields the letter needs. The sample uses a
 * recorded reply, RecordedModelReply, and calls no model. A live system
 * would put a real model behind this, and the job would not change.
 */
interface ModelReply
{
    /** The name to show in the trace, such as "recorded model reply". */
    public function name(): string;

    /**
     * What asking the model about these fields would cost, in US dollars,
     * before it is asked. The job checks it against max_cost.
     *
     * @param  array<string, string>  $seen
     */
    public function cost(array $seen): float;

    /**
     * The fields the letter needs, in order. The model is handed only the
     * fields it may read, never the whole record.
     *
     * @param  array<string, string>  $seen
     * @return list<string>
     *
     * @throws ModelDown when the model gives no answer
     * @throws ModelRefused when the model will not answer
     */
    public function pick(array $seen): array;
}
