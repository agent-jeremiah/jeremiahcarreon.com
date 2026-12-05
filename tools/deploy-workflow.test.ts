import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parse } from "yaml";
import { tagFor } from "./releases.ts";

// What happens on main after a merge: the review gate, every check, and
// then the package is attested and published. These tests read the real
// workflow files, and they run the real scripts of the steps that have
// one. No test uses the network.

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const record = (value: unknown): Json => (isRecord(value) ? value : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const workflows = join(import.meta.dirname, "..", ".github", "workflows");

/** A workflow file, parsed. A missing file reads as an empty one. */
function workflow(name: string): Json {
  const path = join(workflows, name);
  if (!existsSync(path)) return {};
  const parsed: unknown = parse(readFileSync(path, "utf8"));
  return record(parsed);
}

const jobsOf = (name: string) => record(workflow(name).jobs);
const jobOf = (name: string, job: string) => record(jobsOf(name)[job]);
const stepsOf = (name: string, job: string) =>
  list(jobOf(name, job).steps).map(record);

/** The one step of a job whose script holds these words. */
function scriptStep(name: string, job: string, words: string): Json {
  const found = stepsOf(name, job).filter((step) =>
    text(step.run).includes(words),
  );
  if (found.length !== 1) {
    throw new Error(
      `${name} should have one step in the ${job} job that runs "${words}". It has ${String(found.length)}.`,
    );
  }
  return record(found[0]);
}

/** A value under "needs", which may be one name or a list. */
const needsOf = (job: Json): unknown[] =>
  typeof job.needs === "string" ? [job.needs] : list(job.needs);

const FULL_COMMIT = /^[0-9a-f]{40}$/;
const pinned = (action: string) => new RegExp(`^${action}@[0-9a-f]{40}$`);

let folder = "";

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "deploy-workflow-test-"));
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

// The machine's own git settings stay out, and so does anything a real
// run on GitHub would have set.
const cleanEnv = (): Record<string, string> => ({
  PATH: process.env.PATH ?? "",
  HOME: folder,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_CEILING_DIRECTORIES: folder,
  GIT_AUTHOR_NAME: "A test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "A test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
});

/** Runs a step's script the way GitHub does: bash, stopping at the first failure. */
function runScript(script: string, cwd: string, env: Record<string, string>) {
  const result = spawnSync("bash", ["-e", "-c", script], {
    cwd,
    env: { ...cleanEnv(), ...env },
    encoding: "utf8",
  });
  return {
    status: result.status,
    lines: result.stdout
      .trim()
      .split("\n")
      .filter((line) => line !== ""),
  };
}

const commit = "0123456789abcdef0123456789abcdef01234567";
const other = "89abcdef0123456789abcdef0123456789abcdef";
const packageName = `jeremiahcarreon.com-${commit}.tar.gz`;

