---
title: "Losing a dev database three times in two days"
date: 2026-04-03
when: "April 3 to 4, 2026"
summary: "A browser test run emptied the development database, in spite of a settings file added to keep the two apart. Then a Docker image swap cost the data twice more. A guard, a data folder I can see, and a backup script came out of it."
chapter: "The ERP rewrite"
review: true
---

## The database worth protecting

By Friday, April 3, the new ERP had a development database with real history in it. That is the copy I built and tested against. There was no production yet. The agent had imported the old system's orders, dealers, products, shipments and returns.

I had set two rules that week. On March 31 I ruled out fake seed data. Real data came from the import and nowhere else. On the night of April 2 I added that any fix made by hand also had to go into the import. An empty database plus one import run had to rebuild everything.

So the command that empties the database was a normal tool. It is `migrate:fresh`. It drops every table and builds them again, empty. It was step one of my own rebuild routine.

## Loss one: the browser tests

That afternoon the agent added browser tests. They drive a real browser through the app the way a person clicks. The tool was Laravel Dusk. It went in at 3:10pm. By 5:28pm there were 64 tests. At 6:31pm a commit said they were "100% passing (415 total tests)". Its message listed a new settings file "for test database isolation".

Before, the top of one browser test:

```php
namespace Tests\Browser;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Laravel\Dusk\Browser;
use Tests\DuskTestCase;
use Tests\Traits\CreatesTestTenancy;

class AuthenticationTest extends DuskTestCase
{
    use DatabaseMigrations, CreatesTestTenancy;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpTenancy();
    }
```

`DatabaseMigrations` is a helper from the framework. It runs `migrate:fresh` before every test. That is right for a test database. All ten test files used it.

It did not run on a test database. The fix commit names the cause:

> Dusk's .env file swap only affects the host filesystem, not running containers.

Dusk swapped in its own settings file for the run. The app ran in a Docker container, a sealed box for one service. The container had read its settings at startup and kept them. So the tests emptied the dev database, and the import was gone.

## The guard

The fix landed at 8:03pm.

After, the guard:

```php
    public static function register(): void
    {
        if (app()->runningUnitTests()) return;
        if (app()->environment('testing')) return;

        app('events')->listen('Illuminate\Console\Events\CommandStarting', function ($event) {
            if (! str_contains($event->command ?? '', 'migrate:fresh')) return;

            // Check if the database has significant data
            try {
                $orderCount = DB::table('orders')->count();
                $userCount = DB::table('users')->count();

                if ($orderCount > 100 || $userCount > 10) {
                    echo "\n\033[41;37m  BLOCKED: migrate:fresh on a database with {$orderCount} orders and {$userCount} users.  \033[0m\n";
                    echo "\033[33m  This looks like production data. migrate:fresh will DELETE ALL DATA.\033[0m\n";
                    // ...

                    if (! env('ALLOW_FRESH', false)) {
                        exit(1);
                    }
                }
            } catch (\Throwable) {
                // Table doesn't exist yet — safe to proceed
            }
        });
    }
```

It watched every console command. If the command was `migrate:fresh` and the database held more than 100 orders or more than 10 users, it stopped the run. A setting let me override it when I meant it. The guard is still registered in the app.

Its limits were in the code. It checked two tables. It stepped aside when the app said it was running tests. If the count failed, it let the command through. Its warning said "production data", and there was no production.

The same commit edited all ten test files:

```diff
 class AuthenticationTest extends DuskTestCase
 {
-    use DatabaseMigrations, CreatesTestTenancy;
+    use Illuminate\Foundation\Testing\RefreshDatabase; use RefreshDatabase, CreatesTestTenancy;
```

The message said this was "to prevent database wipe". It would not have. `RefreshDatabase` also runs `migrate:fresh`, once per run. And the new line would not load. The import had been pasted inside the class, where PHP reads it as a different name. It looks like a search and replace.

It did not matter for long. At 8:52pm a commit made the import safe to run again over rows already loaded. At 9:10pm Dusk was removed, six hours after it went in. Playwright, another browser test tool, replaced it. Its setup had no database step at all. The agent's note four days later said its tests ran "against the dev database directly". The wipe risk was gone. So was the isolation.

## Losses two and three: the volume

The agent kept building through the night. At 2:07am it wrote me a to-do list. One item was "Database backups". At 3:27am it committed an AI chat feature. The feature needed pgvector, an add-on that lets PostgreSQL store the number lists an AI search uses. To get it, the commit swapped the database's Docker image.

The data lived in a named volume. That is storage Docker manages in a place I do not normally see. The agent's note from that evening says:

> Data was lost twice when the PostgreSQL container image changed

I made a standing rule that day: bind mounts, not named volumes. A bind mount is a plain folder in the project that the container uses as its disk. I can see it and copy it.

The change, from the Compose file:

```diff
         volumes:
-            - 'sail-pgsql:/var/lib/postgresql'
+            - './docker/postgres/data:/var/lib/postgresql'
```

That commit landed at 7:42pm on Saturday. It also added a backup script and a restore script. The restore makes me type "yes" first.

## What I took from it

**A settings file is a claim.** The run that emptied the database had a file "for test database isolation". A destructive command should check which database it is talking to at the moment it runs.

**"All passing" does not say what the run cost.** The suite reported 100% at 6:31pm.

**Be able to rebuild from nothing.** The rule was that one import run must rebuild the database from the old system's exports. That rule was one day old.

**A script is not a schedule.** Three days later the agent's status note still listed "Daily backup cron" under work to do.
