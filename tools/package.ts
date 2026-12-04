// Packs the built site into one archive with a list of hashes.
//
// The same files always give the same package, byte for byte. So the
// package's hash names exactly one set of files, and anyone can check a
// file on the live site against the list inside.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

export interface Package {
  /** The package: a gzipped tar archive. */
  tarGz: Buffer;
  /** The list of hashes, one line for each file. */
  sums: string;
  /** The SHA-256 of the package itself, in hex. */
  sha256: string;
}

const SUMS_NAME = "SHA256SUMS";

// Plain names only. The list of hashes has one line for each file, so a
// name with a space or a line break in it would break the list.
const PLAIN_PATH = /^[A-Za-z0-9._/-]+$/;

// The archive format gives a path 100 characters.
const LONGEST_PATH = 100;

const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

/** Every file under a folder, as paths from that folder, in byte order. */
function filesIn(folder: string, inside = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(folder, inside), {
    withFileTypes: true,
  })) {
    const path = inside === "" ? entry.name : `${inside}/${entry.name}`;
    if (entry.isSymbolicLink()) {
      // A link could pull a file from outside the folder into the package.
      throw new Error(
        "The folder holds a link, which the package can't follow.",
      );
    }
    if (entry.isDirectory()) {
      found.push(...filesIn(folder, path));
    } else if (entry.isFile()) {
      found.push(path);
    } else {
      throw new Error("The folder holds something that is not a file.");
    }
  }
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** A number as octal digits that fill a header field, ended by a zero byte. */
function octal(value: number, fieldLength: number): string {
  return value.toString(8).padStart(fieldLength - 1, "0") + "\0";
}

/**
 * One file as a tar entry: a 512-byte header, then the data, padded to a
 * whole number of 512-byte blocks.
 *
 * Every entry gets the same mode, owner 0, and time 0. So the archive says
 * nothing about the machine that made it, and never changes on its own.
 */
function tarEntry(path: string, data: Buffer): Buffer {
  const header = Buffer.alloc(512);
  header.write(path, 0, "ascii"); // name
  header.write(octal(0o644, 8), 100, "ascii"); // mode
  header.write(octal(0, 8), 108, "ascii"); // owner
  header.write(octal(0, 8), 116, "ascii"); // group
  header.write(octal(data.length, 12), 124, "ascii"); // size
  header.write(octal(0, 12), 136, "ascii"); // time
  header.write("        ", 148, "ascii"); // checksum, as spaces for now
  header.write("0", 156, "ascii"); // type: a plain file
  header.write("ustar\0", 257, "ascii"); // format
  header.write("00", 263, "ascii"); // format version
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(octal(checksum, 7) + " ", 148, "ascii");
  const padding = Buffer.alloc((512 - (data.length % 512)) % 512);
  return Buffer.concat([header, data, padding]);
}

/** Packs every file in a folder, with a list of their hashes. */
export function packFolder(folder: string): Package {
  const paths = filesIn(folder);
  if (paths.length === 0) throw new Error("The folder holds no files.");

  const files = new Map<string, Buffer>();
  for (const path of paths) {
    if (!PLAIN_PATH.test(path)) {
      throw new Error("A file name holds a character the package can't list.");
    }
    if (path === SUMS_NAME) {
      throw new Error(`The folder already holds a file named ${SUMS_NAME}.`);
    }
    if (path.length > LONGEST_PATH) {
      throw new Error("A file's path is too long for the archive format.");
    }
    files.set(path, readFileSync(join(folder, path)));
  }

  const sums = [...files]
    .map(([path, data]) => `${sha256(data)}  ${path}\n`)
    .join("");
  files.set(SUMS_NAME, Buffer.from(sums));

  const inOrder = [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const tar = Buffer.concat([
    ...inOrder.map(([path, data]) => tarEntry(path, data)),
    Buffer.alloc(1024), // Two empty blocks end the archive.
  ]);

  // Node writes no time and no file name into the gzip header.
  const tarGz = gzipSync(tar, { level: 9 });
  return { tarGz, sums, sha256: sha256(tarGz) };
}
