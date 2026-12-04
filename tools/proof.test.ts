import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  checkKeyIsListed,
  checkStatement,
  fingerprintOf,
  verifySignature,
} from "./proof.ts";

// /proof.txt is a short statement, signed by the owner, that ties together
// the site, his GitHub account, and his signing key. These tests say what
// makes that statement and its signature good.
//
// The keys here are made fresh for each run, or are throwaway keys whose
// private half was deleted. None is the owner's.

const site = "https://jeremiahcarreon.com";
const account = "https://github.com/jeremiahcarreon";
const signer = "jeremiahcarreon";
const purpose = "jeremiahcarreon.com";

// A throwaway key and the fingerprint ssh-keygen printed for it.
const knownKey =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKiCbj6PPQEMwzsOEwTNHpfW8fDFQnGgTNqHibvZ+IbV a throwaway key for tests";
const knownFingerprint = "SHA256:r1TUa1EVs+12Gm6K1IaSOZXx3RDcEBjvCmumbl+20oA";

let folder = "";
let key = { file: "", publicKey: "" };
let otherKey = { file: "", publicKey: "" };

function makeKey(name: string) {
  const file = join(folder, name);
  execFileSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", file]);
  return { file, publicKey: readFileSync(`${file}.pub`, "utf8").trim() };
}

/** Signs a text the way the owner will, and returns the signature. */
function sign(keyFile: string, text: string, forPurpose = purpose): string {
  return execFileSync(
    "ssh-keygen",
    ["-Y", "sign", "-f", keyFile, "-n", forPurpose],
    {
      input: text,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
}

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "proof-test-"));
  key = makeKey("key");
  otherKey = makeKey("other");
});

afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

function statement(fingerprint: string): string {
  return [
    "This statement ties three things together.",
    "",
    `The site: ${site}`,
    `My GitHub account: ${account}`,
    `My signing key: ${fingerprint}`,
    "",
    "I sign my commits in github.com/jeremiahcarreon/jeremiahcarreon.com with this key.",
    "",
  ].join("\n");
}

describe("a key's fingerprint", () => {
  test("is the one ssh-keygen prints for the same key", () => {
    const printed = execFileSync("ssh-keygen", ["-lf", `${key.file}.pub`], {
      encoding: "utf8",
    }).split(" ")[1];
    expect(printed).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
    expect(fingerprintOf(key.publicKey)).toBe(printed);
  });

  test("a known key gives its known fingerprint", () => {
    expect(fingerprintOf(knownKey)).toBe(knownFingerprint);
  });

  test("does not depend on the comment at the end of the key", () => {
    const [type, blob] = knownKey.split(" ");
    expect(fingerprintOf(`${type ?? ""} ${blob ?? ""}`)).toBe(knownFingerprint);
    expect(fingerprintOf(`${type ?? ""} ${blob ?? ""} another comment\n`)).toBe(
      knownFingerprint,
    );
  });

  test("two different keys give two different fingerprints", () => {
    expect(fingerprintOf(otherKey.publicKey)).not.toBe(
      fingerprintOf(key.publicKey),
    );
  });

  test.each([
    ["an empty line", ""],
    ["one word", "ssh-ed25519"],
    ["a key that is not base64", "ssh-ed25519 not*base64!"],
    ["two keys on two lines", `${knownKey}\n${knownKey}`],
    ["a private key's first line", "-----BEGIN OPENSSH PRIVATE KEY-----"],
  ])("%s is refused", (_label, line) => {
    expect(() => fingerprintOf(line)).toThrow(/not one public key/);
  });
});

