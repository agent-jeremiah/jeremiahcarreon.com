<?php

return [

    // The paths of the sample data.
    'data' => [
        'ehr' => base_path('data/ehr.json'),
        'recorded_model_reply' => base_path('data/recorded-pick.json'),
        'letter' => base_path('data/letter.txt'),
    ],

    // The EHR is asked over HTTP. In this sample the address is a fake
    // that answers from data/ehr.json. The .test domain never resolves,
    // and the container has no network. The client waits this long for an
    // answer, and then gives up. That timeout is what "no answer" means.
    'ehr' => [
        'name' => 'Sample EHR',
        'url' => 'http://ehr.sample.test',
        'timeout_seconds' => 5,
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
