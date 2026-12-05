// Unpacks a package into a new folder, and proves that the folder holds
// exactly the files the package lists.
//
// The deploy uploads a folder. This is how that folder is known to be the
// attested package and nothing else: it did not exist before, the system's
// tar filled it, and packing it again in memory gives the very list of
// hashes that came inside the package.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { packFolder } from "./package.ts";

export type Unpacked = { ok: true; files: number } | { ok: false; why: string };

const SUMS_NAME = "SHA256SUMS";

/**
 * Unpacks the package into the folder, which must not be there yet. The
 * list of hashes is taken out of the folder and written to its own path.
 */
export function unpackSite(
  packagePath: string,
  folder: string,
  sumsPath: string,
): Unpacked {
  if (existsSync(folder)) {
    return {
      ok: false,
      why: "The folder to unpack into is already there. It has to be made fresh.",
    };
  }
  mkdirSync(folder, { recursive: true });

  try {
    // tar refuses a member that would land outside the folder, and then
    // ends with a failure.
    execFileSync("tar", ["-xzf", packagePath, "-C", folder], {
      stdio: "ignore",
    });
  } catch {
    return { ok: false, why: "The package could not be unpacked." };
  }

  const listPath = join(folder, SUMS_NAME);
  let list: string;
  try {
    list = readFileSync(listPath, "utf8");
  } catch {
    return { ok: false, why: "The package holds no list of hashes." };
  }
  // The list is not one of the site's files. It goes next to the folder.
  rmSync(listPath);

  let packed;
  try {
    packed = packFolder(folder);
  } catch (error) {
    return {
      ok: false,
      why: error instanceof Error ? error.message : String(error),
    };
  }
  if (packed.sums !== list) {
    return {
      ok: false,
      why: "The unpacked folder does not hold exactly the files the package lists.",
    };
  }

  writeFileSync(sumsPath, list);
  return { ok: true, files: list.trimEnd().split("\n").length };
}
