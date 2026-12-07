<?php

use App\Inspector;
use App\Resume;
use App\Systems;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => view('portfolio', [
    'resume' => Resume::current(),
    'workflows' => Inspector::workflows(),
    'systems' => Systems::all(),
]));
