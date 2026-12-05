import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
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
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { packFolder } from "./package.ts";
import { unpackSite } from "./unpack.ts";

// The deploy uploads a folder. That folder has to hold exactly the files
// of the attested package: no file more, no file less, and no byte
// changed. So the package is unpacked into a folder that was not there
// before, and the folder is then packed again in memory. Its list of
// hashes has to equal the list that came inside the package.
//
// Every package here is made fresh in a temporary folder. The odd ones
// are made with the system's own tar.

const command = join(import.meta.dirname, "unpack-site.ts");

let root = "";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "unpack-test-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");

const site = {
  "index.html": "<h1>Home</h1>\n",
  "404.html": "<h1>Not found</h1>\n",
  "resume.txt": "A resume.\n",
  _headers: "/*\n  X-Content-Type-Options: nosniff\n",
  "_astro/site.css": "body { margin: 0 }\n",
  ".well-known/security.txt": "Contact: mailto:someone@example.com\n",
};

/** A new folder that holds these files. */
function folderWith(files: Record<string, string>): string {
  const dir = mkdtempSync(join(root, "built-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

/** The list of hashes the packager would write for these files. */
function sumsOf(files: Record<string, string>): string {
  return Object.keys(files)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((path) => `${sha256(files[path] ?? "")}  ${path}\n`)
    .join("");
}

/** A package of these files, made by the real packager. */
function realPackage(files: Record<string, string>) {
  const pack = packFolder(folderWith(files));
  const path = join(mkdtempSync(join(root, "package-")), "site.tar.gz");
  writeFileSync(path, pack.tarGz);
  return { path, sums: pack.sums };
}

/**
 * A package made with the system's tar from a folder, as it is. The
 * caller decides what the folder holds, list included.
 */
function tarOf(dir: string, ...more: string[]): string {
  const path = join(mkdtempSync(join(root, "package-")), "site.tar.gz");
  execFileSync("tar", ["-czf", path, ...more, "-C", dir, "."]);
  return path;
}

/** Where a test unpacks to. Neither path is there yet. */
function target() {
  const dir = mkdtempSync(join(root, "work-"));
  return { folder: join(dir, "site", "dist"), sums: join(dir, "SHA256SUMS") };
}

/** Every file under a folder, as paths from that folder. */
function filesIn(folder: string, inside = ""): string[] {
  return readdirSync(join(folder, inside), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = inside === "" ? entry.name : `${inside}/${entry.name}`;
      return entry.isDirectory() ? filesIn(folder, path) : [path];
    },
  );
}

describe("a package made by the packager", () => {
  test("unpacks to exactly its files, byte for byte", () => {
    const pack = realPackage(site);
    const to = target();
    expect(unpackSite(pack.path, to.folder, to.sums)).toEqual({
      ok: true,
      files: 6,
    });
    expect(filesIn(to.folder).sort()).toEqual(Object.keys(site).sort());
    for (const [path, text] of Object.entries(site)) {
      expect(readFileSync(join(to.folder, path), "utf8")).toBe(text);
    }
  });

  test("the list of hashes is taken out of the folder and written to its own path", () => {
    const pack = realPackage(site);
    const to = target();
    unpackSite(pack.path, to.folder, to.sums);
    expect(existsSync(join(to.folder, "SHA256SUMS"))).toBe(false);
    expect(readFileSync(to.sums, "utf8")).toBe(pack.sums);
    expect(pack.sums).toBe(sumsOf(site));
  });

  test("the folder then packs back to the very same package", () => {
    const pack = realPackage(site);
    const to = target();
    unpackSite(pack.path, to.folder, to.sums);
    expect(packFolder(to.folder).tarGz.equals(readFileSync(pack.path))).toBe(
      true,
    );
  });

  test("a package of one file works too", () => {
    const pack = realPackage({ "index.html": "<h1>Home</h1>\n" });
    const to = target();
    expect(unpackSite(pack.path, to.folder, to.sums)).toEqual({
      ok: true,
      files: 1,
    });
  });
});

describe("a folder that is already there", () => {
  test("is refused, even when it is empty, so nothing but the package can be in it", () => {
    const pack = realPackage(site);
    const to = target();
    mkdirSync(to.folder, { recursive: true });
    expect(unpackSite(pack.path, to.folder, to.sums)).toEqual({
      ok: false,
      why: "The folder to unpack into is already there. It has to be made fresh.",
    });
    expect(filesIn(to.folder)).toEqual([]);
    expect(existsSync(to.sums)).toBe(false);
  });

  test("is refused when it holds a file, and the file is left alone", () => {
    const pack = realPackage(site);
    const to = target();
    mkdirSync(to.folder, { recursive: true });
    writeFileSync(join(to.folder, "left-over.html"), "old");
    expect(unpackSite(pack.path, to.folder, to.sums)).toEqual({
      ok: false,
      why: "The folder to unpack into is already there. It has to be made fresh.",
    });
    expect(filesIn(to.folder)).toEqual(["left-over.html"]);
  });
});

describe("a package that does not hold what its list says", () => {
  const mismatch = {
    ok: false,
    why: "The unpacked folder does not hold exactly the files the package lists.",
  };

  test("one file's bytes differ from the list", () => {
    const dir = folderWith({ ...site, "resume.txt": "Another resume.\n" });
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual(mismatch);
  });

  test("one file more than the list", () => {
    const dir = folderWith({ ...site, "extra.html": "<h1>Extra</h1>\n" });
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual(mismatch);
  });

  test("a hidden file more than the list", () => {
    const dir = folderWith({ ...site, ".hidden": "more" });
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual(mismatch);
  });

  test("one file fewer than the list", () => {
    const rest = Object.fromEntries(
      Object.entries(site).filter(([path]) => path !== "resume.txt"),
    );
    const dir = folderWith(rest);
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual(mismatch);
  });

  test("a list in another order, or with a line more", () => {
    const reversed = sumsOf(site).trimEnd().split("\n").reverse().join("\n");
    for (const list of [`${reversed}\n`, `${sumsOf(site)}\n`]) {
      const dir = folderWith(site);
      writeFileSync(join(dir, "SHA256SUMS"), list);
      const to = target();
      expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual(mismatch);
    }
  });

  test("the same files and a true list, packed by another tool, are fine", () => {
    // What counts is what the folder holds. The package's own hash is
    // checked apart from this, against the attestation.
    const dir = folderWith(site);
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual({
      ok: true,
      files: 6,
    });
  });
});

describe("a package that is not a plain set of files", () => {
  test("no list of hashes inside", () => {
    const to = target();
    expect(unpackSite(tarOf(folderWith(site)), to.folder, to.sums)).toEqual({
      ok: false,
      why: "The package holds no list of hashes.",
    });
    expect(existsSync(to.sums)).toBe(false);
  });

  test("a link inside", () => {
    const dir = folderWith(site);
    symlinkSync("/etc/hostname", join(dir, "link.txt"));
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(unpackSite(tarOf(dir), to.folder, to.sums)).toEqual({
      ok: false,
      why: "The folder holds a link, which the package can't follow.",
    });
  });

  test("a file that would land outside the folder: nothing is written there", () => {
    const dir = folderWith(site);
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    mkdirSync(join(dir, "deep"));
    writeFileSync(join(dir, "outside.txt"), "should not get out");
    // The system's tar stores this member as ../outside.txt.
    const path = join(mkdtempSync(join(root, "package-")), "site.tar.gz");
    execFileSync("tar", [
      "-czf",
      path,
      "--absolute-names",
      "-C",
      join(dir, "deep"),
      "../outside.txt",
      "../index.html",
      "../SHA256SUMS",
    ]);
    expect(
      execFileSync("tar", ["-tzf", path, "--absolute-names"], {
        encoding: "utf8",
      }),
    ).toContain("../outside.txt");
    const to = target();
    expect(unpackSite(path, to.folder, to.sums)).toEqual({
      ok: false,
      why: "The package could not be unpacked.",
    });
    expect(existsSync(join(dirname(to.folder), "outside.txt"))).toBe(false);
    expect(existsSync(join(dirname(to.folder), "index.html"))).toBe(false);
  });

  test("a file that is not a package at all", () => {
    const path = join(mkdtempSync(join(root, "package-")), "site.tar.gz");
    writeFileSync(path, "not a package");
    const to = target();
    expect(unpackSite(path, to.folder, to.sums)).toEqual({
      ok: false,
      why: "The package could not be unpacked.",
    });
  });

  test("a package that is not there", () => {
    const to = target();
    expect(
      unpackSite(join(root, "no-such-file.tar.gz"), to.folder, to.sums),
    ).toEqual({ ok: false, why: "The package could not be unpacked." });
  });
});

describe("the command, run for real", () => {
  function run(...args: string[]) {
    const result = spawnSync(process.execPath, [command, ...args], {
      encoding: "utf8",
    });
    return {
      exitCode: result.status,
      out: result.stdout.trim(),
      said: result.stderr.trim(),
    };
  }

  test("a good package: it ends with 0 and says what it did", () => {
    const pack = realPackage(site);
    const to = target();
    expect(run(pack.path, to.folder, to.sums)).toEqual({
      exitCode: 0,
      out: "Unpacked 6 files. The folder holds exactly the files the package lists.",
      said: "",
    });
    expect(readFileSync(to.sums, "utf8")).toBe(pack.sums);
  });

  test("a package with a file more than its list: it ends with 1 and says why", () => {
    const dir = folderWith({ ...site, "extra.html": "<h1>Extra</h1>\n" });
    writeFileSync(join(dir, "SHA256SUMS"), sumsOf(site));
    const to = target();
    expect(run(tarOf(dir), to.folder, to.sums)).toEqual({
      exitCode: 1,
      out: "",
      said: "The unpacked folder does not hold exactly the files the package lists.",
    });
  });

  test.each([
    ["no arguments", []],
    ["one argument", ["site.tar.gz"]],
    ["two arguments", ["site.tar.gz", "dist"]],
    ["four arguments", ["site.tar.gz", "dist", "sums", "more"]],
  ])("%s: it ends with 2 and unpacks nothing", (_label, args) => {
    expect(run(...args)).toEqual({
      exitCode: 2,
      out: "",
      said: "Give the package, the folder to unpack into, and where the list of hashes goes.",
    });
  });
});