describe("what the statement must say", () => {
  const facts = { site, account, fingerprint: knownFingerprint };
  const good = statement(knownFingerprint);

  test("a statement that names the site, the account, and the key is fine", () => {
    expect(checkStatement(good, facts)).toEqual([]);
  });

  test("leaving out the site is refused", () => {
    const text = good.replace(`The site: ${site}\n`, "");
    expect(checkStatement(text, facts)).toEqual([
      `It does not name the site, ${site}.`,
    ]);
  });

  test("a longer address that only starts like the site does not count", () => {
    const text = good.replace(site, `${site}.example.org`);
    expect(checkStatement(text, facts)).toEqual([
      `It does not name the site, ${site}.`,
    ]);
  });

  test("leaving out the GitHub account is refused", () => {
    const text = good.replace(`My GitHub account: ${account}\n`, "");
    expect(checkStatement(text, facts)).toEqual([
      `It does not name the GitHub account, ${account}.`,
    ]);
  });

  test.each([
    ["a repo under the account", `${account}/jeremiahcarreon.com`],
    ["a longer account name", `${account}-other`],
    ["the account name with no address", "jeremiahcarreon"],
  ])("%s does not count as naming the account", (_label, written) => {
    const text = good.replace(
      `My GitHub account: ${account}`,
      `My GitHub account: ${written}`,
    );
    expect(checkStatement(text, facts)).toEqual([
      `It does not name the GitHub account, ${account}.`,
    ]);
  });

  test("leaving out the key is refused", () => {
    const text = good.replace(`My signing key: ${knownFingerprint}\n`, "");
    expect(checkStatement(text, facts)).toEqual(["It names no key."]);
  });

  test("naming another key is refused", () => {
    const text = statement(fingerprintOf(otherKey.publicKey));
    expect(checkStatement(text, facts)).toEqual([
      "It names a key other than the signing key.",
    ]);
  });

  test("naming two keys is refused, even when one of them is right", () => {
    const text = `${good}An older key: ${fingerprintOf(otherKey.publicKey)}\n`;
    expect(checkStatement(text, facts)).toEqual([
      "It names more than one key.",
    ]);
  });

  test("a fingerprint cut short does not count as naming the key", () => {
    const text = statement(knownFingerprint.slice(0, 20));
    expect(checkStatement(text, facts)).toEqual(["It names no key."]);
  });

  test("a character outside plain ASCII is refused, so curl shows it the same everywhere", () => {
    const text = good.replace("ties", "ties—and binds—");
    expect(checkStatement(text, facts)).toEqual([
      "It holds a character outside plain ASCII.",
    ]);
  });

  test("a statement with no line break at the end is refused", () => {
    expect(checkStatement(good.trimEnd(), facts)).toEqual([
      "It does not end with a line break.",
    ]);
  });

  test("an empty statement is refused, for every reason at once", () => {
    expect(checkStatement("", facts)).toEqual([
      `It does not name the site, ${site}.`,
      `It does not name the GitHub account, ${account}.`,
      "It names no key.",
      "It does not end with a line break.",
    ]);
  });
});

describe("the signature", () => {
  const refused = [
    "The signature does not match this statement, this key, and this purpose.",
  ];
  const text = statement(knownFingerprint);

  const verify = (parts: {
    statement?: string;
    signature: string;
    publicKey?: string;
    signer?: string;
    purpose?: string;
  }) =>
    verifySignature({
      statement: parts.statement ?? text,
      signature: parts.signature,
      publicKey: parts.publicKey ?? key.publicKey,
      signer: parts.signer ?? signer,
      purpose: parts.purpose ?? purpose,
    });

  test("a statement signed with the key, for this purpose, is accepted", () => {
    expect(verify({ signature: sign(key.file, text) })).toEqual([]);
  });

  test("the comment on the key makes no difference", () => {
    const [type, blob] = key.publicKey.split(" ");
    const bare = `${type ?? ""} ${blob ?? ""}`;
    expect(
      verify({ signature: sign(key.file, text), publicKey: bare }),
    ).toEqual([]);
  });

  test("one changed letter in the statement is refused", () => {
    const signature = sign(key.file, text);
    const changed = text.replace("three things", "three thinks");
    expect(changed).not.toBe(text);
    expect(verify({ signature, statement: changed })).toEqual(refused);
  });

  test("one more line break at the end is refused, because every byte counts", () => {
    const signature = sign(key.file, text);
    expect(verify({ signature, statement: `${text}\n` })).toEqual(refused);
  });

  test("a signature made with another key is refused", () => {
    expect(verify({ signature: sign(otherKey.file, text) })).toEqual(refused);
  });

  test("a good signature checked against another key is refused", () => {
    const signature = sign(key.file, text);
    expect(verify({ signature, publicKey: otherKey.publicKey })).toEqual(
      refused,
    );
  });

  test("a signature made for another purpose is refused, so a commit signature can't stand in", () => {
    const asCommit = sign(key.file, text, "git");
    expect(verify({ signature: asCommit })).toEqual(refused);
  });

  test("a good signature checked for another purpose is refused", () => {
    const signature = sign(key.file, text);
    expect(verify({ signature, purpose: "git" })).toEqual(refused);
  });

  test("a signature of a different statement is refused", () => {
    const signature = sign(key.file, "Something else entirely.\n");
    expect(verify({ signature })).toEqual(refused);
  });

  test.each([
    ["an empty signature", () => ""],
    ["text that is not a signature", () => "not a signature\n"],
    ["a signature cut in half", () => sign(key.file, text).slice(0, 120)],
  ])("%s is refused", (_label, make) => {
    expect(verify({ signature: make() })).toEqual(refused);
  });

  test.each([
    ["a space", "jeremiah carreon"],
    ["a line break", "jeremiahcarreon\nsomeone"],
    ["nothing", ""],
  ])(
    "a signer's name with %s is refused before anything is checked",
    (_label, name) => {
      expect(verify({ signature: sign(key.file, text), signer: name })).toEqual(
        ["The signer's name may hold letters, digits, and dashes only."],
      );
    },
  );

  test.each([
    ["a space", "jeremiahcarreon com"],
    ["a line break", "jeremiahcarreon.com\ngit"],
    ["nothing", ""],
  ])(
    "a purpose with %s is refused before anything is checked",
    (_label, given) => {
      expect(
        verify({ signature: sign(key.file, text), purpose: given }),
      ).toEqual([
        "The purpose may hold small letters, digits, dots, and dashes only.",
      ]);
    },
  );

  test("a key line that is not one public key is refused before anything is checked", () => {
    const twoKeys = `${key.publicKey}\n${otherKey.publicKey}`;
    expect(
      verify({ signature: sign(key.file, text), publicKey: twoKeys }),
    ).toEqual(["The key is not one public key."]);
  });
});

