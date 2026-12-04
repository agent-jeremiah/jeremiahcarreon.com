export interface Package {
  /** The package: a gzipped tar archive. */
  tarGz: Buffer;
  /** The list of hashes, one line for each file. */
  sums: string;
  /** The SHA-256 of the package itself, in hex. */
  sha256: string;
}

/** Packs every file in a folder, with a list of their hashes. */
export function packFolder(folder: string): Package {
  void folder;
  throw new Error("Not written yet.");
}
