import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { FILE_LIMIT, readBundle, TOTAL_LIMIT } from "./bundle-samples.ts";

// What the server hands out is read at build time from the samples in
// this repo, the same files CI ran. Each sample has a site.json that
// lists its files. Only listed files go in. Nothing that looks like a
// secret goes in, and the build stops rather than leave one out quietly.

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "fixtures", "repo");
const REPO = join(HERE, "..");

const sha = (text: string) =>
  createHash("sha256").update(text, "utf8").digest("hex");

let made: string[] = [];
afterEach(() => {
  for (const one of made) rmSync(one, { recursive: true, force: true });
  made = [];
});

/** A throwaway repo with one sample, holding these files. */
function repoWith(
  files: Record<string, string>,
  site: unknown = { files: Object.keys(files) },
): string {
  const root = mkdtempSync(join(tmpdir(), "mcp-bundle-"));
  made.push(root);
  const sample = join(root, "samples", "one");
  mkdirSync(sample, { recursive: true });
  writeFileSync(join(sample, "site.json"), JSON.stringify(site));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(sample, path)), { recursive: true });
    writeFileSync(join(sample, path), text);
  }
  return root;
}

describe("reading the samples", () => {
  test("reads each listed file, byte for byte, with its size and hash", () => {
    const bundle = readBundle(FIXTURE);
    expect(bundle.samples.map((one) => one.name)).toEqual(["tiny-php"]);
    const [sample] = bundle.samples;
    expect(sample?.title).toBe("A tiny sample, for tests");
    expect(sample?.job).toBe("prior-authorization");
    expect(sample?.stack).toBe("PHP");
    expect(sample?.files.map((file) => file.path)).toEqual([
      "app/Letter.php",
      "compose.yaml",
      "infra/aws/main.tf",
    ]);
    for (const file of sample?.files ?? []) {
      const disk = readFileSync(
        join(FIXTURE, "samples", "tiny-php", file.path),
        "utf8",
      );
      expect(file.text, file.path).toBe(disk);
      expect(file.sha256, file.path).toBe(sha(disk));
      expect(file.bytes, file.path).toBe(Buffer.byteLength(disk));
    }
  });

  test("leaves out a file the list does not name", () => {
    const paths = readBundle(FIXTURE).samples[0]?.files.map((f) => f.path);
    expect(paths).not.toContain("notes.txt");
  });

  test("finds which jobs have a scene drawn, from the site's jobs folder, and skips tests", () => {
    expect(readBundle(FIXTURE).scenes).toEqual(["prior-authorization"]);
    const root = repoWith({ "a.php": "<?php\n" });
    const jobs = join(root, "site", "src", "jobs");
    mkdirSync(jobs, { recursive: true });
    writeFileSync(join(jobs, "rma-photo-review.ts"), "export {};\n");
    writeFileSync(join(jobs, "rma-photo-review.test.ts"), "export {};\n");
    writeFileSync(join(jobs, "sql-reporting.test.ts"), "export {};\n");
    expect(readBundle(root).scenes).toEqual(["rma-photo-review"]);
  });

  // Since the job folders (record 48), a job drawn from the kit is a
  // folder, src/jobs/<id>/, with a job.ts in it.
  test("finds a job drawn in a folder of its own, by the folder's job.ts", () => {
    const root = repoWith({ "a.php": "<?php\n" });
    const jobs = join(root, "site", "src", "jobs");
    for (const [folder, file] of [
      ["sql-reporting", "job.ts"],
      ["not-a-job", "job.ts"],
      ["rest-apis", "drawings.ts"],
    ] as const) {
      mkdirSync(join(jobs, folder), { recursive: true });
      writeFileSync(join(jobs, folder, file), "export {};\n");
    }
    writeFileSync(join(jobs, "prior-authorization.ts"), "export {};\n");
    expect(readBundle(root).scenes).toEqual([
      "prior-authorization",
      "sql-reporting",
    ]);
  });

  test("in this repo, every job on the site is drawn: prior authorization and each job folder", () => {
    const folders = readdirSync(join(REPO, "site", "src", "jobs"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(folders.length).toBeGreaterThan(0);
    expect(readBundle(REPO).scenes).toEqual(
      ["prior-authorization", ...folders].sort(),
    );
  });

  test("a repo with no samples yet gives an empty list, not an error", () => {
    const root = mkdtempSync(join(tmpdir(), "mcp-bundle-"));
    made.push(root);
    expect(readBundle(root)).toEqual({ samples: [], scenes: [] });
  });

  test("takes files listed as objects with a path, and ignores keys it does not know", () => {
    const root = repoWith(
      { "a.php": "<?php\n" },
      { files: [{ path: "a.php", lang: "php" }], ci: "samples.yml" },
    );
    const [sample] = readBundle(root).samples;
    expect(sample?.files.map((file) => file.path)).toEqual(["a.php"]);
    expect(sample?.title).toBe("one");
    expect(sample?.job).toBeNull();
    expect(sample?.stack).toBeNull();
  });

  test("names the stack from framework and language when site.json gives no stack, as the Laravel sample does", () => {
    const root = repoWith(
      { "a.php": "<?php\n" },
      { framework: "Laravel", language: "PHP", files: ["a.php"] },
    );
    expect(readBundle(root).samples[0]?.stack).toBe("Laravel on PHP");
  });

  test("with no title, a sample is named by its stack", () => {
    const root = repoWith(
      { "a.php": "<?php\n" },
      { framework: "Laravel", language: "PHP", files: ["a.php"] },
    );
    expect(readBundle(root).samples[0]?.title).toBe("Laravel on PHP");
  });

  test("a deploy folder lists its own files in deploy/site.json, and they come in under deploy/", () => {
    const root = repoWith(
      {
        "a.php": "<?php\n",
        "deploy/aws/main.tf": "# a stand-in\n",
        "deploy/aws/unlisted.tf": "# not listed\n",
      },
      { files: ["a.php"] },
    );
    writeFileSync(
      join(root, "samples", "one", "deploy", "site.json"),
      JSON.stringify({ files: ["aws/main.tf"] }),
    );
    const paths = readBundle(root).samples[0]?.files.map((file) => file.path);
    expect(paths).toEqual(["a.php", "deploy/aws/main.tf"]);
  });

  test("deploy/site.json is held to the same rules", () => {
    const root = repoWith({ "a.php": "<?php\n" }, { files: ["a.php"] });
    mkdirSync(join(root, "samples", "one", "deploy"), { recursive: true });
    writeFileSync(
      join(root, "samples", "one", "deploy", "site.json"),
      JSON.stringify({ files: ["../a.php"] }),
    );
    expect(() => readBundle(root)).toThrow(/not a plain path inside/);
  });

  test("the bundle the Worker ships is what the repo holds now, plus when and from what it was built", () => {
    const { build, ...shipped } = JSON.parse(
      readFileSync(join(HERE, "src", "generated", "bundle.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(shipped).toEqual(readBundle(REPO));
    expect(build).toMatchObject({
      builtAt: expect.stringMatching(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,
      ) as unknown,
    });
    const { commit } = build as { commit: unknown };
    expect(
      commit === null ||
        (typeof commit === "string" &&
          /^[0-9a-f]{40}( with local changes)?$/.test(commit)),
    ).toBe(true);
  });
});

describe("what stops the build", () => {
  test.each([
    ["a path that climbs out", "../outside.txt"],
    ["an absolute path", "/etc/hostname"],
    ["a path with a backslash", "app\\a.php"],
    ["an empty path", ""],
  ])("%s", (_, path) => {
    const root = repoWith({ "a.php": "<?php\n" }, { files: [path] });
    expect(() => readBundle(root)).toThrow(/not a plain path inside/);
  });

  test("a listed file that is not there", () => {
    const root = repoWith({ "a.php": "<?php\n" }, { files: ["b.php"] });
    expect(() => readBundle(root)).toThrow(/b\.php.*is not a file/);
  });

  test("a listed file that is a link", () => {
    const root = repoWith({ "a.php": "<?php\n" }, { files: ["b.php"] });
    symlinkSync(
      join(root, "samples", "one", "a.php"),
      join(root, "samples", "one", "b.php"),
    );
    expect(() => readBundle(root)).toThrow(/b\.php.*is not a file/);
  });

  test("a file listed twice", () => {
    const root = repoWith(
      { "a.php": "<?php\n" },
      { files: ["a.php", "a.php"] },
    );
    expect(() => readBundle(root)).toThrow(/twice/);
  });

  test.each([".env", "app/.env.local", "id_ed25519", "server.pem", "x.key"])(
    "a file named like a secret: %s",
    (path) => {
      const root = repoWith({ [path]: "x\n" });
      expect(() => readBundle(root)).toThrow(/looks like a secret/);
    },
  );

  test("an example env file is fine", () => {
    const root = repoWith({ ".env.example": "APP_KEY=\n" });
    expect(readBundle(root).samples[0]?.files[0]?.path).toBe(".env.example");
  });

  test("a file that holds a private key", () => {
    const root = repoWith({
      "a.txt": "-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n",
    });
    expect(() => readBundle(root)).toThrow(/private key/);
  });

  test("a file that is not UTF-8 text", () => {
    const root = repoWith({ "a.php": "<?php\n" });
    writeFileSync(
      join(root, "samples", "one", "a.php"),
      Buffer.from([0xff, 0xfe, 0x00]),
    );
    expect(() => readBundle(root)).toThrow(/not UTF-8 text/);
  });

  test("a file over the limit for one file", () => {
    const root = repoWith({ "a.txt": "x".repeat(FILE_LIMIT + 1) });
    expect(() => readBundle(root)).toThrow(/larger than/);
  });

  test("samples over the limit for all files together", () => {
    const files: Record<string, string> = {};
    const each = FILE_LIMIT - 1;
    for (let at = 0; at * each <= TOTAL_LIMIT; at++) {
      files[`f${String(at)}.txt`] = "x".repeat(each);
    }
    const root = repoWith(files);
    expect(() => readBundle(root)).toThrow(/together/);
  });

  test("a site.json with no list of files", () => {
    const root = repoWith({ "a.php": "<?php\n" }, { title: "x" });
    expect(() => readBundle(root)).toThrow(/site\.json.*files/);
  });

  test("a job that is not one of the site's jobs", () => {
    const root = repoWith(
      { "a.php": "<?php\n" },
      { job: "not-a-job", files: ["a.php"] },
    );
    expect(() => readBundle(root)).toThrow(/not one of the site's jobs/);
  });
});
