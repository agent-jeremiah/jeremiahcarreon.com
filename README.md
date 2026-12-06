# jeremiahcarreon.com

This is the source code for jeremiahcarreon.com. The site is my personal portfolio, built to present my resume, architecture background, and engineering experience in an interactive format.

![Prior authorization playing on the site: staff clicks one button, the request goes to the EHR, the record comes back, and the agent picks the fields the letter needs.](docs/readme/prior-authorization.gif)

The site opens on a monitor and a file cabinet. Each folder in the cabinet is a job I build, and each job plays as a scene: a button pressed, a request sent, a record picked over, a letter signed and sent. You can break a job on purpose and watch what it does. For prior authorization you can also read the code it runs, its logs, and what deploys it.

I define the direction, structure, and features. An AI agent writes the implementation under its own account. I approve every change before it merges. I review the tests in detail, because they define what correct means. For everything else, a second AI session reads the diff and gives me a summary first.

This first commit is mine. Every update after this arrives as a pull request.

## Run the sample on a laptop

The prior authorization job is a real Laravel app in `samples/laravel-php`. With Docker installed, from that folder:

```sh
docker compose run --rm sample php artisan prior-auth:run
```

CI runs this exact command on every change to the sample. It uses sample data only, and it sends nothing anywhere.

## Connect an agent

The site has an MCP server, in `mcp/`. It is not live yet. It goes live by its own deploy, done by hand, and not by a merge. Until then, the address below does not answer.

Once it is live, the server is at `https://mcp.jeremiahcarreon.com/mcp`. It has no login, keeps nothing, and never asks for a key or patient data. Hand this prompt to Claude, or to any agent that can use an MCP server:

> Use the MCP server at https://mcp.jeremiahcarreon.com/mcp. Call its build_prior_authorization tool with step 1, then walk me through building my own prior authorization flow, one step at a time.

There is no command to paste yet. A command goes here once CI runs it exactly as written.

## Where things live

- `docs/adr/`: the decisions, one record each, with why.
- `site/src/jobs/`: each job's scene. A job is one folder. Its script says who is on stage and what happens, beat by beat.
- `site/src/kit/`: the drawn objects every scene is made from, and the engine that turns a script into motion.
- `samples/`: the Laravel sample in PHP, and its Go and Rust ports, marked beta.
- `samples/laravel-php/deploy/aws/`: Terraform for AWS, checked in CI with no account. Nothing has been applied to a real account.
- `mcp/`: the MCP server.
