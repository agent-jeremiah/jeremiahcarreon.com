# 50. A visitor's script draws from one kit, and the server checks it on the stage's engine

Status: proposed with the pull request that adds it. It changes record 44 for the job folders of record 48. If another pull request takes number 50 first, this one moves to the next free number.

## Context

Record 44 gave a visitor's agent the script's format, with one list of kit objects and one list of verbs. Then record 48 moved each job into its own folder, `site/src/jobs/<id>/`. A folder may bring its own objects, its own kinds of job, and its own verbs, and the site's build finds the folders with `import.meta.glob`.

Two things broke. The MCP server's build can't read `import.meta.glob`. And the server's strict type check fails on the stage's engine, which it imported directly.

Direction/14 also makes this format the ground of a new page, `/create`, where a chat draws a visitor's workflow on the stage.

## Decision

- **A script draws from the shared kit, and from at most one job's kit, which it names in `kit`.** That folder's objects, kinds of job, and verbs join the shared ones. A folder's verbs are made for its own objects and its own kind of job. REST's `fit` needs the API gate's cut-out. Inventory's `sell` needs a sale. So a script that mixes two folders could not play, and the checker says which kit a name comes from.
- **The kits are handed out as one list.** The shared kit comes first, then each folder that is switched on. Each object, kind, and verb has one line. A folder keeps its verbs' lines in its own `job.ts`, under `lines`, so a job's pull request still touches no shared file.
- **Each object may stand once in a scene.** The player finds each part by its name alone, and two of one object would share every name. Inventory's three marketplaces are three objects for that reason. Prior authorization's five objects join the shared kit on the same terms.
- **Every job's own script passes as a visitor's,** once its marks for the code view and its notice are out. A test holds that for all nine. Starting points will load these scripts into the chat.
- **The checker compiles the script on the stage's engine,** with the script's kit. On top of the schema, it checks that each name points at a station, a step, or something the kit draws. The engine is lenient, so these checks do most of the work. The compile is the last guard.
- **The server gets the format as one built file.** `mcp/scene.vite.config.ts` bundles `site/src/lib/scene-schema.ts`, the engine, and every folder's `job.ts` into `mcp/src/generated/scene.js`. Vite reads `import.meta.glob`, so nothing is left to find. The server imports that file. Its declaration, `scene.d.ts`, is written by hand and kept in the repo, so the type check reads the server and never the engine. A test checks that the built file gives exactly the names the declaration says.
- **The folders' list stands apart from their stills,** in `site/src/kit/job-folders.ts`. A server has no use for a picture.
- **A good script's link goes to `/create`,** with the script after `#scene=`. The limit stays at 12 KB.
- **A failure plan has room:** up to 24 troubles, since direction/16 makes each answer a trouble.

## What follows

- A new job folder is a new kit at once, with no change to the server.
- A job folder needs a line for each of its own verbs. A test fails without one.
- The build that bundles the format runs before the server's tests and before each deploy, with `pnpm run bundle` in `mcp/`.

## What it can't do

- It can't tell a made-up name from a real one. It refuses shapes, such as numbers, dates, and addresses.
- A shared verb at an odd station plays, but may look wrong. The engine moves the parts the station has.
- Twenty-four troubles may not fit in a 12 KB link. Slice 1b will measure real failure plans and say.
