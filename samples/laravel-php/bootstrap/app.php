<?php

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

// The sample has no web pages. It is two artisan commands and their tests.
return Application::configure(basePath: dirname(__DIR__))
    ->withMiddleware(function (Middleware $middleware): void {
        //
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })
    // Laravel's scheduler checks every hour for letters nobody signed in
    // time. In a real system, cron runs "php artisan schedule:run" each
    // minute, and the scheduler starts what is due.
    ->withSchedule(function (Schedule $schedule): void {
        $schedule->command('prior-auth:check-signatures')->hourly();
    })->create();
