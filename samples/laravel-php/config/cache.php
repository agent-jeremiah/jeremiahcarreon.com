<?php

// The cache lives in memory for one run. The queue worker reads it to see
// whether it was told to restart.
return [

    'default' => env('CACHE_STORE', 'array'),

    'stores' => [
        'array' => [
            'driver' => 'array',
            'serialize' => false,
        ],
    ],

];
