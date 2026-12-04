import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { checkWorkflow } from "./workflow-guard.ts";

const pin = "3d3c42e5aac5ba805825da76410c181273ba90b1";

function workflow(parts: { on?: string; uses?: string; top?: string }): string {
  const on = parts.on ?? "on:\n  pull_request:\n  push:\n    branches: [main]";
  const top = parts.top ?? "permissions:\n  contents: read";
  const uses = parts.uses ?? `actions/checkout@${pin}`;
  return [
    "name: Example",
    on,
    top,
    "jobs:",
    "  build:",
    "    runs-on: ubuntu-24.04",
    "    steps:",
    `      - uses: ${uses}`,
    "      - run: echo hello",
  ].join("\n");
}

describe("a workflow that follows the rules", () => {
  test("pull_request and push, with a pinned action, has no problems", () => {
    expect(checkWorkflow(workflow({}))).toEqual([]);
  });

  test("an action in this repo needs no pin", () => {
    expect(
      checkWorkflow(workflow({ uses: "./.github/actions/setup" })),
    ).toEqual([]);
  });
});

describe("triggers that run with the repo's rights for a fork", () => {
  test.each(["pull_request_target", "workflow_run"])(
    "%s as the only trigger is refused",
    (trigger) => {
      const problems = checkWorkflow(workflow({ on: `on: ${trigger}` }));
      expect(problems).toEqual([`It uses the ${trigger} trigger.`]);
    },
  );

  test.each(["pull_request_target", "workflow_run"])(
    "%s in a list of triggers is refused",
    (trigger) => {
      const problems = checkWorkflow(
        workflow({ on: `on: [push, ${trigger}]` }),
      );
      expect(problems).toEqual([`It uses the ${trigger} trigger.`]);
    },
  );

  test.each(["pull_request_target", "workflow_run"])(
    "%s as a key with settings is refused",
    (trigger) => {
      const problems = checkWorkflow(
        workflow({ on: `on:\n  push:\n  ${trigger}:\n    types: [completed]` }),
      );
      expect(problems).toEqual([`It uses the ${trigger} trigger.`]);
    },
  );

  test("a quoted trigger name is refused too", () => {
    const problems = checkWorkflow(
      workflow({ on: 'on: ["pull_request_target"]' }),
    );
    expect(problems).toEqual(["It uses the pull_request_target trigger."]);
  });

  test("a workflow with no trigger at all is refused", () => {
    const problems = checkWorkflow(workflow({ on: "env:\n  A: b" }));
    expect(problems).toEqual(["It has no triggers."]);
  });
});

describe("actions that are not pinned to a full commit", () => {
  test.each([
    ["a tag", "actions/checkout@v7"],
    ["a branch", "actions/checkout@main"],
    ["a short commit", "actions/checkout@3d3c42e"],
    ["no version", "actions/checkout"],
    ["a container image tag", "docker://alpine:3.22"],
  ])("%s is refused", (_label, uses) => {
    expect(checkWorkflow(workflow({ uses }))).toEqual([
      `The action ${uses} is not pinned to a full commit.`,
    ]);
  });

  test("a container image pinned by digest is accepted", () => {
    const uses = `docker://alpine@sha256:${"a".repeat(64)}`;
    expect(checkWorkflow(workflow({ uses }))).toEqual([]);
  });

  test("a shared workflow called from a job must be pinned too", () => {
    const text = [
      "on: push",
      "permissions:",
      "  contents: read",
      "jobs:",
      "  call:",
      "    uses: someone/shared/.github/workflows/build.yml@v1",
    ].join("\n");
    expect(checkWorkflow(text)).toEqual([
      "The action someone/shared/.github/workflows/build.yml@v1 is not pinned to a full commit.",
    ]);
  });
});

describe("the token a workflow gets", () => {
  test("a workflow that sets no permissions at the top is refused", () => {
    const problems = checkWorkflow(workflow({ top: "env:\n  A: b" }));
    expect(problems).toEqual([
      "It sets no permissions at the top, so its token gets the defaults.",
    ]);
  });

  test("write-all at the top is refused", () => {
    const problems = checkWorkflow(workflow({ top: "permissions: write-all" }));
    expect(problems).toEqual(["It gives its token every permission."]);
  });
});

describe("files that are not workflows", () => {
  test.each([
    ["an empty file", ""],
    ["a list", "- a\n- b"],
    ["broken YAML", "on: [push\njobs: {"],
  ])("%s is refused", (_label, text) => {
    expect(checkWorkflow(text)).toEqual(["It is not a workflow file."]);
  });
});

describe("several problems at once", () => {
  test("each one is reported", () => {
    const problems = checkWorkflow(
      workflow({
        on: "on: workflow_run",
        uses: "actions/checkout@v7",
        top: "env:\n  A: b",
      }),
    );
    expect(problems).toEqual([
      "It uses the workflow_run trigger.",
      "The action actions/checkout@v7 is not pinned to a full commit.",
      "It sets no permissions at the top, so its token gets the defaults.",
    ]);
  });
});

describe("the workflows in this repo", () => {
  const folder = join(import.meta.dirname, "..", ".github", "workflows");
  const files = readdirSync(folder).filter((name) => /\.ya?ml$/.test(name));

  test("there is at least one, so this check can't pass on nothing", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files)("%s follows the rules", (name) => {
    expect(checkWorkflow(readFileSync(join(folder, name), "utf8"))).toEqual([]);
  });
});
