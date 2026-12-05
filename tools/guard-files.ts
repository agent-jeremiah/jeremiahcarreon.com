// Says whether a change touches a file that guards the process, so that
// change gets the line by line read. CI runs it on every pull request and
// on every push to main, through check-guard-files.ts.
//
// CI runs main's copy of this file, in a folder with no installed
// packages, on the Node.js the runner comes with. So it uses nothing but
// Node itself, and no TypeScript that Node can't run as it is.
//
// Decision record 19 says why each kind of file is on the list.

import { execFileSync } from "node:child_process";

/** A file that guards the process, and why it does. */
export interface GuardFile {
  path: string;
  why: string;
}

/** What a range of commits changes. */
export interface Changes {
  /** The files that differ once the whole range is merged. */
  atTheEnd: string[];
  /** The files that any commit in the range changed, undone later or not. */
  alongTheWay: string[];
}

export interface Notice {
  /** 0: the notice was made. 2: it could not be. */
  exitCode: number;
  /** What to print. */
  lines: string[];
}

interface Rule {
  why: string;
  /** Says whether the rule covers a path. The path is given in small letters. */
  covers: (path: string) => boolean;
}

/** A file's own name: the last part of its path. */
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** In this folder at the top of the repo, however deep below it. */
const inFolder = (folder: string) => (path: string) =>
  path.startsWith(`${folder}/`);

/** In a folder with this name, wherever that folder sits. */
const inFolderAnywhere = (folder: string) => (path: string) =>
  path.startsWith(`${folder}/`) || path.includes(`/${folder}/`);

/** Has one of these names, in any folder. */
const named =
  (...names: string[]) =>
  (path: string) =>
    names.includes(nameOf(path));

/** Has a name that starts with one of these, in any folder. */
const nameStartsWith =
  (...starts: string[]) =>
  (path: string) =>
    starts.some((start) => nameOf(path).startsWith(start));

// The guard folders that count only at the top of the repo. A folder
// named .claude counts wherever it sits.
const TOP_FOLDERS = [
  ".github",
  ".github/workflows",
  ".github/rulesets",
  "infra/agent-vm",
  "tools",
];

