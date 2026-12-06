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

    // The timed run starts the job for each member due, on this cron
    // schedule: every Monday at nine in the morning. A check every minute
    // catches up a run missed while the machine was off, once.
    'schedule' => '0 9 * * 1',

    // The members the timed run starts the job for. Here it is the one
    // sample member. A clinic would read this from its own list of renewals.
    'due' => ['SAMPLE-0001'],

    // The model that picks the fields.
    'model' => [
        // The record fields the pick step may hand the model. No other
        // field reaches it. Here these are the fields the letter needs.
        'may_read' => ['patient', 'member', 'plan', 'condition', 'requested', 'tried'],
        // The most one pick may cost, in US dollars. If asking would cost
        // more, the model is not asked, and a person is told. The recorded
        // reply calls no model and costs nothing.
        'max_cost' => 1.00,
    ],

    // Where a letter may go. Each plan on the list, and the ways it takes
    // letters. A letter for anywhere else is refused before it is sent.
    'send' => [
        'allowed' => [
            'Sample Health Plan' => ['fax'],
        ],
        // Also file a copy of the sent letter in the patient's record in
        // the EHR. Off here, so the sample's traces show the letter only.
        'copy_to_record' => false,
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
