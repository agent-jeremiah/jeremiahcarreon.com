// Checks the signed statement at /proof.txt. The statement ties together
// the site, the owner's GitHub account, and his signing key.
//
// Nothing here uses the network. signing-key.ts asks GitHub.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface ProofFacts {
  /** The site's address. */
  site: string;
  /** The address of the owner's GitHub account. */
  account: string;
  /** The fingerprint of the owner's signing key. */
  fingerprint: string;
}

export interface SignatureInput {
  statement: string;
  signature: string;
  /** One public key, as "type contents" with an optional comment. */
  publicKey: string;
  /** The name the key is listed under when it is checked. */
  signer: string;
  /** What the signature was made for. A commit signature has another. */
  purpose: string;
}

const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;

/**
 * One public key line as its type and its contents. The contents of a key
 * start with the key's own type, so a line where the two disagree is not
 * a key. Throws if the text is not one public key.
 */
function partsOf(publicKey: string): { type: string; contents: Buffer } {
  const refuse = new Error("That is not one public key.");
  const lines = publicKey.split("\n").filter((line) => line.trim() !== "");
  if (lines.length !== 1) throw refuse;
  const [type = "", encoded = ""] = (lines[0] ?? "").trim().split(/\s+/);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw refuse;
  const contents = Buffer.from(encoded, "base64");
  if (contents.length < 4) throw refuse;
  const length = contents.readUInt32BE(0);
  const named = contents.subarray(4, 4 + length).toString("latin1");
  if (type === "" || named !== type) throw refuse;
  return { type, contents };
}

/** The SHA-256 fingerprint of a public key, as ssh-keygen prints it. */
export function fingerprintOf(publicKey: string): string {
  const hash = createHash("sha256")
    .update(partsOf(publicKey).contents)
    .digest("base64");
  return `SHA256:${hash.replace(/=+$/, "")}`;
}

/** Lists what is wrong with the statement. An empty list means nothing. */
export function checkStatement(text: string, facts: ProofFacts): string[] {
  const problems: string[] = [];
  // A fact counts only as a whole word. A longer address that starts the
  // same way is another address.
  const words = text.split(/\s+/);

  if (!words.includes(facts.site)) {
    problems.push(`It does not name the site, ${facts.site}.`);
  }
  if (!words.includes(facts.account)) {
    problems.push(`It does not name the GitHub account, ${facts.account}.`);
  }

  const keys = words.filter((word) => FINGERPRINT.test(word));
  if (keys.length === 0) {
    problems.push("It names no key.");
  } else if (keys.length > 1) {
    problems.push("It names more than one key.");
  } else if (keys[0] !== facts.fingerprint) {
    problems.push("It names a key other than the signing key.");
  }

  // Letters, digits, and marks from a plain keyboard, plus the line break.
  if (/[^\x20-\x7E\n]/.test(text)) {
    problems.push("It holds a character outside plain ASCII.");
  }
  if (!text.endsWith("\n")) {
    problems.push("It does not end with a line break.");
  }
  return problems;
}

/**
 * Lists what is wrong with the signature. An empty list means nothing.
 * It runs `ssh-keygen -Y verify`, the command a visitor can run too.
 */
export function verifySignature(input: SignatureInput): string[] {
  let key: { type: string; contents: Buffer };
  try {
    key = partsOf(input.publicKey);
  } catch {
    return ["The key is not one public key."];
  }
  // Both go on a command line and into a file that ssh-keygen reads, so
  // neither may hold a space or a line break.
  if (!/^[A-Za-z0-9-]+$/.test(input.signer)) {
    return ["The signer's name may hold letters, digits, and dashes only."];
  }
  if (!/^[a-z0-9.-]+$/.test(input.purpose)) {
    return [
      "The purpose may hold small letters, digits, dots, and dashes only.",
    ];
  }

  const folder = mkdtempSync(join(tmpdir(), "proof-"));
  try {
    // ssh-keygen wants a file that says which key each signer may use.
    // The key is written back out from its parts, so no comment or stray
    // text from the key line gets into that file.
    const allowed = join(folder, "allowed");
    const signature = join(folder, "statement.sig");
    writeFileSync(
      allowed,
      `${input.signer} ${key.type} ${key.contents.toString("base64")}\n`,
    );
    writeFileSync(signature, input.signature);
    execFileSync(
      "ssh-keygen",
      [
        "-Y",
        "verify",
        "-f",
        allowed,
        "-I",
        input.signer,
        "-n",
        input.purpose,
        "-s",
        signature,
      ],
      { input: input.statement, stdio: ["pipe", "ignore", "ignore"] },
    );
    return [];
  } catch {
    return [
      "The signature does not match this statement, this key, and this purpose.",
    ];
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/**
 * Says whether a list of keys holds this one. An empty list means it does.
 * Comments make no difference. Throws if `publicKey` is not one public key.
 */
export function checkKeyIsListed(
  publicKey: string,
  listed: string[],
): string[] {
  const wanted = partsOf(publicKey);
  const found = listed.some((line) => {
    try {
      const key = partsOf(line);
      return key.type === wanted.type && key.contents.equals(wanted.contents);
    } catch {
      return false;
    }
  });
  return found
    ? []
    : ["GitHub does not list this key as a signing key for the account."];
}