describe("the key GitHub lists for the account", () => {
  const notListed = [
    "GitHub does not list this key as a signing key for the account.",
  ];
  const [type, blob] = knownKey.split(" ");
  const bare = `${type ?? ""} ${blob ?? ""}`;

  test("the same key is found", () => {
    expect(checkKeyIsListed(knownKey, [bare])).toEqual([]);
  });

  test("the same key is found among others, whatever its comment says", () => {
    const listed = [otherKey.publicKey, `${bare} added on another day`];
    expect(checkKeyIsListed(knownKey, listed)).toEqual([]);
  });

  test("a key that is not on the list is refused", () => {
    expect(checkKeyIsListed(knownKey, [otherKey.publicKey])).toEqual(notListed);
    expect(
      checkKeyIsListed(knownKey, [key.publicKey, otherKey.publicKey]),
    ).toEqual(notListed);
  });

  test("an empty list is refused", () => {
    expect(checkKeyIsListed(knownKey, [])).toEqual(notListed);
  });

  test("the same kind of key with other contents is refused", () => {
    const lookalike = `${type ?? ""} ${(blob ?? "").slice(0, -4)}AAAA`;
    expect(lookalike).not.toBe(bare);
    expect(checkKeyIsListed(knownKey, [lookalike])).toEqual(notListed);
  });
});

describe("the proof files in this repo", () => {
  const root = join(import.meta.dirname, "..");
  const statementFile = join(root, "site", "public", "proof.txt");
  const signatureFile = join(root, "site", "public", "proof.txt.sig");
  const keyFile = join(root, "data", "signing-key.pub");
  const read = (file: string) => readFileSync(file, "utf8");

  test("the statement, its signature, and the owner's public key are all here", () => {
    expect(existsSync(statementFile), "site/public/proof.txt").toBe(true);
    expect(existsSync(signatureFile), "site/public/proof.txt.sig").toBe(true);
    expect(existsSync(keyFile), "data/signing-key.pub").toBe(true);
  });

  test("the statement names the site, the account, and the key in the key file", () => {
    const facts = { site, account, fingerprint: fingerprintOf(read(keyFile)) };
    expect(checkStatement(read(statementFile), facts)).toEqual([]);
  });

  test("the signature matches the statement and the key, for this purpose", () => {
    expect(
      verifySignature({
        statement: read(statementFile),
        signature: read(signatureFile),
        publicKey: read(keyFile),
        signer,
        purpose,
      }),
    ).toEqual([]);
  });

  test("the signature file was not written to after signing: it still ends as ssh-keygen ends it", () => {
    expect(read(signatureFile)).toMatch(
      /^-----BEGIN SSH SIGNATURE-----\n[A-Za-z0-9+/=\n]+-----END SSH SIGNATURE-----\n$/,
    );
  });
});

// A control. It shows that the test helper above signs for real, so the
// "accepted" test is not trivially true.
describe("the test's own signing helper", () => {
  test("makes a signature that ssh-keygen itself accepts, and refuses when changed", () => {
    const text = "A line to sign.\n";
    const signatureFile = join(folder, "control.sig");
    const allowed = join(folder, "control.allowed");
    writeFileSync(signatureFile, sign(key.file, text));
    const [type, blob] = key.publicKey.split(" ");
    writeFileSync(allowed, `${signer} ${type ?? ""} ${blob ?? ""}\n`);
    const check = (input: string) => {
      try {
        execFileSync(
          "ssh-keygen",
          [
            "-Y",
            "verify",
            "-f",
            allowed,
            "-I",
            signer,
            "-n",
            purpose,
            "-s",
            signatureFile,
          ],
          { input, stdio: ["pipe", "ignore", "ignore"] },
        );
        return true;
      } catch {
        return false;
      }
    };
    expect(check(text)).toBe(true);
    expect(check("Another line.\n")).toBe(false);
  });
});
