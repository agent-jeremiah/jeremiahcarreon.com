# Prior authorization sample in Laravel Go

Laravel Go is in beta. This sample uses version 0.2.0 (`go.laravel.com v0.2.0`) on Go 1.27. Its docs say releases before 1.0 may change their APIs. The sample was written with an AI coding agent.

It is the same job as the Laravel on PHP sample in `samples/laravel-php`, with the same seven parts, the same data, and the same traces. Staff press one button for one patient. The app asks the EHR for the patient's record, picks the fields the letter needs, and drafts a prior authorization letter. A prescriber signs it, and the app sends it to the plan.

Everything here is invented sample data. The EHR, the fax, the mail, and the email are fakes that record what they would do. The pick is a recorded model reply, read from `data/recorded-pick.json`. No model is called and no API key is used. The container has no network, and the sample needs no account.

## What it shows

- **Who may do it.** Two policy functions in `policies/`: staff may start a prior authorization and only a prescriber may sign. A guest is refused before the EHR is asked.
- **Sent twice.** Each press carries an idempotency key. A second press with the same key gets the first result back and starts nothing. It uses `model.FirstOrCreate` on a unique column.
- **The ledger.** Every step adds one row with a short message. Rows are never changed or deleted. The model's `Updating` and `Deleting` hooks refuse, and two triggers make the table refuse too. The trace is built from the rows.
- **A person signs.** The letter is drafted, then signed. An unsigned letter is never sent.
- **A missing field.** If the record lacks a field the letter needs, the run stops in "needs review" and no letter is drafted.
- **The queue.** The run is a queued job. When the EHR gives no answer, staff get one alert on Slack, mail, and text, and the queue tries the job again with the job's own tries and backoff.
- **The EHR call.** The EHR is asked through Laravel Go's HTTP client, with a timeout. The fake EHR truly gives no answer, so "no answer" is the client's own timeout.

## Where it differs from the PHP sample, and why

- **The alert's three channels.** Laravel Go's own mail and SMS channels check the address and the phone number before they send, even under their fakes. Its Slack channel needs a token and the network. This sample keeps no address and no number, and runs with no network. So the alert goes through three small channels of the sample's own, made with `notification.NewChannel`, in `notifications/outbox_channels.go`. Each writes the message to a local outbox. The notification itself is Laravel Go's.
- **The text channel's name.** Laravel Go's text channel is `sms`. The PHP sample's is `vonage`. So the alert beat in the traces says "slack, mail, sms". Every other line of every trace is the same as the PHP sample's.
- **The worker loop.** `queue:work --stop-when-empty` stops when no job is ready, so it would leave a job that is waiting out its backoff. `priorauth/worker.go` runs Laravel Go's own worker in a loop that waits for it.
- **Ordered values.** Go's maps forget order. The `fields` package keeps each record's values in order, so the traces match.

## Run it

You need Docker. From this folder:

```sh
docker compose run --rm sample ./app prior-auth:run
```

It prints one JSON line for each row the run added to the ledger. Two options change the run:

- `--fail-at=request`: the EHR gives no answer on the first try.
- `--trouble=ehr-down`, `sent-twice`, `wrong-person`, or `missing-field`: one of the four troubles.

The worker writes its log to standard error, so the trace on standard output stays clean.

## Test it

```sh
docker compose run --rm sample go test ./...
```

The first command builds the image. The code is copied into the image, so after you change a file, run `docker compose build` before you run it again.

## Start the queue worker

```sh
docker compose up
```

This starts Laravel Go's queue worker as a service of its own, with the fakes in place and no network. Its database is a SQLite file in a Docker volume, which it migrates first. Then it waits for jobs. The run command doesn't need it, because it works its own queue in memory. `docker compose down -v` stops the worker and removes its database.

## Where things are

- `priorauth/run.go`: the job, step by step. Each step is marked with a `// step:` comment for the site's code view. Two troubles are marked there with `// trouble:`.
- `policies/prior_authorization.go`: who may start and who may sign.
- `models/prior_authorization.go`: one request for each idempotency key.
- `models/ledger_entry.go` and `database/migrations/`: the ledger and its table.
- `priorauth/ehr.go` and `fakes/ehr.go`: the EHR call and the fake at the other end.
- `notifications/`: the alert and its three channels.
- `commands/prior_auth_run.go`: the command that plays the people and prints the trace.
- `data/`: the sample patient record, the recorded model reply, and the letter template.
- `trace.json`, `trace-fail.json`, and one `trace-<trouble>.json` for each trouble. A test checks that a fresh run prints each exactly.
- `site.json`: what the site's code view shows, and the job the sample does.
- `compose.yaml`: the command service and the queue worker.
