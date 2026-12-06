# Prior authorization sample in Laravel

This is a small Laravel app that does one job. Staff press one button for one patient. The app asks the EHR for the patient's record, picks the fields the letter needs, and drafts a prior authorization letter. A prescriber signs it, and the app sends it to the plan.

Everything here is invented sample data. The EHR, the fax, the mail, and the email are fakes that record what they would do. The pick is a recorded model reply, read from `data/recorded-pick.json`. No model is called and no API key is used. The container has no network, and the sample needs no account.

## What it shows

- **Who may do it.** A policy says staff may start a prior authorization and only a prescriber may sign. A guest is refused before the EHR is asked.
- **Sent twice.** Each press carries an idempotency key. A second press with the same key gets the first result back and starts nothing.
- **The ledger.** Every step adds one row with a short message. Rows are never changed or deleted. The model refuses, and so does the table. The trace is built from the rows.
- **A person signs.** The letter is drafted, then signed. An unsigned letter is never sent.
- **A missing field.** If the record lacks a field the letter needs, the run stops in "needs review" and no letter is drafted.
- **The queue.** The run is a queued job. When the EHR gives no answer, a person gets one alert, and the queue tries the job again with the tries and waits in `prior-auth.retry.ehr`.
- **The EHR call.** The EHR is asked through Laravel's HTTP client, with a timeout. "No answer" is that timeout.
- **The pass is turned away.** If the EHR answers 401 or 403, the job stops in "needs access" and tells a person the pass must be renewed. It does not try again.
- **Told to wait.** If the EHR answers 429 with Retry-After, the job goes back on the queue for that long and then tries again. A wait longer than `max_wait_seconds` stops the job and tells a person.
- **No record, or two.** If the EHR has no record for the member, or more than one, the run stops in "needs review" and picks neither.
- **Nobody signs in time.** `php artisan prior-auth:check-signatures` runs every hour on Laravel's scheduler. It marks each drafted letter older than `sign_within_hours` overdue and tells a person.
- **The signer says no.** A prescriber can decline the letter, with one reason from a short fixed list. A declined letter is never sent. The people `sign_no_tells` names are told.
- **A change is asked for.** A prescriber can send the work back to the pick or the draft. The letter is drafted again, the signature is cleared, and nothing is sent until it is signed again.
- **Timed runs.** `php artisan prior-auth:run-due` starts the job for each member due. The scheduler runs it at the time in `prior-auth.schedule`, every Monday at nine here. It takes a lock in the database first, so a run never starts while the last is still going. It records each time it ran. A check every minute runs it once to catch up when a time was missed while the machine was off, and the ledger says it caught up.
- **The answer has the wrong shape.** The EHR call checks that the record is a record and every field is a plain string. If not, the run stops in "needs review" and nothing is picked from it. A field left out is still the missing field trouble.
- **The model is down, won't answer, or costs too much.** The model sits behind `ModelReply`. When it gives no answer, the queue tries the job again with the tries and waits in `prior-auth.retry.model`, then stops and tells a person. When it refuses, the job stops for a person with no retry. When asking would cost more than `prior-auth.model.max_cost`, the model is not asked, and a person is told.
- **What the model may see.** The pick hands the model only the fields in `prior-auth.model.may_read`. The rest of the record never reaches it.
- **It bounces, the line is busy, or the place is wrong.** A busy fax line goes on the queue as `SendLetter` and is tried again with the tries and waits in `prior-auth.retry.send`. A bounced email stops and tells a person. A letter for a plan, or a way, not on `prior-auth.send.allowed` is refused before it is sent.
- **Half done.** With `prior-auth.send.copy_to_record` on, a send has two parts: the letter to the plan and a copy filed in the patient's record. Each part is marked done when it is done. If the copy fails, a later try files only the copy, and the plan never gets the letter twice. It is off by default, so the traces show the letter only.

