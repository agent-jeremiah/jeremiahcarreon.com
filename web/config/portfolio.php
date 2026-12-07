<?php

return [
    // The one source of every fact on the page. It sits at the root of the
    // repo, beside this app, and the page reads it on each request.
    'resume' => env('RESUME_PATH', base_path('../data/resume.json')),
];