// The list. The first rule that covers a file gives its reason, so the
// order matters. guard-files.test.ts pins both.
const RULES: Rule[] = [
  {
    // Git lists a link, a plain file, or a submodule as one entry, under
    // its own name. One with a guard folder's name can stand in for the
    // whole folder, and no path in the change would start with that name.
    why: "a link or a file in the place of a guard folder",
    covers: (path) => TOP_FOLDERS.includes(path) || nameOf(path) === ".claude",
  },
  {
    // GitHub hides a file's diff by default when a line here marks the
    // file as generated, and the owner reads tests on GitHub. This rule
    // comes before the folders, so the reader is told whatever folder the
    // file sits in.
    why: "a file that can hide a diff on GitHub",
    covers: named(".gitattributes"),
  },
  { why: "a workflow", covers: inFolder(".github/workflows") },
  { why: "the rules on main", covers: inFolder(".github/rulesets") },
  { why: "the rules for AI agents", covers: (path) => path === "claude.md" },
  {
    // These run on the owner's workstation, with the owner's rights.
    why: "a file that builds the agent's machine",
    covers: inFolder("infra/agent-vm"),
  },
  {
    // A change to the list is judged by the list as it stood before the
    // change. That only works if the list guards itself.
    why: "this notice's own code",
    covers: (path) =>
      path === "tools/guard-files.ts" || path === "tools/check-guard-files.ts",
  },
  {
    // Any AI session opened in the repo reads these and takes orders from
    // them, and some can make it run commands.
    why: "a file that sets up an AI session",
    covers: (path) =>
      named("claude.md", "claude.local.md", "agents.md", ".mcp.json")(path) ||
      inFolderAnywhere(".claude")(path),
  },
  {
    // GitHub reads more from this folder than workflows: who is asked to
    // review, what opens pull requests by itself, and actions that a
    // workflow can run.
    why: "a file in the folder GitHub reads its settings from",
    covers: inFolder(".github"),
  },
  {
    // The checks CI runs on the process itself, and their tests.
    why: "a tool that CI runs",
    covers: inFolder("tools"),
  },
  {
    why: "the copy of the owner's public signing key",
    covers: (path) => path === "data/signing-key.pub",
  },
  {
    // A package file names the command behind each CI step. The workspace
    // file names the packages whose tests run, and holds pnpm's settings.
    // CI installs what the lockfile lists. A pnpmfile holds hooks that can
    // change pnpm's settings. pnpm reads the workspace file nearest to the
    // folder a command starts in, so these count in any folder.
    why: "a file that decides what CI installs and runs",
    covers: named(
      "package.json",
      "package.json5",
      "package.yaml",
      "pnpm-workspace.yaml",
      "pnpm-lock.yaml",
      ".pnpmfile.cjs",
      ".pnpmfile.mjs",
    ),
  },
  {
    // The settings say which test files run. Vitest looks for
    // vitest.config.* and then vite.config.*. Playwright looks for
    // playwright.config.*.
    why: "the settings of a test runner",
    covers: nameStartsWith(
      "vitest.config.",
      "vite.config.",
      "playwright.config.",
    ),
  },
  {
    // The owner's rule is that a budget is never loosened without asking
    // him. The lighthouserc files hold the Lighthouse scores the home page
    // must reach, and the script holds the page to them. The page weight
    // test holds its own two budgets.
    why: "a file that sets or checks a budget",
    covers: (path) =>
      path === "site/lighthouse.ts" ||
      path === "site/tests/budgets.spec.ts" ||
      nameStartsWith("lighthouserc.", ".lighthouserc.")(path),
  },
];

/** The guard files among these paths, in the order given. Each is listed once. */
export function guardFilesIn(paths: readonly string[]): GuardFile[] {
  const found = new Map<string, GuardFile>();
  for (const path of paths) {
    if (found.has(path)) continue;
    // Letter case does not get a file past the list.
    const small = path.toLowerCase();
    const rule = RULES.find((item) => item.covers(small));
    if (rule) found.set(path, { path, why: rule.why });
  }
  return [...found.values()];
}

// A pull request picks its own file names, and git allows nearly any
// character in one. GitHub reads this step's output line by line. It obeys
// a line that starts with "::", after any spaces, and it obeys the older
// form "##[" anywhere in a line. One such command, stop-commands, switches
// off every command after it. So a name is printed as it is only when it
// is made of these characters. Any other name is shown with % codes, and
// is kept out of every command.
const PLAIN = /^[A-Za-z0-9._/-]+$/;

