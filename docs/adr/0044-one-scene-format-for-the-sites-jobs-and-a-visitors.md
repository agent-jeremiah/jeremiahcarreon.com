# 44. One scene format, for the site's jobs and a visitor's

Note, 6 December 2026: [record 50](0050-a-visitors-script-draws-from-one-kit-and-the-server-checks-it-on-the-stages-engine.md) changes this record for the job folders. A script now draws from the shared kit and at most one job's kit, the server reads the format from a built file, and the link goes to `/create`.

Status: proposed with the pull request that adds it. It is a suggestion, and I have not seen it yet. If another pull request takes number 44 first, this one moves to the next free number.

## Context

The project manager's design asks for "animate your own workflow". A developer's agent writes a scene for their own job, and the site plays it. That only works if a visitor's scene and the site's own scenes follow one format.

## Decision

- The format is the script's, from decision record 47. A script says who is on stage and what happens. It has a cast of stations, each played by an object from the kit. It has beats, each with a caption, a station, and one verb from a fixed list. It has troubles, the values the agent picks, and the ways out. It says nothing about pixels. The engine turns each verb into motion.
- The schema is a JSON Schema of the 2020-12 draft, in `site/src/lib/scene-schema.ts`. Its list of kit objects comes from `site/src/kit/kit.ts`, and its list of verbs from `site/src/kit/script.ts`. There is no second copy of either.
- `get_scene_format` gives the schema, each kit object with its one line, each verb with one line, and one small worked example.
- The same file holds a small checker that reads the schema, so no package is needed. The site and the MCP server import the same file.
- On top of the schema, the checker makes sure each name points at a real station or beat, and that each id is used once. Then it compiles the script as a visitor's. So a script that passes is one the stage can play.
- A visitor's script may not carry poses. The site's own scripts may, for a moment no verb can do. The schema leaves poses out, and the compiler refuses them in a visitor's script too.
- The marks for the code view are not part of a visitor's script. A visitor's script has no code view. The site's own prior authorization script passes once its marks are taken out. A test holds that.
- Every word in a script, names included, is held to the same refusals as the server's other tools. Every word has a length limit. A script that looks like it holds a key, a patient's details, or an address is refused, and nothing in it is said back.
- A good script gets a link to the player at `/play`, with the script after the `#` as base64url of its JSON. A script for a link may be 12 KB at most. The part after the `#` never reaches a server.

## What changed, and why

The first version of this record handed out the engine's own format: parts by name, each with a move in pixels at each step. The project manager read it and kept its checker, its refusals, its size limit, and its link. The format changed to the script's for two reasons, in their words:

1. **A visitor's agent can't write it.** It would have to pose the parts of the prior authorization drawing. It can't describe a new workflow that way.
2. **Eight more scenes posed by hand, by different subagents, will not look like one site.** The kit and the script let the engine do the choreography, so every scene moves the same way.

There was also a plain reason. The kit changed the engine's scene, so the site's own scene no longer fit the old format.

## What follows

- When the kit gains an object or the script gains a verb, the format gains it at once, because it reads both lists.
- The player page is its own pull request, behind a switch that is off. It compiles the script as a visitor's, shows every word as text, says a visitor made it and I did not, and links back to my own jobs.

## What it can't do

- It can't tell a made-up name from a real one. It refuses shapes, such as numbers, dates, and addresses.
- The verbs still follow prior authorization's cast. A script whose cast leaves out one of its objects passes and plays, but the job may travel to the wrong place. The cast needs a front desk, where the job starts. And send plays the mail, whichever way out it names.
