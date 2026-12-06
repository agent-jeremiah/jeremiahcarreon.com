<?php

// The cache lives in memory for one run. The queue worker reads it to see
// whether it was told to restart. Locks live in the database.
return [

    'default' => env('CACHE_STORE', 'array'),

    'stores' => [
        'array' => [
            'driver' => 'array',
            'serialize' => false,
        ],

        // Locks that every process sharing the database can see. The timed
        // run and the scheduler take theirs here, so a run never starts
        // while the last is still going, even from another process.
        'locks' => [
            'driver' => 'database',
            'connection' => null,
            'table' => 'cache',
            'lock_table' => 'cache_locks',
            'prefix' => '',
        ],
    ],

];