/** A name with every unusual character as a % code, so it is safe on one line. */
function shown(path: string): string {
  let out = "";
  for (const byte of Buffer.from(path, "utf8")) {
    const char = String.fromCharCode(byte);
    out += /[A-Za-z0-9._/-]/.test(char)
      ? char
      : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

const listLine = (file: GuardFile) =>
  PLAIN.test(file.path)
    ? `- ${file.path} (${file.why})`
    : `- ${shown(file.path)} (its name holds unusual characters, shown here as % codes)`;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const READ = "a line by line read before this change is approved.";
const IN_THE_LOG = "The list is in the log of this step.";

/**
 * The notice for a set of changes. A line that starts with "::warning" is
 * a command to GitHub, and becomes a yellow note on the pull request. Every
 * command comes before any line that holds a file's name.
 *
 * Touching a guard file never fails the build. It marks, and the owner
 * decides.
 */
export function noticeFor(changes: Changes): Notice {
  const atTheEnd = guardFilesIn(changes.atTheEnd);
  const stillChanged = new Set(atTheEnd.map((file) => file.path));
  const undone = guardFilesIn(changes.alongTheWay).filter(
    (file) => !stillChanged.has(file.path),
  );
  if (atTheEnd.length === 0 && undone.length === 0) {
    return { exitCode: 0, lines: ["This change touches no guard file."] };
  }

  const commands: string[] = [];
  const words: string[] = [];

  if (atTheEnd.length > 0) {
    const sentence =
      atTheEnd.length === 1
        ? `This change touches 1 guard file. It needs ${READ}`
        : `This change touches ${String(atTheEnd.length)} guard files. Each needs ${READ}`;
    // The count comes first. GitHub may not show a note for every file
    // when there are many.
    commands.push(`::warning title=Guard files::${sentence} ${IN_THE_LOG}`);
    for (const file of atTheEnd) {
      if (!PLAIN.test(file.path)) continue;
      commands.push(
        `::warning file=${file.path},title=Guard file::${capital(file.why)}. It needs ${READ}`,
      );
    }
    words.push(sentence, ...atTheEnd.map(listLine));
  } else {
    words.push("This change leaves no guard file changed at the end.");
  }

  if (undone.length > 0) {
    const more = atTheEnd.length > 0 ? " more" : "";
    const sentence =
      undone.length === 1
        ? `A commit in this change touched 1${more} guard file, and a later commit undid that. The file ends up as it was, but the commits stay in the history.`
        : `Commits in this change touched ${String(undone.length)}${more} guard files, and later commits undid that. The files end up as they were, but the commits stay in the history.`;
    commands.push(`::warning title=Guard files::${sentence} ${IN_THE_LOG}`);
    words.push(sentence, ...undone.map(listLine));
  }

  return { exitCode: 0, lines: [...commands, ...words] };
}

// Two full commit IDs and nothing else. Anything else is refused before
// git is asked, so nothing here can reach git as an option.
const RANGE = /^[0-9a-f]{40}\.\.[0-9a-f]{40}$/;

function git(repo: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

/** The names in git's output, where each name ends with a zero byte. */
const names = (output: string) =>
  [...new Set(output.split("\0").filter((name) => name !== ""))].sort();

// How both git commands list files.
//
// --no-renames: a moved file is listed at its old place and at its new
// one, so a guard file that is moved away is still found.
//
// --ignore-submodules=none: a .gitmodules file in the change can tell git
// to leave a submodule out of its lists. This overrides that.
//
// -z: each name ends with a zero byte and is printed as it is. A name can
// hold a line break.
const LIST = ["--name-only", "--no-renames", "--ignore-submodules=none", "-z"];

/**
 * The files a range of commits changes. The range is main's tip and the
 * change's tip, the way CI hands it over.
 */
export function changesIn(repo: string, range: string): Changes {
  const [from = "", to = ""] = range.split("..");
  return {
    // Three dots: from the point where the change left main, to its tip.
    // So edits that main made on its own are not blamed on the change.
    atTheEnd: names(git(repo, ["diff", ...LIST, `${from}...${to}`])),
    // Each commit that the change adds, one by one. -c lists what a merge
    // commit edited by itself, beyond what its parents brought in.
    alongTheWay: names(
      git(repo, ["log", ...LIST, "--format=", "-c", `${from}..${to}`]),
    ),
  };
}

/** The notice for a range of commits, or the reason it could not be made. */
export function guardNotice(repo: string, range: string): Notice {
  if (!RANGE.test(range)) {
    return {
      exitCode: 2,
      lines: ["Give a range of two full commit IDs, like <from>..<to>."],
    };
  }
  let changes: Changes;
  try {
    changes = changesIn(repo, range);
  } catch {
    // A quiet pass here would look the same as "no guard file".
    return {
      exitCode: 2,
      lines: [
        "Could not read the commits in that range, so this step can't say whether a guard file is touched.",
      ],
    };
  }
  return noticeFor(changes);
}
