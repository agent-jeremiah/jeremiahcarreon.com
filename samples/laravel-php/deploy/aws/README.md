# Putting the sample live on AWS

This folder is Terraform for the prior authorization sample. It is checked in CI with no AWS account: format, validate, and a plan against a mocked provider. Nothing here has ever been applied. Nothing here holds a key.

## What it makes

`resources.json` lists every resource, made from these files by `list-resources.mjs`. In short:

- **A small network of its own,** in two zones. The app runs in public subnets with a public address and no way in. There is no NAT gateway.
- **One small Postgres database** (`db.t4g.micro` when the size is small), not public, encrypted. RDS makes its password and keeps it in Secrets Manager. Terraform never sees it.
- **No queue service.** The sample's run is a queued job on Laravel's database queue, so the queue is the `jobs` table and a job that failed on every try goes to `failed_jobs`, both in the database. The sample's migrations make them.
- **Two secrets, made empty:** Laravel's `APP_KEY` and the EHR's API key. You fill each in by hand, once.
- **A repository for the app's image.** A tag can't be moved once pushed.
- **A container cluster,** with a worker that runs all the time and works the queue (`php artisan queue:work database --json`, the same queue as the worker in the sample's `compose.yaml`, with JSON for the alarm), a task that runs the migrations before a new version starts, and a task that starts one run, the way the sample's command does. The worker sets no tries of its own: the job's `$tries` and `$backoff` decide.
- **The app's logs,** kept 14 days.
- **One alarm:** a run failed on every try. The worker prints one JSON line per job, and Laravel marks the last failed try `"status": "failed"`. A filter on the logs counts those lines, and the alarm goes to a topic for alerts. Subscribe a person to the topic by hand.
- **A web service with ECS Express Mode,** only when `web = true`. The sample has no web pages yet, so it is off.

## What it would cost to leave running

In words, not dollars, because prices change and differ by region:

- one small database, running all the time, with its storage and a week of backups
- one small container, running all the time, for the worker
- one more small container for each run, for as long as the run takes
- two secrets
- logs, a log filter, an alarm, and a topic, which cost little at this size
- with `web = true`, a load balancer and at least one more small container, all the time

The database and the worker are most of it. Run `terraform destroy` when you are done. It removes everything, the secrets and the image repository included, with no snapshot kept.

## What the sample needs first

The sample runs whole in one process, with a database in memory, so it needs nothing from the cloud to run or to test. Before it runs on AWS, it needs:

- a `pgsql` connection in `config/database.php`, and the `pdo_pgsql` extension in its image
- `failed` and `batching` in `config/queue.php` to name the app's own connection, and not `sqlite`
- a Postgres form of the ledger's two triggers (below)
- a way to start one run against the real database and queue: today `prior-auth:run` sets up its own data and fakes and works the queue itself
- a real EHR client in place of the fake, with its address from the environment and its key from `EHR_API_KEY`
- real Slack, mail, and text settings for the staff alert, which today goes to a local outbox

### The ledger on Postgres

In the sample's tests, two SQLite triggers make the ledger refuse an update and a delete. SQLite's form, `SELECT RAISE(ABORT, ...)`, is not Postgres, so the migration needs a second form for Postgres. One way:

```sql
CREATE FUNCTION ledger_entries_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'The ledger is append only.';
END
$$;

CREATE TRIGGER ledger_entries_append_only
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION ledger_entries_append_only();
```

`TRUNCATE` skips row triggers in Postgres, so add `BEFORE TRUNCATE ... FOR EACH STATEMENT` too, or take `TRUNCATE` away from the app's role. The surest guard on Postgres is the role: the app connects as a user with `INSERT` and `SELECT` on `ledger_entries`, and no `UPDATE`, `DELETE`, or `TRUNCATE`. That needs a second database user for the migrations, which this module does not make yet.

## How to use it

You need Terraform 1.11 or newer and AWS credentials on your own machine, such as a profile. Never paste a key into a file here.

```sh
terraform init
terraform plan -var image_tag=first
```

Before more than one person applies it, keep the state in a bucket with a lock. `versions.tf` has the block to uncomment.

Then push the image to the repository it names, put a value in each secret, and subscribe to the alerts topic. Run the migrate task once with `aws ecs run-task`, then let the worker start. A run starts the same way, with the run task definition from the outputs.

To check it the way CI does, with no account:

```sh
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
terraform test
```

After a change to a `.tf` file, run `node list-resources.mjs` to bring `resources.json` up to date. CI fails if you forget.

## The choices, and where they come from

These follow the approved service defaults in `docs/service-defaults.md`: the simplest managed container runtime (ECS, with Express Mode for web), the smallest managed Postgres, its password in the secret store, deploys through GitHub OIDC with no stored key, and one teardown command. Kubernetes is left out on purpose.