- **Who hears, and how.** Every alert goes to the people `prior-auth.alerts.to` names: the user who started the job, or everyone with `prior-auth.in_charge_role`. It goes by the ways in `prior-auth.alerts.by`: email, text, chat, or email and text. Who hears is set by a role, never by a name, an address, or a number.
- **The plan's settings.** Each value above that the site's failure plan offers is in `config/prior-auth.php`, and `tests/Feature/SettingsTest.php` runs every value it offers. The default waits between tries are minutes long. The run command doesn't sleep through them. It moves its clock to the end of each wait, so it prints at once.

In this sample the three alert channels write to a local outbox, and nothing is sent. The model is a recorded reply, and the tests use a fake model that can be down, refuse, or report a cost. The database is SQLite in memory, so each run starts empty.

## Run it

You need Docker. From this folder:

```sh
docker compose run --rm sample php artisan prior-auth:run
```

It prints one JSON line for each row the run added to the ledger. Two options change the run:

- `--fail-at=request`: the EHR gives no answer on the first try.
- `--trouble=ehr-down`, `sent-twice`, `wrong-person`, or `missing-field`: one of the four troubles.

## Test it

```sh
docker compose run --rm sample php artisan test
```

The first command builds the image. The code is copied into the image, so after you change a file, run `docker compose build` before you run it again.

The tests use the database queue driver and Laravel's real worker. The sync driver runs a job once and has no retry, so it can't show the job's own tries and backoff.

## Start the queue worker

```sh
docker compose up
```

This starts Laravel's queue worker as a service of its own, with the fakes in place and no network. Its database is a SQLite file in a Docker volume, which it migrates first. Then it waits for jobs. The run command above doesn't need it, because it works its own queue in memory, so the traces are the same every time. `docker compose down -v` stops the worker and removes its database.

## Where things are

- `app/PriorAuth/PriorAuthRun.php`: the job, step by step. Each step is marked with a `// step:` comment for the site's code view. Two troubles are marked there with `// trouble:`.
- `app/Policies/PriorAuthorizationPolicy.php`: who may start and who may sign.
- `app/Models/PriorAuthorization.php`: one request for each idempotency key.
- `app/Models/LedgerEntry.php` and `database/migrations/`: the ledger and its table.
- `app/PriorAuth/HttpEhr.php` and `app/PriorAuth/FakeEhrServer.php`: the EHR call and the fake at the other end.
- `app/Notifications/StepStuck.php`: the alert, one notification by each way the plan names.
- `app/Notifications/SignatureOverdue.php`: the alert when nobody signs in time.
- `app/Notifications/SignerSaidNo.php`: the alert when a prescriber says no.
- `app/PriorAuth/Alerts.php`: who hears an alert, and the ledger row that says so.
- `app/Console/Commands/RunPriorAuth.php`: the command that plays the people and prints the trace.
- `app/Console/Commands/CheckSignatures.php`: the hourly check for letters nobody signed in time. `bootstrap/app.php` schedules it.
- `app/Console/Commands/RunDue.php`: the timed run and its catch up. `bootstrap/app.php` schedules both.
- `app/PriorAuth/ModelReply.php`: the model the pick asks. `RecordedModelReply.php` is the recorded reply behind it.
- `app/PriorAuth/SendLetter.php`: the rest of a send, tried again later on the queue.
- `data/`: the sample patient record, the recorded model reply, and the letter template.
- `trace.json`, `trace-fail.json`, and one `trace-<trouble>.json` for each trouble. A test checks that a fresh run prints each exactly.
- `site.json`: what the site's code view shows, and the job the sample does.
- `compose.yaml`: the command service and the queue worker.

## Changing the packages

Composer runs in Docker too. After `composer update`, a script takes the package authors' email addresses out of `composer.lock`.

```sh
docker run --rm -v "$PWD":/app -w /app composer:2.11.3@sha256:5b2137f112f939a92788ceb5e55f54859d9dbf467a44037cf7760bdda949f365 update
```
