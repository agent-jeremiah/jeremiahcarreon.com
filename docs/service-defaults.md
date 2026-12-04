# Defaults for `service`

Status: approved on 2 December 2026. Nothing here is built yet.

These have to be my opinions, so each one is numbered and I approved or cut them by number. I approved all of them. `[brief]` marks a default from my starting list. `[added]` marks one the agent proposed.

The view behind them: simple structure is what makes a team fast. Start with one service, and split it when there's a reason.

## What every service starts with

### Tests and CI

1. **Tests from the first commit.** A unit test, a test through HTTP, and the replay test in item 13. A project that starts without tests rarely gets them later. `[brief]`
2. **CI from the first commit.** It runs `make lint`, `make test`, and `make build`, the same commands a person runs. Green on a laptop should mean green in CI. `[brief]`
3. **Lint and format config, enforced in CI.** Style gets settled once, by a tool. `[brief]`
4. **A committed lockfile.** CI installs from it and fails if it's out of date. The build that was tested is the build that ships. `[added]`

### How it runs

5. **`GET /healthz` and `GET /readyz`.** Health means the process is up. Ready means it can reach the database. A platform asks two questions: should I restart this, and should I send it traffic. `[brief]`
6. **Structured logs.** One JSON line per event, each with a request ID. The ID comes from the caller's `X-Request-Id` when that is well formed. Otherwise the service makes one. Either way it goes back in the response. One ID should follow a request through every line. `[brief]`
7. **Config validated at startup.** A missing or malformed value stops the service before it takes traffic. A bad config should fail the deploy, not a customer's request. `[brief]`
8. **Graceful shutdown.** On SIGTERM the service stops taking new requests, finishes the ones in flight within a deadline, and closes its database pool. Every deploy is a shutdown. `[brief]`
9. **A timeout on everything that waits.** The request, each database statement, and the wait for a pooled connection. In most libraries the default timeout is forever. `[added]`
10. **Errors in one JSON shape.** The problem details format from RFC 9457, with the request ID and no stack trace. A client can only handle an error it can parse. `[added]`
11. **Request bodies checked against a schema** before the handler runs. Bad input stops at the door. `[added]`
12. **API docs generated from those schemas.** Docs written by hand go stale. `[added]`

### Writes

13. **An `Idempotency-Key` header, required on every write.** The same key with the same body returns the first response again. The same key with a different body is refused. The key and the write are saved as one step, which in Postgres is one transaction. A replay test proves each case, including two copies of a request arriving at once. Networks retry, and a retry must not post twice. `[brief]` Making the key required is `[added]`.
14. **An API key check on every endpoint except the two health checks**, with only a hash of each key stored. An idempotency key only means something per caller, so every request needs a caller. `[added]`
15. **Rate limiting** on every endpoint except the two health checks, answering `429` with `Retry-After`. The count lives in Postgres, so the limit holds with more than one instance. Better a limit I chose than one I find during an outage. `[brief]`

Lab 1 on this site runs the same idempotency module the template ships. That file has no framework and no database in it. It asks a store to save the key and do the write as one step. The template's store is Postgres. The lab's store is a Durable Object. A test checks that the two copies of the module are the same bytes.

### Data

16. **PostgreSQL**, with migrations as plain SQL files. `make dev` applies them, and the deploy workflow applies them before the new version starts. Idempotency needs a real transaction, and Postgres is where I'd start almost anything. `[added]`
17. **One example resource, `orders`**, with `POST /v1/orders` and `GET /v1/orders/{id}`. The habits above need one real endpoint to live in. Replace it with your own. `[added]`

### Container and local dev

18. **A multi-stage Dockerfile.** The final image has no build tools, runs as a non-root user, and pins its base image by digest. This costs nothing on day one. Adding it later is a project. `[brief]` The digest pin is `[added]`.
19. **Local dev with one command.** `make dev` starts the service and Postgres with Docker Compose and reloads on save. Setup steps are where a new person loses their first day. `[brief]`
20. **The same five `make` targets in every language:** `dev`, `test`, `lint`, `fmt`, and `build`. Learn one of these services and you can run all of them. `[brief]`
21. **An example env file** that documents every setting. The real one is ignored by git. Secrets stay out of history from the first commit. `[added]`

### Upkeep

