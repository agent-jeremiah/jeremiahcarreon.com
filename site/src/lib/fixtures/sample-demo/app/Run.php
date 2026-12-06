<?php

// A small stand-in for a sample's flow, for the tests.
final class Run
{
    public function go(): array
    {
        // step: press
        $request = ['patient' => 'Pat Example'];
        // end step

        // step: request
        $record = $this->ehr->ask($request);
        // end step

        // step: watch
        if ($record === null) {
            // step: alert
            $this->alert('Ask the EHR');
            // end step
        }
        // end step

        return [$record];
    }
}
