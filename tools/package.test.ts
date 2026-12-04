import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { packFolder } from "./package.ts";

const made: string[] = [];

/** Makes a folder with these files in it, written in the order given. */
function folderWith(files: Record<string, string>): string {
  const folder = mkdtempSync(join(tmpdir(), "package-test-"));
  made.push(folder);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

afterEach(() => {
  for (const folder of made.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

const site = {
  "index.html": "<h1>Home</h1>\n",
  "404.html": "<h1>No such address</h1>\n",
  "_astro/index.abc123.css": "body { margin: 0 }\n",
  "fonts/archivo.woff2": "not really a font",
  ".well-known/security.txt": "Contact: mailto:me@example.com\n",
  _headers: "/*\n  X-Content-Type-Options: nosniff\n",
};

const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

/** Writes the package to disk and asks the system's tar what is in it. */
function unpacked(tarGz: Buffer): { folder: string; listing: string[] } {
  const folder = mkdtempSync(join(tmpdir(), "package-test-out-"));
  made.push(folder);
  const file = join(folder, "package.tar.gz");
  writeFileSync(file, tarGz);
  const listing = execFileSync(
    "tar",
    ["--numeric-owner", "--utc", "-tvzf", file],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n");
  mkdirSync(join(folder, "files"));
  execFileSync("tar", ["-xzf", file, "-C", join(folder, "files")]);
  return { folder: join(folder, "files"), listing };
}

describe("what goes into the package", () => {
  test("every file in the folder, and a list of their hashes", () => {
    const { listing } = unpacked(packFolder(folderWith(site)).tarGz);
    const names = listing.map((line) => line.split(/\s+/).at(-1));
    expect(names).toEqual([
      ".well-known/security.txt",
      "404.html",
      "SHA256SUMS",
      "_astro/index.abc123.css",
      "_headers",
      "fonts/archivo.woff2",
      "index.html",
    ]);
  });

  test("each file comes out with the same bytes that went in", () => {
    const { folder } = unpacked(packFolder(folderWith(site)).tarGz);
    for (const [path, text] of Object.entries(site)) {
      expect(readFileSync(join(folder, path), "utf8")).toBe(text);
    }
  });

  test("a file that is not text comes out the same too", () => {
    const bytes = Buffer.from(Array.from({ length: 2000 }, (_, i) => i % 256));
    const source = folderWith({ "index.html": "x" });
    writeFileSync(join(source, "image.png"), bytes);
    const { folder } = unpacked(packFolder(source).tarGz);
    expect(readFileSync(join(folder, "image.png")).equals(bytes)).toBe(true);
  });
});

describe("the list of hashes", () => {
  test("has one line for each file, in order, in the form sha256sum reads", () => {
    const { sums } = packFolder(folderWith(site));
    const lines = sums.trimEnd().split("\n");
    expect(lines).toHaveLength(Object.keys(site).length);
    expect(lines[0]).toBe(
      `${sha256(site[".well-known/security.txt"])}  .well-known/security.txt`,
    );
    expect(lines.at(-1)).toBe(`${sha256(site["index.html"])}  index.html`);
    expect(sums.endsWith("\n")).toBe(true);
  });

  test("the copy inside the package is the same list", () => {
    const pack = packFolder(folderWith(site));
    const { folder } = unpacked(pack.tarGz);
    expect(readFileSync(join(folder, "SHA256SUMS"), "utf8")).toBe(pack.sums);
  });

  test("the system's own sha256sum accepts every line", () => {
    const { folder } = unpacked(packFolder(folderWith(site)).tarGz);
    const report = execFileSync(
      "sha256sum",
      ["--check", "--strict", "SHA256SUMS"],
      {
        cwd: folder,
        encoding: "utf8",
      },
    );
    expect(report.trim().split("\n")).toHaveLength(Object.keys(site).length);
    expect(report).not.toMatch(/FAILED/);
  });
});

describe("the package's own hash", () => {
  test("is the SHA-256 of the package's bytes", () => {
    const pack = packFolder(folderWith(site));
    expect(pack.sha256).toBe(sha256(pack.tarGz));
    expect(pack.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("changes when one byte of one file changes", () => {
    const first = packFolder(folderWith(site));
    const second = packFolder(
      folderWith({ ...site, "index.html": "<h1>Home!</h1>\n" }),
    );
    expect(second.sha256).not.toBe(first.sha256);
  });
});

describe("the same files always give the same package", () => {
  test("packed twice", () => {
    const folder = folderWith(site);
    expect(packFolder(folder).sha256).toBe(packFolder(folder).sha256);
  });

  test("whatever order the files were written in", () => {
    const reversed = Object.fromEntries(Object.entries(site).reverse());
    expect(packFolder(folderWith(reversed)).sha256).toBe(
      packFolder(folderWith(site)).sha256,
    );
  });

  test("whenever the files were written", () => {
    const folder = folderWith(site);
    const before = packFolder(folder).sha256;
    const longAgo = new Date("2001-02-03T04:05:06Z");
    for (const path of Object.keys(site)) {
      utimesSync(join(folder, path), longAgo, longAgo);
    }
    expect(packFolder(folder).sha256).toBe(before);
  });

  test("whatever permissions the files have on this machine", () => {
    const folder = folderWith(site);
    const before = packFolder(folder).sha256;
    chmodSync(join(folder, "index.html"), 0o600);
    chmodSync(join(folder, "404.html"), 0o755);
    expect(packFolder(folder).sha256).toBe(before);
  });

  test("the package names no user, no machine, and no time", () => {
    const pack = packFolder(folderWith(site));
    const { listing } = unpacked(pack.tarGz);
    for (const line of listing) {
      expect(line).toMatch(/^-rw-r--r-- 0\/0 +\d+ 1970-01-01 00:00 /);
    }
    // Bytes 4 to 7 of a gzip file hold a time. They are zero.
    expect([...pack.tarGz.subarray(4, 8)]).toEqual([0, 0, 0, 0]);
    // Bit 3 of byte 3 says a file name follows. It is not set.
    expect((pack.tarGz[3] ?? 0xff) & 0b1000).toBe(0);
  });
});

describe("folders it refuses to pack", () => {
  test("an empty folder", () => {
    expect(() => packFolder(folderWith({}))).toThrow(/no files/);
  });

  test("a folder that is not there", () => {
    // Node itself refuses, with its code for "no such file or folder".
    expect(() => packFolder("/no/such/folder")).toThrow(/ENOENT/);
  });

  test("a link to a file somewhere else, which could pull a private file in", () => {
    const folder = folderWith(site);
    symlinkSync("/etc/hostname", join(folder, "leak.txt"));
    expect(() => packFolder(folder)).toThrow(/link/);
  });

  test("a link to a folder somewhere else", () => {
    const folder = folderWith(site);
    symlinkSync("/etc", join(folder, "more"));
    expect(() => packFolder(folder)).toThrow(/link/);
  });

  test.each([
    ["a space", "my page.html"],
    ["a line break", "a\nb.html"],
    ["a quote", 'a".html'],
    ["a backslash", "a\\b.html"],
    ["a letter with an accent", "café.html"],
  ])("a file whose name has %s", (_label, name) => {
    expect(() => packFolder(folderWith({ [name]: "x" }))).toThrow(/name/);
  });

  test("a file already named SHA256SUMS, which the list needs", () => {
    expect(() => packFolder(folderWith({ ...site, SHA256SUMS: "x" }))).toThrow(
      /SHA256SUMS/,
    );
  });

  test("a path longer than the format's 100 characters", () => {
    const long = `${"a".repeat(60)}/${"b".repeat(60)}.html`;
    expect(() => packFolder(folderWith({ [long]: "x" }))).toThrow(/long/);
  });
});
