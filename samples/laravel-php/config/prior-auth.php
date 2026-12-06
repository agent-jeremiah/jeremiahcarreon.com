<?php

return [

    // Where the paths of the sample data live.
    'data' => [
        'ehr' => base_path('data/ehr.json'),
        'recorded_model_reply' => base_path('data/recorded-pick.json'),
        'letter' => base_path('data/letter.txt'),
    ],

    // Where the stuck alert goes, one route for each channel. The sample
    // sets no mail address and no phone number. Its three channels write
    // to a local outbox, so a route is never used. See AppServiceProvider.
    'alerts' => [
        'slack' => env('PRIOR_AUTH_ALERT_SLACK', '#prior-auth'),
        'mail' => env('PRIOR_AUTH_ALERT_MAIL', ''),
        'vonage' => env('PRIOR_AUTH_ALERT_SMS', ''),
    ],

];
