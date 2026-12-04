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

/** The SHA-256 fingerprint of a public key, as ssh-keygen prints it. Not written yet. */
export function fingerprintOf(publicKey: string): string {
  return `Not written yet (${String(publicKey.length)}).`;
}

/** Lists what is wrong with the statement. Not written yet. */
export function checkStatement(text: string, facts: ProofFacts): string[] {
  return [`Not written yet (${String(text.length)}, ${facts.site}).`];
}

/** Lists what is wrong with the signature. Not written yet. */
export function verifySignature(input: SignatureInput): string[] {
  return [`Not written yet (${input.signer}).`];
}

/** Says whether GitHub lists the key for the account. Not written yet. */
export function checkKeyIsListed(
  publicKey: string,
  listed: string[],
): string[] {
  return [`Not written yet (${String(publicKey.length + listed.length)}).`];
}
