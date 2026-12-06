# 47. Scenes are a kit and a script

Status: proposed with the pull request that adds it. Its number is 47 because records 42 to 46 are in open pull requests.

## Context

The second pass drew prior authorization by hand: each part of the drawing, with a move in pixels at each beat. That took over an hour for one scene. Eight more jobs, each drawn and timed that way by a different hand, would not look like one site. A visitor's agent could not write a scene that way either, since it would have to pose another job's drawing. The project manager's design is in direction/07.

## Decision

- **The kit.** Scenes are made from drawn objects that know how to behave. Each object keeps one contract: a place to stand (its width, and its anchor), the points where the job comes in and goes out, its states (rest, receiving, working, sending, failed, dimmed), a line on what it is, and its slots for words. Its data is in `site/src/kit/kit.ts`, and its drawing is a component in the same folder.
- **The script.** A job is a cast of kit objects, beats with one verb each from a fixed list, troubles, and ways out. It says nothing about pixels. `compile()` in `site/src/kit/script.ts` stands the cast along the floor and turns each verb into frames.
- **One escape hatch.** A beat may carry frames of its own, for a moment no verb can do. A visitor's script may not.
- **One look.** The drawing's styles are one stylesheet, `site/src/kit/kit.css`, scoped to the drawing.
- **Prior authorization is the first script.** It compiles to the scene the second pass had, value for value, and a test holds that.

## What follows

- A new job is a script, plus any kit objects it adds. An object made for one job can be used by any other. Nobody changes an object another job uses without saying so.
- A new verb is added only when a storyboard needs it.
- The MCP server's scene format (#82) changes to the script's, since a visitor's agent can write a cast and verbs, but not poses.

## What it can't do

- The verbs are prior authorization's choreography, said in general terms. The next jobs will show where a verb needs an option it doesn't have yet.
- Each kit drawing is made for the place its station stood in prior authorization, and moves by one shift. A drawing that must change shape for another job needs its own slots.
