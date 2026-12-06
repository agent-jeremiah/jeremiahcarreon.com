<?php

use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

// The sample has no web pages. It is three artisan commands and their tests.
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
        // The scheduler keeps its locks in the database, where every
        // process that shares it can see them.
        $schedule->useCache('locks');

        $schedule->command('prior-auth:check-signatures')->hourly();

        // The timed run, at the time in config/prior-auth.php. It never
        // starts while the last is still going.
        $schedule->command('prior-auth:run-due')->cron(config('prior-auth.schedule'))->withoutOverlapping();

        // When the machine was off at a timed run, the first check after it
        // is back runs it once to catch up. Otherwise the check does nothing.
        $schedule->command('prior-auth:run-due --catch-up')->everyMinute()->withoutOverlapping();
    })->create();