describe("the deploy workflow", () => {
  const deploy = () => workflow("deploy.yml");
  const job = (name: string) => jobOf("deploy.yml", name);

  describe("when it runs", () => {
    test("on a push to main, and on nothing else", () => {
      expect(deploy().on).toEqual({ push: { branches: ["main"] } });
    });

    test("one run at a time, and a run that has started is never cut short", () => {
      expect(deploy().concurrency).toEqual({
        group: "deploy",
        "cancel-in-progress": false,
      });
    });

    test("it is the only workflow that runs on a push", () => {
      const onPush = readdirSync(workflows)
        .filter((name) => /\.ya?ml$/.test(name))
        .filter((name) => {
          const on = workflow(name).on;
          return isRecord(on)
            ? "push" in on
            : list(on).includes("push") || on === "push";
        });
      expect(onPush).toEqual(["deploy.yml"]);
    });
  });

  describe("its jobs", () => {
    test("are the gate, the checks, and the publishing, in that order", () => {
      expect(Object.keys(jobsOf("deploy.yml"))).toEqual([
        "gate",
        "checks",
        "publish",
      ]);
    });

    test("the gate waits for nothing, so it always runs", () => {
      expect(Object.keys(jobsOf("deploy.yml"))).toContain("gate");
      expect(needsOf(job("gate"))).toEqual([]);
    });

    test("the checks wait for the gate", () => {
      expect(needsOf(job("checks"))).toEqual(["gate"]);
    });

    test("nothing is published unless the gate and every check passed", () => {
      expect(needsOf(job("publish"))).toEqual(["gate", "checks"]);
    });

    test("no job has a condition, and none may fail quietly", () => {
      const jobs = Object.entries(jobsOf("deploy.yml"));
      expect(jobs.length).toBe(3);
      for (const [name, value] of jobs) {
        const keys = Object.keys(record(value));
        expect(keys, name).not.toContain("if");
        expect(keys, name).not.toContain("continue-on-error");
      }
      const steps = stepsOf("deploy.yml", "publish");
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        expect(Object.keys(step), text(step.name)).not.toContain("if");
        expect(Object.keys(step), text(step.name)).not.toContain(
          "continue-on-error",
        );
      }
    });

    test("the gate is the review gate's own workflow, and the checks are CI's", () => {
      expect(job("gate").uses).toBe("./.github/workflows/review-gate.yml");
      expect(job("checks").uses).toBe("./.github/workflows/ci.yml");
    });

    test("the checks are asked to pack the site, and the gate is asked for nothing more", () => {
      expect(job("checks").with).toEqual({ pack: true });
      expect(Object.keys(job("gate"))).not.toContain("with");
    });
  });

  describe("what each job may do", () => {
    test("no job gets more than it asks for: the workflow itself grants nothing", () => {
      expect(deploy().permissions).toEqual({});
    });

    test("the gate may read the code and the pull requests, and no more", () => {
      expect(job("gate").permissions).toEqual({
        contents: "read",
        "pull-requests": "read",
      });
    });

    test("the checks may read the code, and no more", () => {
      expect(job("checks").permissions).toEqual({ contents: "read" });
    });

    test("the last job may write a release and an attestation, and no more", () => {
      expect(job("publish").permissions).toEqual({
        contents: "write",
        "id-token": "write",
        attestations: "write",
      });
    });

    // GitHub stops a run before it starts if a called workflow asks for
    // more than its caller gives.
    test("each called workflow asks for exactly what its caller gives it", () => {
      expect(workflow("review-gate.yml").permissions).toEqual(
        job("gate").permissions,
      );
      expect(workflow("ci.yml").permissions).toEqual(job("checks").permissions);
    });

    test("no job is handed a secret, and none names an environment", () => {
      const source = existsSync(join(workflows, "deploy.yml"))
        ? readFileSync(join(workflows, "deploy.yml"), "utf8")
        : "";
      expect(source).not.toBe("");
      // No expression reads a secret. A comment may still use the word.
      expect(source).not.toMatch(/\$\{\{[^}]*\bsecrets\b/);
      for (const value of Object.values(jobsOf("deploy.yml"))) {
        expect(Object.keys(record(value))).not.toContain("secrets");
        expect(Object.keys(record(value))).not.toContain("environment");
      }
    });
  });

  // The job that can write runs no code from this repo. It takes the
  // package from the job before it, and uses two pinned actions and the
  // tools the runner comes with.
  describe("the job that publishes", () => {
    const steps = () => stepsOf("deploy.yml", "publish");

    test("never checks out the repo, and uses these two actions and no other", () => {
      const used = steps()
        .map((step) => text(step.uses))
        .filter((uses) => uses !== "");
      expect(used.length).toBe(2);
      expect(used[0]).toMatch(pinned("actions/download-artifact"));
      expect(used[1]).toMatch(pinned("actions/attest"));
    });

    test("has five steps: stop if published, fetch, check, attest, publish", () => {
      const kinds = steps().map((step) => {
        if (text(step.uses).startsWith("actions/download-artifact@")) {
          return "fetch";
        }
        if (text(step.uses).startsWith("actions/attest@")) return "attest";
        if (text(step.run).includes("git ls-remote")) return "stop";
        if (text(step.run).includes("sha256sum")) return "check";
        if (text(step.run).includes("gh release create")) return "publish";
        return "something else";
      });
      expect(kinds).toEqual(["stop", "fetch", "check", "attest", "publish"]);
    });

    test("no value is written into a script: each one comes through the environment", () => {
      const scripts = steps()
        .map((step) => text(step.run))
        .filter((run) => run !== "");
      expect(scripts.length).toBe(3);
      for (const script of scripts) expect(script).not.toContain("${{");
    });

    test("it runs on a pinned image, with a time limit", () => {
      expect(job("publish")["runs-on"]).toBe("ubuntu-24.04");
      expect(job("publish")["timeout-minutes"]).toBe(5);
    });

    test("fetches the package the checks job packed, into a folder of its own", () => {
      const [fetch] = steps().filter((step) =>
        text(step.uses).startsWith("actions/download-artifact@"),
      );
      expect(record(fetch).with).toEqual({ name: "package", path: "package" });
    });

    test("attests this commit's package, and hands the attestation to the last step", () => {
      const [attest] = steps().filter((step) =>
        text(step.uses).startsWith("actions/attest@"),
      );
      expect(record(attest).id).toBe("attest");
      expect(record(attest).with).toEqual({
        "subject-path": "package/jeremiahcarreon.com-${{ github.sha }}.tar.gz",
      });
      const publish = scriptStep("deploy.yml", "publish", "gh release create");
      expect(record(publish.env).BUNDLE).toBe(
        "${{ steps.attest.outputs.bundle-path }}",
      );
    });
  });

  // A commit gets one package. A second run of the whole workflow for the
  // same commit would build a second one, with another build time in it.
  // So the job stops before it attests anything.
  describe("the step that stops if the commit already has a package", () => {
    const step = () => scriptStep("deploy.yml", "publish", "git ls-remote");

    const script = [
      "status=0",
      'git ls-remote --exit-code --tags "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY" "refs/tags/site-$GITHUB_SHA" > /dev/null || status=$?',
      'if [ "$status" = 0 ]; then',
      '  echo "::error::This commit already has a published package, and a commit gets one. To try a failed job again, re-run only the failed jobs."',
      "  exit 1",
      "fi",
      'if [ "$status" != 2 ]; then',
      '  echo "::error::GitHub did not say whether this commit has a package yet."',
      "  exit 1",
      "fi",
      "",
    ].join("\n");

    test("its script is exactly this one, so any change to it must change this test too", () => {
      expect(step().run).toBe(script);
    });

    test("it is the first step, and it needs no token", () => {
      expect(stepsOf("deploy.yml", "publish")[0]).toEqual(step());
      expect(Object.keys(step()).sort()).toEqual(["name", "run"]);
    });

    /** A stand-in for GitHub: a folder that holds one repo, with these tags. */
    function server(tags: string[]) {
      const root = mkdtempSync(join(folder, "server-"));
      const repo = join(root, "owner", "repo");
      mkdirSync(repo, { recursive: true });
      const git = (...args: string[]) =>
        execFileSync("git", args, {
          cwd: repo,
          env: cleanEnv(),
          encoding: "utf8",
        });
      git("init", "--quiet", "--initial-branch=main");
      git("commit", "--quiet", "--allow-empty", "-m", "Start");
      for (const tag of tags) git("tag", tag);
      return root;
    }

    const run = (root: string) =>
      runScript(text(step().run), mkdtempSync(join(folder, "work-")), {
        GITHUB_SERVER_URL: `file://${root}`,
        GITHUB_REPOSITORY: "owner/repo",
        GITHUB_SHA: commit,
      });

    test("no release for this commit: the job goes on", () => {
      expect(run(server([]))).toEqual({ status: 0, lines: [] });
    });

    test("releases for other commits only: the job goes on", () => {
      expect(run(server([tagFor(other), "v1.0.0"]))).toEqual({
        status: 0,
        lines: [],
      });
    });

    test("a release for this commit: the job stops, and says why", () => {
      expect(run(server([tagFor(commit)]))).toEqual({
        status: 1,
        lines: [
          "::error::This commit already has a published package, and a commit gets one. To try a failed job again, re-run only the failed jobs.",
        ],
      });
    });

    test("no answer: the job stops, and does not read that as no release", () => {
      const nowhere = mkdtempSync(join(folder, "no-server-"));
      expect(run(nowhere)).toEqual({
        status: 1,
        lines: [
          "::error::GitHub did not say whether this commit has a package yet.",
        ],
      });
    });
  });

  describe("the step that checks the package before it is attested", () => {
    const step = () => scriptStep("deploy.yml", "publish", "sha256sum");

    const script = [
      'package="jeremiahcarreon.com-$GITHUB_SHA.tar.gz"',
      "shopt -s dotglob nullglob",
      "found=(*)",
      'if [ "${found[*]}" != "$package $package.sha256" ]; then',
      '  echo "::error::The job before should hand over this commit\'s package and its hash, and nothing else."',
      "  exit 1",
      "fi",
      'if [ "$(cat "$package.sha256")" != "$(sha256sum "$package" | cut -d " " -f 1)  $package" ]; then',
      '  echo "::error::The hash file does not hold the hash of the package."',
      "  exit 1",
      "fi",
      'echo "The package is $package, and its hash file holds its hash."',
      "",
    ].join("\n");

    test("its script is exactly this one, so any change to it must change this test too", () => {
      expect(step().run).toBe(script);
    });

    test("it runs in the folder the package was fetched into", () => {
      expect(step()["working-directory"]).toBe("package");
      expect(Object.keys(step()).sort()).toEqual([
        "name",
        "run",
        "working-directory",
      ]);
    });

    const sha256 = (data: string) =>
      createHash("sha256").update(data).digest("hex");
    const bytes = "the package's bytes";

    /** Runs the step in a folder that holds these files. */
    function run(files: Record<string, string>) {
      const dir = mkdtempSync(join(folder, "fetched-"));
      for (const [name, data] of Object.entries(files)) {
        writeFileSync(join(dir, name), data);
      }
      return runScript(text(step().run), dir, { GITHUB_SHA: commit });
    }

    const wrongFiles = {
      status: 1,
      lines: [
        "::error::The job before should hand over this commit's package and its hash, and nothing else.",
      ],
    };
    const wrongHash = {
      status: 1,
      lines: ["::error::The hash file does not hold the hash of the package."],
    };

    test("this commit's package and its true hash: the job goes on", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256(bytes)}  ${packageName}\n`,
        }),
      ).toEqual({
        status: 0,
        lines: [
          `The package is ${packageName}, and its hash file holds its hash.`,
        ],
      });
    });

    test("another commit's package: the job stops", () => {
      const name = `jeremiahcarreon.com-${other}.tar.gz`;
      expect(
        run({
          [name]: bytes,
          [`${name}.sha256`]: `${sha256(bytes)}  ${name}\n`,
        }),
      ).toEqual(wrongFiles);
    });

    test("a file more than the two: the job stops", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256(bytes)}  ${packageName}\n`,
          "one-more.txt": "more",
        }),
      ).toEqual(wrongFiles);
    });

    test("a hidden file more than the two: the job stops", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256(bytes)}  ${packageName}\n`,
          ".hidden": "more",
        }),
      ).toEqual(wrongFiles);
    });

    test("no hash file, no package, or nothing at all: the job stops", () => {
      expect(run({ [packageName]: bytes })).toEqual(wrongFiles);
      expect(
        run({
          [`${packageName}.sha256`]: `${sha256(bytes)}  ${packageName}\n`,
        }),
      ).toEqual(wrongFiles);
      expect(run({})).toEqual(wrongFiles);
    });

    test("a hash file with the hash of other bytes: the job stops", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256("other bytes")}  ${packageName}\n`,
        }),
      ).toEqual(wrongHash);
    });

    test("a hash file that vouches for some other file: the job stops", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256(bytes)}  some-other-file\n`,
        }),
      ).toEqual(wrongHash);
    });

    test("a hash file with a second line: the job stops", () => {
      expect(
        run({
          [packageName]: bytes,
          [`${packageName}.sha256`]: `${sha256(bytes)}  ${packageName}\n${sha256(bytes)}  ${packageName}\n`,
        }),
      ).toEqual(wrongHash);
    });
  });

  describe("the step that publishes the release", () => {
    const step = () => scriptStep("deploy.yml", "publish", "gh release create");

    const script = [
      'package="jeremiahcarreon.com-$GITHUB_SHA.tar.gz"',
      'cp "$BUNDLE" "package/$package.sigstore.json"',
      'gh release create "site-$GITHUB_SHA" \\',
      '  "package/$package" \\',
      '  "package/$package.sha256" \\',
      '  "package/$package.sigstore.json" \\',
      '  --repo "$GITHUB_REPOSITORY" \\',
      '  --target "$GITHUB_SHA" \\',
      '  --title "The site at ${GITHUB_SHA:0:7}" \\',
      '  --notes "$NOTES"',
      "",
    ].join("\n");

    test("its script is exactly this one, so any change to it must change this test too", () => {
      expect(step().run).toBe(script);
    });

    test("it is the last step, and it alone is handed the token", () => {
      const steps = stepsOf("deploy.yml", "publish");
      expect(steps.at(-1)).toEqual(step());
      expect(Object.keys(record(step().env)).sort()).toEqual([
        "BUNDLE",
        "GH_TOKEN",
        "NOTES",
      ]);
      expect(record(step().env).GH_TOKEN).toBe("${{ github.token }}");
      for (const earlier of steps.slice(0, -1)) {
        expect(JSON.stringify(earlier)).not.toContain("github.token");
      }
    });

    /**
     * Runs the step with a stand-in for the gh command. The stand-in
     * writes down what it was asked, and whether each file was there.
     */
    function run(parts: { bundle: boolean; ghExit?: number }) {
      const work = mkdtempSync(join(folder, "publish-"));
      const bin = join(work, "bin");
      mkdirSync(bin);
      mkdirSync(join(work, "package"));
      writeFileSync(join(work, "package", packageName), "the package");
      writeFileSync(join(work, "package", `${packageName}.sha256`), "a hash");
      const bundle = join(work, "attestation.json");
      if (parts.bundle) writeFileSync(bundle, '{"an":"attestation"}');
      const asked = join(work, "asked");
      writeFileSync(
        join(bin, "gh"),
        [
          "#!/usr/bin/env bash",
          'printf "%s\\0" "$@" > "$ASKED"',
          'for arg in "$@"; do',
          '  case "$arg" in package/*) [ -f "$arg" ] || exit 9 ;; esac',
          "done",
          'exit "${GH_EXIT:-0}"',
          "",
        ].join("\n"),
      );
      chmodSync(join(bin, "gh"), 0o755);
      const result = runScript(text(step().run), work, {
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        ASKED: asked,
        GH_EXIT: String(parts.ghExit ?? 0),
        GITHUB_SHA: commit,
        GITHUB_REPOSITORY: "owner/repo",
        BUNDLE: bundle,
        NOTES: "Two lines\nof notes.",
      });
      return {
        status: result.status,
        asked: existsSync(asked)
          ? readFileSync(asked, "utf8").split("\0").slice(0, -1)
          : null,
        work,
      };
    }

    test("it asks for a release under the commit's tag, at the commit, with the three files", () => {
      const { status, asked } = run({ bundle: true });
      expect(status).toBe(0);
      expect(asked).toEqual([
        "release",
        "create",
        tagFor(commit),
        `package/${packageName}`,
        `package/${packageName}.sha256`,
        `package/${packageName}.sigstore.json`,
        "--repo",
        "owner/repo",
        "--target",
        commit,
        "--title",
        "The site at 0123456",
        "--notes",
        "Two lines\nof notes.",
      ]);
    });

    test("the third file is the attestation, byte for byte", () => {
      const { work } = run({ bundle: true });
      expect(
        readFileSync(
          join(work, "package", `${packageName}.sigstore.json`),
          "utf8",
        ),
      ).toBe('{"an":"attestation"}');
    });

    test("with no attestation, it stops before it asks for anything", () => {
      const { status, asked } = run({ bundle: false });
      expect(status).not.toBe(0);
      expect(asked).toBeNull();
    });

    test("if GitHub refuses the release, the step fails", () => {
      expect(run({ bundle: true, ghExit: 1 }).status).toBe(1);
    });

    // Routine. The words are for a reader of the release page.
    test("the notes name the commit and say what each of the three files is", () => {
      const notes = text(record(step().env).NOTES);
      expect(notes).toContain("${{ github.sha }}");
      for (const ending of [".tar.gz", ".sha256", ".sigstore.json"]) {
        expect(notes).toContain(ending);
      }
      expect(notes).toContain("SHA256SUMS");
    });
  });
});

describe("the CI workflow, now that the deploy workflow calls it", () => {
  const ci = () => workflow("ci.yml");
  const steps = () => stepsOf("ci.yml", "ci");

  test("runs on every pull request and when it is called, and on nothing else", () => {
    const on = record(ci().on);
    expect(Object.keys(on)).toEqual(["pull_request", "workflow_call"]);
    expect(on.pull_request).toBeNull();
  });

  test("takes one setting from its caller, and it is off unless the caller turns it on", () => {
    const inputs = record(record(record(ci().on).workflow_call).inputs);
    expect(Object.keys(inputs)).toEqual(["pack"]);
    const pack = record(inputs.pack);
    expect(pack.type).toBe("boolean");
    expect(pack.default).toBe(false);
    expect(Object.keys(pack)).not.toContain("required");
  });

  test("packs the site last, after every check has passed, and only when asked", () => {
    const all = steps();
    const pack = record(all.at(-2));
    const hand = record(all.at(-1));
    expect(pack.run).toBe(
      'node tools/pack-site.ts site/dist "$RUNNER_TEMP/package"',
    );
    expect(pack.if).toBe("inputs.pack");
    expect(text(hand.uses)).toMatch(pinned("actions/upload-artifact"));
    expect(hand.if).toBe("inputs.pack");
    expect(hand.with).toEqual({
      name: "package",
      path: "${{ runner.temp }}/package",
      "if-no-files-found": "error",
      overwrite: true,
    });
  });

  // This one passes today. It pins what is already true of every check.
  test("every step before those runs every time, and none may fail quietly", () => {
    const before = steps().slice(0, -2);
    expect(before.length).toBeGreaterThan(10);
    for (const step of before) {
      expect(Object.keys(step), text(step.name)).not.toContain("if");
      expect(Object.keys(step), text(step.name)).not.toContain(
        "continue-on-error",
      );
    }
  });

  test("it hands over one thing, the package: no other step uploads anything", () => {
    const uploads = steps().filter((step) =>
      text(step.uses).startsWith("actions/upload-artifact@"),
    );
    expect(uploads.length).toBe(1);
  });
});

describe("the review gate's workflow, now that the deploy workflow calls it", () => {
  const gate = () => workflow("review-gate.yml");
  const step = () => scriptStep("review-gate.yml", "gate", "check-review-gate");

  test("runs when it is called and when it is started by hand, and on nothing else", () => {
    const on = record(gate().on);
    expect(Object.keys(on)).toEqual(["workflow_call", "workflow_dispatch"]);
    expect(on.workflow_call).toBeNull();
    expect(on.workflow_dispatch).toBeNull();
  });

  // This one passes today. It pins what is already true, because the new
  // script counts on it: the checkout fetches tags only when it fetches the
  // whole history.
  test("fetches the whole history, and the tags come with it", () => {
    const [checkout] = stepsOf("review-gate.yml", "gate");
    expect(text(record(checkout).uses)).toMatch(pinned("actions/checkout"));
    expect(record(checkout).with).toEqual({
      "persist-credentials": false,
      "fetch-depth": 0,
    });
  });

  const script = [
    'if [ "$EVENT" = push ]; then',
    "  range=$(node tools/gate-range.ts)",
    "else",
    "  range=$(node tools/gate-range.ts --all)",
    "fi",
    'node tools/check-review-gate.ts "$range"',
    "",
  ].join("\n");

  test("the step's script is exactly this one, so any change to it must change this test too", () => {
    expect(step().run).toBe(script);
  });

  test("the step is handed the kind of event and a token, and nothing else", () => {
    expect(step().env).toEqual({
      GITHUB_TOKEN: "${{ github.token }}",
      EVENT: "${{ github.event_name }}",
    });
    expect(Object.keys(step()).sort()).toEqual(["env", "name", "run"]);
    expect(gate().permissions).toEqual({
      contents: "read",
      "pull-requests": "read",
    });
  });

  /**
   * A folder with stand-ins for the two tools. The first prints a range,
   * or fails. The second says what it was handed.
   */
  function fixture() {
    const dir = mkdtempSync(join(folder, "gate-"));
    mkdirSync(join(dir, "tools"));
    writeFileSync(
      join(dir, "tools", "gate-range.ts"),
      [
        'console.error("asked for: " + (process.argv.slice(2).join(" ") || "the commits with no package"));',
        "if (process.env.RANGE_EXIT) process.exit(Number(process.env.RANGE_EXIT));",
        `console.log(process.argv[2] === "--all" ? "${other}..${commit}" : "${commit}..${other}");`,
        "",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "tools", "check-review-gate.ts"),
      [
        'console.log("the gate was handed: " + process.argv.slice(2).join(" | "));',
        'process.exit(Number(process.env.GATE_EXIT ?? "0"));',
        "",
      ].join("\n"),
    );
    return dir;
  }

  const run = (env: Record<string, string>) =>
    runScript(text(step().run), fixture(), env);

  test("on a push, the gate is handed the commits that have no package yet", () => {
    expect(run({ EVENT: "push" })).toEqual({
      status: 0,
      lines: [`the gate was handed: ${commit}..${other}`],
    });
  });

  test("started by hand, the gate is handed every commit", () => {
    expect(run({ EVENT: "workflow_dispatch" })).toEqual({
      status: 0,
      lines: [`the gate was handed: ${other}..${commit}`],
    });
  });

  test("if the range can't be worked out, the step fails and the gate is not run on nothing", () => {
    expect(run({ EVENT: "push", RANGE_EXIT: "1" })).toEqual({
      status: 1,
      lines: [],
    });
    expect(run({ EVENT: "workflow_dispatch", RANGE_EXIT: "1" })).toEqual({
      status: 1,
      lines: [],
    });
  });

  // This one passes today, with the script as it was.
  test("if the gate fails, the step fails", () => {
    expect(run({ EVENT: "push", GATE_EXIT: "1" }).status).toBe(1);
  });

  // Routine. It passes as soon as the files are there.
  test("the two tools it runs are in the repo", () => {
    expect(existsSync(join(import.meta.dirname, "gate-range.ts"))).toBe(true);
    expect(existsSync(join(import.meta.dirname, "check-review-gate.ts"))).toBe(
      true,
    );
  });
});

// A control. It passes before the workflow is written, and shows that the
// stand-in commit IDs in this file are the kind the tools take.
describe("the test's own commit IDs", () => {
  test("are full commit IDs", () => {
    expect(commit).toMatch(FULL_COMMIT);
    expect(other).toMatch(FULL_COMMIT);
    expect(commit).not.toBe(other);
  });
});
