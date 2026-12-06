# 48. Each job drawn from the kit is a folder

Status: proposed with pull request 94, which adds it.

## Context

Record 47 made scenes a kit and a script. The eBay store agent was the first job drawn that way, and seven more followed, one pull request each. Each of those pull requests changed the same shared files: the verbs inside `compile()`, the kit's list of objects and its contract, the renderer's list of drawings, the objects' stylesheet, the switches, the link preview list, the stills, and the job lists in five shared tests. So any two of them clashed, and dropping one meant picking its lines out of all those files. The owner asked to make it easy to scrap some of it. The project manager's plan said each job lives in its own folder, and the build finds the folders by itself.

## Decision

- **One folder per job.** A job drawn from the kit lives in `site/src/jobs/<id>/`. The folder holds `job.ts` (its id, its switch, its script, its own objects, job kind, and verbs, and the step its link preview stops at), `drawings.ts` (its drawings, for the build only), `job.css` (its look), `still.webp` (its still in the cabinet), and its own unit and browser tests.
- **The build finds the folders.** `site/src/kit/folders.ts` lists them with `import.meta.glob`. The pages, the renderer, the cabinet, and the link previews read that list. The browser uses the lazy form of the same glob, so a job's page loads only its own job's script, and the home page loads none.
- **The engine takes a job's own verbs.** A verb is a function of the beat, where everything is now, and `ctx`. `ctx` holds the helpers inside `compile()`, and `base`, the shared verb, so a job can wrap one for its own objects. A job's own objects and job kind join the shared kit for its script only. Fields only one job reads go in its own types, which extend the shared ones.
- **What stays shared.** Prior authorization's objects, and any object more than one job uses, stay in `site/src/kit/`. So do the shared verbs, and the look more than one job uses.
- **The print reads the built pages.** `pnpm run print` runs under Node, where the glob does not work. So it reads each picture's facts from the built `/link-preview` pages.
- **Shared tests read the folders.** The lists of drawn jobs, folder stills, plates, close shots, and link preview pictures come from the folders.

## What follows

- A job's pull request adds one folder and changes no shared file.
- Dropping a job means deleting its folder. Its page then says its scene is coming, and its folder in the cabinet shows no still.
- An object one job made, that a second job wants, moves into the shared kit in the second job's pull request, which says so.
- Two jobs can't both name an object or a job kind the same. A test says so.

## What it can't do

- A change to how every job moves is still a change to the engine, and every job's frames can change with it.
- Astro orders a page's stylesheets by where each one is imported. A change to the imports of a shared page can change that order. The job page imports its layout first to keep the site's own styles ahead.
