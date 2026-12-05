// Unpacks a package into a new folder, and checks the folder against the
// package's own list of hashes.
//
//   node tools/unpack-site.ts <package> <folder> <where the list goes>
//
// The folder must not be there yet. Afterwards it holds exactly the files
// the package lists, and the list itself is at the third path.
//
// It exits with 0 when that holds, with 1 when it does not, and with 2
// when it was not given three paths.
//
// The rules are in unpack.ts.

import { unpackSite } from "./unpack.ts";

const args = process.argv.slice(2);
const [packagePath, folder, sumsPath] = args;

if (
  args.length !== 3 ||
  packagePath === undefined ||
  folder === undefined ||
  sumsPath === undefined
) {
  console.error(
    "Give the package, the folder to unpack into, and where the list of hashes goes.",
  );
  process.exitCode = 2;
} else {
  const result = unpackSite(packagePath, folder, sumsPath);
  if (result.ok) {
    console.log(
      `Unpacked ${String(result.files)} ${result.files === 1 ? "file" : "files"}. The folder holds exactly the files the package lists.`,
    );
  } else {
    console.error(result.why);
    process.exitCode = 1;
  }
}
