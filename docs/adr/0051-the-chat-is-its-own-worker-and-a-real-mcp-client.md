# 51. The chat is its own Worker, and a real MCP client

Status: proposed with the pull request that adds it. If another pull request takes number 51 first, this one moves to the next free number.

## Context

Direction/14 moves the center of the site to `/create`. A visitor describes a chore, and a chat draws their workflow on the stage, plays it, and helps them plan it. Direction/16 makes the talk long, for a person who isn't technical. Direction/17 approves a paid model, and asks for a talk that stays cheap.

## Decision

- **The site never hosts or runs a visitor's workflow, and never holds their keys or data.** This is my decision, final as of 6 December 2026. The site designs and previews. The visitor builds and runs their workflow on their own machine, or a developer of theirs does. Nothing here may be built to run a visitor's workflow on my account, or to keep a visitor's keys, records, or talk.
- **The chat is its own Worker,** on the site's origin, by the route `jeremiahcarreon.com/api/chat`. The site stays static. Cloudflare treats a Worker on a custom domain, as the site is, as an origin, and Workers on routes run before it. So only that one path reaches the chat. A fault in the chat can't take the site down.
- **The chat is a real MCP client.** It speaks the protocol to the MCP server: the handshake, the tool list, and the calls. It has no side door into the server's code. On Cloudflare it reaches the server through a service binding. On one machine, it uses plain HTTP to 127.0.0.1. The site's chat and a visitor's own agent use the same server and the same tools.
- **The page carries the talk and the script.** The Worker stores neither. Each turn sends the talk so far and the last checked script. Only a script that passed the server's check is drawn.
- **The model never rewrites the whole script after the first sketch** (direction/17). It sends changes to `change_scene` as JSON Patch. The Worker fills in the script it carries. The model reads the current script as a block in the newest message.
- **The model sits behind one interface with two drivers.** `recorded` replays saved turns for tests, CI, and the preview, and the page says the replies are recorded. `live` calls the Claude API, in slice 2. Tool calls run for real in both. The system prompt and the tool list are the same on every turn, and they are cached.
- **The key is never in the repo or on the agent's machine.** On Cloudflare it is a secret, set by hand. On one machine it is read from an environment variable.
- **Every cap is in config and tested:** characters in a message, turns in a talk, tokens in a reply, tool calls in a turn, requests from one caller in an hour, and dollars in a day. A reply's cost comes from the API's usage numbers and a price table that carries its source and the date it was read.
- **The day's counter is a Durable Object with SQLite storage,** which the Workers Free plan includes. A caller is counted by a mark: a hash of the address with a salt that changes each hour and is then thrown away. The address is never stored. If the counter fails, the chat closes for the turn. It never runs uncapped.
- **A record seam runs through the chat and the server** (direction/15). Each handshake, tool call, talk, refusal, and cap reached goes through one function. Until slice 6 it writes nowhere. An event holds no free text: never what a visitor typed, what the model wrote, a script, an argument, or an address.

## What follows

- The page and the Worker both check a message for text shaped like a key, with one list in `site/src/lib/key-shapes.ts`. A message that matches is never sent.
- The server's body limit is 32 KB, for a 12 KB script and its changes.
- One command runs the site, the server, and the chat on one machine, from a bundle, with Node only.

## What it can't do

- The recorded talks only follow their own words. A visitor who types something else in the preview is told to pick an example.
- The per-caller cap counts addresses, so people behind one shared address share one count.
