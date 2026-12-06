# Putting the sample live on AWS

This folder is Terraform for the prior authorization sample. It is checked in CI with no AWS account: format, validate, and a plan against a mocked provider. Nothing here has ever been applied. Nothing here holds a key.

## What it makes

`resources.json` lists every resource, made from these files by `list-resources.mjs`. In short:

- **A small network of its own,** in two zones. The app runs in public subnets with a public address and no way in. There is no NAT gateway.
- **One small Postgres database** (`db.t4g.micro` when the size is small), not public, encrypted. RDS makes its password and keeps it in Secrets Manager. Terraform never sees it.
- **A queue for the runs,** and a second queue that keeps a job that failed on every try.
- **Two secrets, made empty:** Laravel's `APP_KEY` and the EHR's API key. You fill each in by hand, once.
- **A repository for the app's image.** A tag can't be moved once pushed.
- **A container cluster,** with a worker that runs all the time and works the queue, and a task that starts one run, the way the sample's command does.
- **The app's logs,** kept 14 days.
- **One alarm:** a job failed on every try. It goes to a topic for alerts. Subscribe a person to the topic by hand.
- **A web service with ECS Express Mode,** only when `web = true`. The sample has no web pages yet, so it is off.

## What it would cost to leave running

In words, not dollars, because prices change and differ by region:

- one small database, running all the time, with its storage and a week of backups
- one small container, running all the time, for the worker
- one more small container for each run, for as long as the run takes
- two secrets
- logs, an alarm, a topic, and two queues, which cost little at this size
- with `web = true`, a load balancer and at least one more small container, all the time

The database and the worker are most of it. Run `terraform destroy` when you are done. It removes everything, the secrets and the image repository included, with no snapshot kept.

## What the sample needs first

This module is ahead of the sample. Before a run works on AWS, the sample needs:

- a `pgsql` connection in `config/database.php`, and the `pdo_pgsql` extension in its image
- Laravel's SQS queue driver, which needs the `aws/aws-sdk-php` package
- a real EHR client in place of the fake, reading `EHR_API_KEY`

A second option, with fewer parts: keep the queue in Postgres with Laravel's database queue, and drop the two SQS queues. Then the alarm would watch the failed jobs table instead.

## How to use it

You need Terraform 1.11 or newer and AWS credentials on your own machine, such as a profile. Never paste a key into a file here.

```sh
terraform init
terraform plan -var image_tag=first
```

Before more than one person applies it, keep the state in a bucket with a lock. `versions.tf` has the block to uncomment.

Then push the image to the repository it names, put a value in each secret, and subscribe to the alerts topic. A run starts with `aws ecs run-task`, using the cluster and the run task definition from the outputs.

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
