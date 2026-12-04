// Packs a built site into one archive, named for the commit.
//
//   node tools/pack-site.ts <built folder> <output folder>
//
// It writes two files to the output folder:
//
//   jeremiahcarreon.com-<commit>.tar.gz          the package
//   jeremiahcarreon.com-<commit>.tar.gz.sha256   its hash, as sha256sum reads it
//
// Inside the package, SHA256SUMS lists the hash of every file.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { packFolder } from "./package.ts";

const [folder, output] = process.argv.slice(2);
if (folder === undefined || output === undefined) {
  console.error("Give the built folder and the output folder.");
  process.exit(2);
}

const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.error("git did not give a full commit ID.");
  process.exit(1);
}

const pack = packFolder(folder);
const name = `jeremiahcarreon.com-${commit}.tar.gz`;
mkdirSync(output, { recursive: true });
writeFileSync(join(output, name), pack.tarGz);
writeFileSync(join(output, `${name}.sha256`), `${pack.sha256}  ${name}\n`);

const files = pack.sums.trimEnd().split("\n").length;
console.log(`Packed ${String(files)} files into ${name}.`);
console.log(`${String(pack.tarGz.length)} bytes. SHA-256: ${pack.sha256}`);