22. **CI actions pinned to full commit SHAs.** A tag can be moved. A commit can't. `[brief]`
23. **Dependabot** for packages, the base image, and CI actions, weekly and grouped. Small weekly updates beat one painful upgrade a year. `[brief]`
24. **`.editorconfig`, `.gitattributes`, `.gitignore`, and `.dockerignore`.** Line endings and stray files shouldn't show up in review. `[added]`

### Docs

25. **A README that gets a new person running in five minutes:** what you need, the one command, how to run the tests, and where things live. `[brief]`
26. **A first decision record** that lists these defaults and why. The next person should know which choices were deliberate. `[brief]`

## For each cloud

27. **`infra/<cloud>/` in HCL** that runs under both Terraform and OpenTofu. CI validates it with both. `[brief]`
28. **The cloud's simplest managed container runtime:** Amazon ECS Express Mode, Google Cloud Run, and Azure Container Apps. No cluster to manage until the service outgrows this. On AWS the older choice, App Runner, is closed to new customers, and AWS points to Express Mode. `[brief]`
29. **The smallest managed Postgres in the same module**, with its password in the cloud's secret store. A service that can't reach its database isn't deployed. `[added]`
30. **Deploys use GitHub OIDC.** No cloud keys are stored in GitHub. `[brief]`
31. **Remote state with locking**, in a bucket that one bootstrap command creates. State on one laptop is a deploy only one person can do. `[added]`
32. **A deploy workflow** that builds the image, pushes it, and applies the module. It runs only when started by hand until you change that. A new repo shouldn't deploy on its first push. `[added]`
33. **One teardown command** that removes everything the module made. That includes the bootstrap bucket, and secrets that a cloud would otherwise keep for days after a delete. `[brief]`

Item 29 is the one with a real cost. It makes each apply-and-destroy session longer, and a managed database bills by the hour while it's up. I kept it, because a service that can't reach its database isn't deployed.

## Picks for each language

Each set gets checked against current docs when that language is built.

### 34. TypeScript

Every pick here is already in one of my public repos.

| Pick | Why |
| --- | --- |
| Node, the current LTS | Long support and no surprises. |
| Fastify | Logs with request IDs and a clean shutdown hook are built in. |
| Zod | One kind of schema checks config at startup and request bodies at the door. |
| Kysely on node-postgres | Typed queries that still read like SQL. |
| Vitest | Fast, and it runs TypeScript without a build step. |
| ESLint with typed rules, and Prettier | A typed rule catches a promise nobody awaited, which is how a write gets lost. |
| pino | It's Fastify's logger, and it writes JSON lines. |
| npm | It comes with Node, so there's nothing else to install. |

### 35. PHP

Laravel is part of the stack I know best. None of my public repos use it, so the agent proposed the four tools after the first two rows, and I approved them.

| Pick | Why |
| --- | --- |
| Laravel as an API-only app | No Blade and no front-end build. The service is an API. |
| Eloquent and Laravel's own migrations | Working against the framework isn't simple. |
| Pest | Less ceremony in each test. |
| Pint | Laravel's own formatter, with no config to argue over. |
| Larastan | Static analysis that understands Laravel. |
| FrankenPHP | One process serves HTTP in the container. No nginx and PHP-FPM to wire together. |

### 36. Python

Every pick here is already in one of my public repos.

| Pick | Why |
| --- | --- |
| FastAPI | Typed request models, checked at the door. |
| Pydantic settings | Config checked at startup. |
| psycopg with plain SQL | The same no-ORM rule as TypeScript. |
| pytest | The standard, and it stays out of the way. |
| Ruff | One tool lints and formats. |
| mypy | Type errors show up in `make lint`. |
| uv | A lockfile and fast installs. |

## Left out on purpose

I approved leaving each of these out.

- **A. Kubernetes manifests and Helm charts.** The managed runtime does that job until the service outgrows it.
- **B. A queue and background workers.** Add them when a request can't finish in time.
- **C. An ORM in TypeScript and Python.** A query builder and plain SQL are easier to review.
- **D. Tracing and a metrics stack.** Logs with request IDs come first. Add tracing when there's a second service.
- **E. Redis or any cache.** One database until there's a measured reason for two.
- **F. A staging environment.** Add one when there are users to protect.
- **G. Login, users, and SSO.** Every team's answer differs. Item 14 is the smallest honest start.
- **H. A front end.** This is an API service.

## Options

The URL options are `lang`, `cloud`, `github`, and `dry-run`. They are defined in [url-grammar.md](url-grammar.md).
