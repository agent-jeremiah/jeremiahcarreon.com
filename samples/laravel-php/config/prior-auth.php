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
        // When the EHR says to wait, the job waits as long as it was told,
        // up to this long. A longer wait stops the job and tells a person.
        'max_wait_seconds' => 60,
    ],

    // A drafted letter should be signed or declined within this time. The
    // signature check marks a letter overdue after it and tells a person.
    'sign_within_hours' => 24,

    // Where the stuck alert goes, one route for each channel. The sample
    // sets no mail address and no phone number. Its three channels write
    // to a local outbox, so a route is never used. See AppServiceProvider.
    'alerts' => [
        'slack' => env('PRIOR_AUTH_ALERT_SLACK', '#prior-auth'),
        'mail' => env('PRIOR_AUTH_ALERT_MAIL', ''),
        'vonage' => env('PRIOR_AUTH_ALERT_SMS', ''),
    ],

];
