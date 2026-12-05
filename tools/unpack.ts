// Unpacks a package into a new folder, and proves that the folder holds
// exactly the files the package lists.
//
// Not written yet. The tests in unpack.test.ts say what it must do.

export type Unpacked = { ok: true; files: number } | { ok: false; why: string };

/**
 * Unpacks the package into the folder, which must not be there yet. The
 * list of hashes is taken out of the folder and written to its own path.
 * Not written yet.
 */
export function unpackSite(
  packagePath: string,
  folder: string,
  sumsPath: string,
): Unpacked {
  return {
    ok: false,
    why: `Not written yet (${packagePath}, ${folder}, ${sumsPath}).`,
  };
}
