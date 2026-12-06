// The changes change_scene takes: JSON Patch (RFC 6902), four of its
// operations. add, remove, replace, and move are all a model needs to
// change a script, and copy and test are not. From direction/17: after the
// first sketch, the model sends only what changes.
//
// The changes are applied to a copy, all or none. The first one that
// can't be made stops the rest, and its problem says which change and
// what was wrong. Nothing a caller sent is said back.

export const OPS = ["add", "remove", "replace", "move"] as const;
/** The most changes one call may carry. */
export const MAX_CHANGES = 24;

export type Applied =
  | { ok: true; script: Record<string, unknown> }
  | { ok: false; problem: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Names that would reach an object's prototype, not the script.
const UNSAFE = new Set(["__proto__", "prototype", "constructor"]);

/** A JSON Pointer's tokens, or null if it isn't one into the script. */
function tokensOf(pointer: unknown): string[] | null {
  if (typeof pointer !== "string" || !pointer.startsWith("/")) return null;
  if (pointer.length > 200) return null;
  const tokens = pointer
    .slice(1)
    .split("/")
    .map((token) => token.replace(/~1/g, "/").replace(/~0/g, "~"));
  return tokens.some((token) => UNSAFE.has(token)) ? null : tokens;
}

/** A list's index from a token, or null if the token is not one. */
function indexOf(token: string, length: number, end: boolean): number | null {
  if (end && token === "-") return length;
  if (!/^(0|[1-9][0-9]*)$/.test(token)) return null;
  const index = Number(token);
  return index <= (end ? length : length - 1) ? index : null;
}

/** The value a pointer's parent holds, and its last token. */
function parentOf(
  root: unknown,
  tokens: string[],
): { parent: unknown; last: string } | null {
  const last = tokens.at(-1);
  if (last === undefined) return null;
  let at: unknown = root;
  for (const token of tokens.slice(0, -1)) {
    if (Array.isArray(at)) {
      const index = indexOf(token, at.length, false);
      if (index === null) return null;
      at = at[index];
    } else if (isRecord(at) && Object.hasOwn(at, token)) {
      at = at[token];
    } else {
      return null;
    }
  }
  return Array.isArray(at) || isRecord(at) ? { parent: at, last } : null;
}

/** Takes out the value a pointer names, or says it isn't there. */
function take(root: unknown, tokens: string[]): { value: unknown } | null {
  const found = parentOf(root, tokens);
  if (found === null) return null;
  const { parent, last } = found;
  if (Array.isArray(parent)) {
    const index = indexOf(last, parent.length, false);
    if (index === null) return null;
    return { value: parent.splice(index, 1)[0] };
  }
  if (isRecord(parent) && Object.hasOwn(parent, last)) {
    const value = parent[last];
    Reflect.deleteProperty(parent, last);
    return { value };
  }
  return null;
}

/** Puts a value where a pointer names, adding or replacing. */
function put(
  root: unknown,
  tokens: string[],
  value: unknown,
  replace: boolean,
): boolean {
  const found = parentOf(root, tokens);
  if (found === null) return false;
  const { parent, last } = found;
  if (Array.isArray(parent)) {
    const index = indexOf(last, parent.length, !replace);
    if (index === null) return false;
    parent.splice(index, replace ? 1 : 0, value);
    return true;
  }
  if (!isRecord(parent)) return false;
  if (replace && !Object.hasOwn(parent, last)) return false;
  parent[last] = value;
  return true;
}

/** The changes, applied to a copy of the script, all or none. */
export function applyChanges(
  script: Record<string, unknown>,
  changes: readonly unknown[],
): Applied {
  const copy = JSON.parse(JSON.stringify(script)) as Record<string, unknown>;
  for (const [index, change] of changes.entries()) {
    const where = `/changes/${String(index)}`;
    if (!isRecord(change) || !(OPS as readonly unknown[]).includes(change.op)) {
      return {
        ok: false,
        problem: `${where}: op must be add, remove, replace, or move`,
      };
    }
    const path = tokensOf(change.path);
    const notThere = {
      ok: false,
      problem: `${where}: its path is not in the script`,
    } as const;
    if (path === null) return notThere;
    if (
      (change.op === "add" || change.op === "replace") &&
      change.value === undefined
    ) {
      return { ok: false, problem: `${where}: needs a value` };
    }
    // A value goes in as plain JSON, never as a shared reference.
    const value: unknown =
      change.value === undefined
        ? undefined
        : JSON.parse(JSON.stringify(change.value));
    switch (change.op) {
      case "add":
        if (!put(copy, path, value, false)) return notThere;
        break;
      case "replace":
        if (!put(copy, path, value, true)) return notThere;
        break;
      case "remove":
        if (take(copy, path) === null) return notThere;
        break;
      case "move": {
        const from = tokensOf(change.from);
        const fromIsHere =
          from !== null &&
          path.length > from.length &&
          from.every((token, at) => path[at] === token);
        if (from === null || fromIsHere) {
          return {
            ok: false,
            problem: `${where}: its from is not in the script`,
          };
        }
        const taken = take(copy, from);
        if (taken === null) {
          return {
            ok: false,
            problem: `${where}: its from is not in the script`,
          };
        }
        if (!put(copy, path, taken.value, false)) return notThere;
        break;
      }
    }
  }
  return { ok: true, script: copy };
}
