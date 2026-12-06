# Prior authorization sample in Laravel Rust

Laravel Rust is in beta. This sample uses version 0.2.0 (the `laravel-rust` crate, pinned at `=0.2.0`) on Rust 1.99. Its docs say releases before 1.0 may change their APIs. The sample was written with an AI coding agent.

It is the same job as the Laravel on PHP sample in `samples/laravel-php`, with the same seven parts, the same data, and the same traces. Staff press one button for one patient. The app asks the EHR for the patient's record, picks the fields the letter needs, and drafts a prior authorization letter. A prescriber signs it, and the app sends it to the plan.

Everything here is invented sample data. The EHR, the fax, the mail, and the email are fakes that record what they would do. The pick is a recorded model reply, read from `data/recorded-pick.json`. No model is called and no API key is used. The container has no network, and the sample needs no account.

## What it shows

- **Who may do it.** A `#[policy]` in `src/policies.rs`: staff may start a prior authorization and only a prescriber may sign. A guest is refused before the EHR is asked.
- **Sent twice.** Each press carries an idempotency key. A second press with the same key gets the first result back and starts nothing. It uses `first_or_create` on a unique column.
- **The ledger.** Every step adds one row with a short message. Rows are never changed or deleted. The model's `updating` and `deleting` hooks refuse, and two triggers make the table refuse too. The trace is built from the rows.
- **A person signs.** The letter is drafted, then signed. An unsigned letter is never sent.
- **A missing field.** If the record lacks a field the letter needs, the run stops in "needs review" and no letter is drafted.
- **The queue.** The run is a queued job, `#[job(tries = 2, backoff = 1.seconds())]`. When the EHR gives no answer, staff get one alert on Slack, mail, and text, and the queue tries the job again with the job's own tries and backoff.
- **The EHR call.** The EHR is asked through Laravel Rust's HTTP client, with a timeout. The fake EHR truly gives no answer, so "no answer" is the client's own timeout.

## Where it differs from the PHP sample, and why

- **The alert's three channels.** Laravel Rust's own mail and SMS channels check the address and the phone number before they send, even under their fakes. This sample keeps no address and no number, and runs with no network. So the alert goes through three small channels of the sample's own, made with `#[notification::channel]`, in `src/notifications.rs`. Each writes the message to a local outbox. The notification itself is Laravel Rust's.
- **The text channel's name.** The text channel here is `sms`, as in Laravel Rust. The PHP sample's is `vonage`. So the alert beat in the traces says "slack, mail, sms". Every other line of every trace is the same as the PHP sample's.
- **The fake EHR.** Laravel Rust's HTTP fakes can't stand for a timeout. So the fake EHR is a small HTTP server inside the program, on `localhost`, in `src/fakes.rs`. When it gives no answer, it holds the request until the client gives up.
- **The worker.** Laravel Rust 0.2.0 has no public way to run its queue worker from inside a command. `src/priorauth/worker.rs` runs the framework's own `queue:work --stop-when-empty` through its console runner, and runs it again while a job waits out its backoff.
- **The migrations.** Laravel Rust 0.2.0 has no public way to run the migrations from a command either. The table code lives in `src/schema.rs`. The migration files call it, and so does the run command when the tables are missing.
- **No on-demand routes.** Laravel Rust has no on-demand notification routes, so the alert goes to a small `Staff` type whose routes are names for the outbox, not addresses.

## Run it

You need Docker. From this folder:

```sh
docker compose run --rm sample ./app prior-auth:run
```

It prints one JSON line for each row the run added to the ledger. Two options change the run:

- `--fail-at=request`: the EHR gives no answer on the first try.
- `--trouble=ehr-down`, `sent-twice`, `wrong-person`, or `missing-field`: one of the four troubles.

## Test it

```sh
docker compose run --rm sample cargo test --offline
```

The first command builds the image. That compiles every crate the sample uses, so the first build takes a while. Later builds reuse that layer unless `Cargo.lock` changes. The code is copied into the image, so after you change a file, run `docker compose build` before you run it again.

In CI, the workflow keeps Docker's build cache between runs with `compose.ci.yaml`, so a small change doesn't build every crate again.

## Start the queue worker

```sh
docker compose up
```

This starts Laravel Rust's queue worker as a service of its own, with the fakes in place and no network. Its database is a SQLite file in a Docker volume, which it migrates first. Then it waits for jobs. The run command doesn't need it, because it works its own queue in memory. `docker compose down -v` stops the worker and removes its database.

## Where things are

- `src/priorauth/run.rs`: the job, step by step. Each step is marked with a `// step:` comment for the site's code view. Two troubles are marked there with `// trouble:`.
- `src/policies.rs`: who may start and who may sign.
- `src/models.rs`: the models, the ledger, and one request for each idempotency key.
- `src/schema.rs` and `database/migrations/`: the tables.
- `src/priorauth/ehr.rs` and `src/fakes.rs`: the EHR call and the fake at the other end.
- `src/notifications.rs`: the alert and its three channels.
- `src/console/prior_auth_run.rs`: the command that plays the people and prints the trace.
- `data/`: the sample patient record, the recorded model reply, and the letter template.
- `trace.json`, `trace-fail.json`, and one `trace-<trouble>.json` for each trouble. A test checks that a fresh run prints each exactly.
- `site.json`: what the site's code view shows, and the job the sample does.
- `compose.yaml`: the command service and the queue worker.
