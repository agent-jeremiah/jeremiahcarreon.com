// Makes the bundle for the one command, from direction/14:
//
//   node local/pack.ts <where the .tar.gz goes>
//
// It builds the site and the MCP server's bundle, then makes one file,
// serve.mjs, that holds the local server, the chat, and the MCP server,
// with nothing left to install. Beside it go the built site and the MCP
// server's samples. The bundle needs Node 22 or later, and nothing else.
//
// It writes only to a folder of its own under the system's temporary
// folder, and to the path it is given.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const out = process.argv[2];
if (out === undefined || !out.endsWith(".tar.gz")) {
  console.error("Give the path of the .tar.gz to write.");
  process.exit(1);
}

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = (...args: string[]) => {
  execFileSync("pnpm", args, { cwd: repo, stdio: "inherit" });
};

run("--filter", "site", "run", "build");
run("--filter", "mcp", "run", "bundle");

const staging = mkdtempSync(join(tmpdir(), "create-local-"));
const folder = join(staging, "create-local");
mkdirSync(folder);

await build({
  root: repo,
  logLevel: "warn",
  publicDir: false,
  build: {
    ssr: join(repo, "local", "serve.ts"),
    outDir: folder,
    emptyOutDir: false,
    minify: false,
    target: "node22",
    rolldownOptions: { output: { entryFileNames: "serve.mjs" } },
  },
  // Everything goes in the one file, so nothing needs installing.
  ssr: { noExternal: true },
});

cpSync(join(repo, "site", "dist"), join(folder, "site"), { recursive: true });
cpSync(
  join(repo, "mcp", "src", "generated", "bundle.json"),
  join(folder, "mcp-bundle.json"),
);

const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
  cwd: repo,
})
  .toString()
  .trim();
writeFileSync(
  join(folder, "README.txt"),
  readFileSync(join(repo, "local", "README.txt"), "utf8").replace(
    "{commit}",
    commit,
  ),
);

mkdirSync(dirname(resolve(out)), { recursive: true });
try {
  execFileSync("tar", ["-czf", resolve(out), "-C", staging, "create-local"]);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
console.log(`Wrote ${resolve(out)}, from ${commit}.`);
