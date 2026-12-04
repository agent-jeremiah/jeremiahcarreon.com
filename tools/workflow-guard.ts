import { parse } from "yaml";

// Both triggers can run with the repo's own rights on behalf of a pull
// request from a fork. No workflow in this repo may use them.
const FORBIDDEN_TRIGGERS = ["pull_request_target", "workflow_run"];

const FULL_COMMIT = /@[0-9a-f]{40}$/;
const IMAGE_DIGEST = /^docker:\/\/.+@sha256:[0-9a-f]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The trigger names under `on`, whichever of the three forms it takes. */
function triggerNames(on: unknown): string[] {
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return on.map(String);
  if (isRecord(on)) return Object.keys(on);
  return [];
}

/** Every `uses` value: one per step, and one per job that calls a workflow. */
function usedActions(jobs: unknown): string[] {
  if (!isRecord(jobs)) return [];
  const found: string[] = [];
  for (const job of Object.values(jobs)) {
    if (!isRecord(job)) continue;
    if (typeof job.uses === "string") found.push(job.uses);
    if (!Array.isArray(job.steps)) continue;
    for (const step of job.steps) {
      if (isRecord(step) && typeof step.uses === "string") {
        found.push(step.uses);
      }
    }
  }
  return found;
}

function isPinned(uses: string): boolean {
  // An action in this repo goes through the same pull requests as the
  // rest of the repo.
  if (uses.startsWith("./")) return true;
  if (uses.startsWith("docker://")) return IMAGE_DIGEST.test(uses);
  return FULL_COMMIT.test(uses);
}

/** Lists what is wrong with one workflow file. An empty list means nothing. */
export function checkWorkflow(text: string): string[] {
  let workflow: unknown;
  try {
    workflow = parse(text);
  } catch {
    return ["It is not a workflow file."];
  }
  if (!isRecord(workflow)) return ["It is not a workflow file."];

  const problems: string[] = [];

  const triggers = triggerNames(workflow.on);
  if (triggers.length === 0) problems.push("It has no triggers.");
  for (const trigger of FORBIDDEN_TRIGGERS) {
    if (triggers.includes(trigger)) {
      problems.push(`It uses the ${trigger} trigger.`);
    }
  }

  for (const uses of usedActions(workflow.jobs)) {
    if (!isPinned(uses)) {
      problems.push(`The action ${uses} is not pinned to a full commit.`);
    }
  }

  if (!("permissions" in workflow)) {
    problems.push(
      "It sets no permissions at the top, so its token gets the defaults.",
    );
  } else if (workflow.permissions === "write-all") {
    problems.push("It gives its token every permission.");
  }

  return problems;
}
