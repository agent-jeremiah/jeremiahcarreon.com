# 49. The robot's own moves sit on top of the scenes

Status: proposed with the pull request that adds the robot as the face of the site.

## Context

Extra 4 in the project manager's list makes the robot the face of the site. In a job, it nods when a run ends and wipes its brow when a trouble is handled. Every job's scene is frozen in a fixture: prior authorization's in `site/src/kit/fixtures/`, and each job folder's in its `scene.before.json`. A test fails if a scene's frames change. So the nod and the wipe can't be frames in any scene.

## Decision

- **Moves on top, not frames.** The robot's head and its free arm each sit in a group of their own in `site/src/kit/RobotBody.astro`, with a drop of sweat by the brow. No scene names those groups. The player calls `site/src/scripts/robot-moves.ts` when a run ends and when a trouble's last beat is done. The moves are in `site/src/lib/robot-face.ts`.
- **Every trouble is handled.** A trouble that goes on and a trouble that stops both end with a wipe. A run that ends with no trouble, or after one that goes on, ends with a nod.
- **The tab icon is built.** It is made by `site/src/pages/favicon.svg.ts`, so the robotFace switch can pick between the robot's head and the old label. It is still one small file at `/favicon.svg`.

## What follows

- Any job with the robot in it nods and wipes its brow, with no change to its script. A job with no robot has none of these groups, and nothing happens.
- A move that should differ from job to job would need a scene's own data. That is a change to the engine.
