# Prior authorization sample in Laravel

This is a small Laravel app that does one job. Staff press one button for one patient. The app asks the EHR for the patient's record, picks the fields the letter needs, drafts a prior authorization letter, and sends it to the plan.

Everything here is invented sample data. The EHR, the fax, the mail, and the email are fakes that record what they would do. The pick is a recorded model reply, read from `data/recorded-pick.json`. No model is called and no API key is used. The container has no network.

When the EHR gives no answer, the run marks the step stuck. It sends one alert to staff on Slack, mail, and text, and tries the step again. In this sample the three alert channels write to a local outbox, and nothing is sent.

## Run it

You need Docker. From this folder:

```sh
docker compose run --rm sample php artisan prior-auth:run
```

It prints one JSON line for each beat of the job. Add `--fail-at=request` to make the EHR give no answer on the first try.

## Test it

```sh
docker compose run --rm sample php artisan test
```

The first command builds the image. The code is copied into the image, so after you change a file, run `docker compose build` before you run it again.

## Where things are

- `app/PriorAuth/PriorAuthRun.php`: the job, step by step. Each step is marked with a `// step:` comment for the site's code view.
- `app/Notifications/StepStuck.php`: the alert, one notification on three channels.
- `app/Console/Commands/RunPriorAuth.php`: the command that runs the job and prints the trace.
- `data/`: the sample patient record, the recorded model reply, and the letter template.
- `trace.json` and `trace-fail.json`: the traces of a normal run and a failing run. A test checks that a fresh run prints them exactly.
- `site.json`: what the site's code view shows.

## Changing the packages

Composer runs in Docker too. After `composer update`, a script takes the package authors' email addresses out of `composer.lock`.

```sh
docker run --rm -v "$PWD":/app -w /app composer:2.11.3@sha256:5b2137f112f939a92788ceb5e55f54859d9dbf467a44037cf7760bdda949f365 update
```
