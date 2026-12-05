// A stand-in for GitHub's command line tool, for the tests that run the
// verify page's commands exactly as printed. It knows one thing: how to
// check a file against an attestation, the way the real tool answered
// when I tried it on 5 December 2026.
//
// The made-up world says which file was attested, by which workflow, at
// which commit. Each limit the command passes is held against that. An
// option this stand-in does not know stops it.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

interface Attested {
  /** The SHA-256 of the file that was attested, in hex. */
  sha256: string;
  /** The SHA-256 of the attestation file that was published. */
  bundleSha256: string;
  /** The repo, as owner/name. */
  repo: string;
  /** The workflow file, as owner/name/.github/workflows/file. */
  workflow: string;
  ref: string;
  commit: string;
  /** "github-hosted" or "self-hosted". */
  runner: string;
}

const world = JSON.parse(
  readFileSync(process.env.STANDIN_WORLD ?? "", "utf8"),
) as { attested?: Attested };

function stop(message: string, code: number): never {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

const [group, action, file, ...rest] = process.argv.slice(2);
if (process.argv.length < 5 || group !== "attestation" || action !== "verify") {
  stop("standin gh: I only know `gh attestation verify <file>`", 2);
}

const given = new Map<string, string>();
for (let at = 0; at < rest.length; at += 1) {
  const option = rest[at];
  if (option === "--deny-self-hosted-runners") {
    given.set(option, "yes");
    continue;
  }
  if (
    ![
      "--repo",
      "--bundle",
      "--signer-workflow",
      "--source-ref",
      "--source-digest",
      "--format",
    ].includes(option)
  ) {
    stop(`standin gh: no such option here: ${option}`, 2);
  }
  at += 1;
  if (at >= rest.length) stop(`standin gh: ${option} needs a value`, 2);
  given.set(option, rest[at]);
}

const sha256 = (path: string) =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

// With no login, the real tool needs the attestation as a file.
const bundle = given.get("--bundle");
if (bundle === undefined) {
  stop("To get started with GitHub CLI, please run:  gh auth login", 4);
}
const repo = given.get("--repo");
if (repo === undefined) stop("standin gh: --repo is required here", 1);
if (!existsSync(file)) stop(`Error: no such file: ${file}`, 1);
if (!existsSync(bundle)) stop(`Error: no such file: ${bundle}`, 1);

const attested = world.attested;
const refuse = (why: string) =>
  stop(`Loading attestations failed\n\nError: ${why}`, 1);
if (attested === undefined) refuse("no attestations found");
else {
  if (sha256(bundle) !== attested.bundleSha256) {
    refuse("bundle content could not be parsed");
  }
  if (sha256(file) !== attested.sha256) refuse("no attestations found");
  if (repo !== attested.repo) refuse("verifying with issuer: wrong repo");
  const limits: [string, string][] = [
    ["--signer-workflow", attested.workflow],
    ["--source-ref", attested.ref],
    ["--source-digest", attested.commit],
  ];
  for (const [option, real] of limits) {
    const wanted = given.get(option);
    if (wanted !== undefined && wanted !== real) {
      refuse(`the attestation does not meet ${option}`);
    }
  }
  if (
    given.has("--deny-self-hosted-runners") &&
    attested.runner !== "github-hosted"
  ) {
    refuse("the attestation was made on a self-hosted runner");
  }
  // Not on a terminal, the real tool prints nothing unless asked for data.
  if (given.get("--format") === "json") {
    const signer = `https://github.com/${attested.workflow}@${attested.ref}`;
    process.stdout.write(
      `${JSON.stringify([
        {
          verificationResult: {
            signature: {
              certificate: {
                buildSignerURI: signer,
                sourceRepositoryURI: `https://github.com/${attested.repo}`,
                sourceRepositoryDigest: attested.commit,
                sourceRepositoryRef: attested.ref,
                runnerEnvironment: attested.runner,
              },
            },
          },
        },
      ])}\n`,
    );
  } else if (given.has("--format")) {
    stop("standin gh: --format takes json here", 2);
  }
}
