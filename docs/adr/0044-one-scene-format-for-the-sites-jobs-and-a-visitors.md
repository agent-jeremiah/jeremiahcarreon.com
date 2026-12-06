# 44. One scene format, for the site's jobs and a visitor's

Status: proposed with the pull request that adds it. It is a suggestion, and I have not seen it yet. If another pull request takes number 44 first, this one moves to the next free number.

## Context

The project manager's design asks for "animate your own workflow". A developer's agent writes a scene for their own job, and the site plays it. That only works if a visitor's scene and the site's own scenes follow one format.

## Decision

- The format is a JSON Schema of the 2020-12 draft, in `site/src/lib/scene-schema.ts`. It follows `Scene` in `site/src/lib/stage.ts` as pull request 77 has it.
- The same file holds a small checker that reads the schema, so no package is needed. The site and the MCP server import the same file.
- On top of the schema, the checker makes sure each name points at a real station, step, or part.
- Every word in a scene, names included, is held to the same refusals as the server's other tools. A scene that looks like it holds a key, a patient's details, or an address is refused, and nothing in it is said back.
- A good scene gets a link to the player at `/play`, with the scene after the `#` as base64url of its JSON. The part after the `#` never reaches a server.
- The site's own prior authorization scene must pass. A test holds that.

## What follows

- When the engine grows, this file grows with it, in the same pull request.
- The player page is its own pull request, behind a switch that is off.

## What it can't do

- It can't tell a made-up name from a real one. It refuses shapes, such as numbers, dates, and addresses.
