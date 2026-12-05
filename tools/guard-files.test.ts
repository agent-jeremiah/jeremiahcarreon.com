import { describe, expect, test } from "vitest";
import { guardFilesIn, noticeFor } from "./guard-files.ts";

// Some files can weaken the process if they change. CLAUDE.md calls them
// the files that guard the process, and a second AI session reads every
// change to one line by line before the owner approves.
//
// CI marks each change that touches one, so the read does not depend on
// the agent saying so. These tests say which files count, and what the
// mark says. guard-files-git.test.ts says how the changed files are found
// and how CI runs the notice.

const why = {
  workflow: "a workflow",
  rules: "the rules on main",
  agents: "the rules for AI agents",
  machine: "a file that builds the agent's machine",
  notice: "this notice's own code",
  session: "a file that sets up an AI session",
  tool: "a tool that CI runs",
  key: "the copy of the owner's public signing key",
  github: "a file in the folder GitHub reads its settings from",
  installs: "a file that decides what CI installs and runs",
  runner: "the settings of a test runner",
  standIn: "a link or a file in the place of a guard folder",
  budget: "a file that sets or checks a budget",
  hidesDiff: "a file that can hide a diff on GitHub",
};

/** What the list says about some paths, one "path: why" line for each guard file. */
const guards = (...paths: string[]) =>
  guardFilesIn(paths).map((file) => `${file.path}: ${file.why}`);

describe("the guard files, as CLAUDE.md lists them", () => {
  test.each([
    ".github/workflows/ci.yml",
    ".github/workflows/review-gate.yml",
    ".github/workflows/rules.yml",
    ".github/workflows/a-new-one.yaml",
    ".github/workflows/deeper/still-a-workflow.yml",
    ".github/workflows/README.md",
    ".github/workflows/.hidden",
  ])("the workflows: %s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.workflow}`]);
  });

  test.each([".github/rulesets/main.json", ".github/rulesets/another.json"])(
    "the repo rules: %s",
    (path) => {
      expect(guards(path)).toEqual([`${path}: ${why.rules}`]);
    },
  );

  test("CLAUDE.md itself, at the top of the repo", () => {
    expect(guards("CLAUDE.md")).toEqual([`CLAUDE.md: ${why.agents}`]);
  });

  test.each([
    "infra/agent-vm/build.sh",
    "infra/agent-vm/copy-in.sh",
    "infra/agent-vm/config.sh",
    "infra/agent-vm/domain.xml",
    "infra/agent-vm/guest/provision.sh",
    "infra/agent-vm/nwfilter/agent-vm.xml",
    "infra/agent-vm/cloud-init/user-data",
    "infra/agent-vm/README.md",
    "infra/agent-vm/a-new-script.sh",
  ])(
    "everything in infra/agent-vm/, scripts and settings alike: %s",
    (path) => {
      expect(guards(path)).toEqual([`${path}: ${why.machine}`]);
    },
  );
});

// CLAUDE.md does not list these two. They have to count all the same. A
// change to the list is judged by the list as it stood before the change,
// and that only works if the list guards itself.
describe("the notice's own code", () => {
  test.each(["tools/guard-files.ts", "tools/check-guard-files.ts"])(
    "%s is a guard file",
    (path) => {
      expect(guards(path)).toEqual([`${path}: ${why.notice}`]);
    },
  );
});

// PROPOSED. CLAUDE.md does not list these. Any AI session opened in this
// repo reads them and takes orders from them, and some can make it run
// commands. That includes the session on the owner's workstation. Strike
// this block if they should not count.
describe("proposed: files that set up an AI session", () => {
  test.each([
    "site/CLAUDE.md",
    "tools/CLAUDE.md",
    "docs/adr/CLAUDE.md",
    "CLAUDE.local.md",
    "site/CLAUDE.local.md",
    ".claude/settings.json",
    ".claude/settings.local.json",
    ".claude/commands/deploy.md",
    ".claude/agents/reviewer.md",
    ".claude/skills/release/SKILL.md",
    ".claude/hooks/after-edit.sh",
    "site/.claude/settings.json",
    ".mcp.json",
    "site/.mcp.json",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.session}`]);
  });
});

// PROPOSED. CLAUDE.md does not list these either. They are the checks CI
// runs on the process itself, their tests, and the copy of the owner's
// public key that one of them reads. Strike this block if they should not
// count.
describe("proposed: the tools CI runs, and the copy of the public key", () => {
  test.each([
    "tools/review-gate.ts",
    "tools/check-review-gate.ts",
    "tools/rules.ts",
    "tools/check-rules.ts",
    "tools/commit-addresses.ts",
    "tools/check-commit-addresses.ts",
    "tools/workflow-guard.ts",
    "tools/proof.ts",
    "tools/signing-key.ts",
    "tools/request.ts",
    "tools/check-signing-key.ts",
    "tools/package.ts",
    "tools/resume-data.ts",
    "tools/signing-key.test.ts",
    "tools/guard-files.test.ts",
    "tools/subset-fonts.sh",
    "tools/package.json",
    "tools/types/jsonresume-schema.d.ts",
    "tools/a-new-tool.ts",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.tool}`]);
  });

  test("data/signing-key.pub", () => {
    expect(guards("data/signing-key.pub")).toEqual([
      `data/signing-key.pub: ${why.key}`,
    ]);
  });

  test("the notice's own two files keep their own reason", () => {
    expect(
      guards("tools/guard-files.ts", "tools/check-guard-files.ts"),
    ).toEqual([
      `tools/guard-files.ts: ${why.notice}`,
      `tools/check-guard-files.ts: ${why.notice}`,
    ]);
  });
});

// Other coding agents take their orders from AGENTS.md. Claude Code's
// docs say it reads one too, in place of CLAUDE.md, when it finds no
// CLAUDE.md in the folder it starts in or in a folder above.
describe("AGENTS.md, in any folder", () => {
  test.each([
    "AGENTS.md",
    "site/AGENTS.md",
    "tools/AGENTS.md",
    "docs/adr/AGENTS.md",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.session}`]);
  });

  test("letter case does not get it past the list", () => {
    expect(guards("agents.md", "Agents.MD", "site/Agents.md")).toEqual([
      `agents.md: ${why.session}`,
      `Agents.MD: ${why.session}`,
      `site/Agents.md: ${why.session}`,
    ]);
  });

  test.each([
    "AGENTS.md.bak",
    "docs/agents.md.txt",
    "MY-AGENTS.md",
    "AGENT.md",
    "docs/agents/guide.md",
    // Claude Code's docs name these three as not read.
    "AGENTS.local.md",
    "AGENTS.override.md",
    ".agents/rules.md",
  ])("a name that only looks like it: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// GitHub reads more from .github/ than workflows. A file there can say
// who is asked to review, or have GitHub open pull requests by itself,
// and a workflow can run an action that is kept there. So every file in
// that folder counts. The workflows and the repo rules keep their own
// reasons, as the tests above say.
describe("everything else in .github/, at the top of the repo", () => {
  test.each([
    ".github/CODEOWNERS",
    ".github/dependabot.yml",
    ".github/actions/setup/action.yml",
    ".github/copilot-instructions.md",
    ".github/ISSUE_TEMPLATE/bug.md",
    ".github/FUNDING.yml",
    // These four were in the list of names that only look like a guard
    // file. They sit in .github/, so now they count.
    ".github/workflows.md",
    ".github/workflow/ci.yml",
    ".github/workflowsx/ci.yml",
    ".github/rulesets.json",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.github}`]);
  });

  test("letter case does not get a file past the list", () => {
    expect(guards(".GitHub/CODEOWNERS", ".GITHUB/Dependabot.YML")).toEqual([
      `.GitHub/CODEOWNERS: ${why.github}`,
      `.GITHUB/Dependabot.YML: ${why.github}`,
    ]);
  });

  test.each([
    "site/.github/CODEOWNERS",
    "docs/.github/dependabot.yml",
    ".githubx/CODEOWNERS",
    ".github.md",
    "github/CODEOWNERS",
  ])("a folder that only looks like it: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// These files decide what "run the tests" means. A package.json names the
// command behind each CI step. pnpm-workspace.yaml names the packages
// whose tests run, and it holds pnpm's settings. CI installs exactly what
// pnpm-lock.yaml lists. A change to one of them can drop tests while CI
// stays green.
describe("the files that decide what CI installs and runs, in any folder", () => {
  test.each([
    "package.json",
    "site/package.json",
    "docs/package.json",
    "pnpm-workspace.yaml",
    "pnpm-lock.yaml",
    // pnpm reads the workspace file nearest to the folder a command
    // starts in, and CI starts one pnpm command in site/.
    "site/pnpm-workspace.yaml",
    "site/pnpm-lock.yaml",
    // pnpm's docs say it reads a package from these two names as well.
    "site/package.json5",
    "site/package.yaml",
    // pnpm's docs say it reads hooks from these two names. One kind of
    // hook can change pnpm's settings.
    ".pnpmfile.cjs",
    ".pnpmfile.mjs",
    "site/.pnpmfile.mjs",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.installs}`]);
  });

  test("letter case does not get a file past the list", () => {
    expect(
      guards(
        "PACKAGE.JSON",
        "site/Package.Json",
        "Pnpm-Workspace.Yaml",
        "PNPM-LOCK.YAML",
        ".Pnpmfile.CJS",
      ),
    ).toEqual([
      `PACKAGE.JSON: ${why.installs}`,
      `site/Package.Json: ${why.installs}`,
      `Pnpm-Workspace.Yaml: ${why.installs}`,
      `PNPM-LOCK.YAML: ${why.installs}`,
      `.Pnpmfile.CJS: ${why.installs}`,
    ]);
  });

  test.each([
    "package.json.bak",
    "package-lock.json",
    "site/my-package.json",
    "docs/package.json.md",
    "pnpm-workspace.yml",
    "pnpm-lock.yaml.orig",
    "docs/pnpm-lock.md",
    ".pnpmfile.js",
    "pnpmfile.cjs",
  ])("a name that only looks like one of them: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// Each test runner reads its settings from a file with a fixed name. The
// settings say which test files it runs. Vitest's docs say it looks for
// vitest.config.* first and vite.config.* second. Playwright's docs name
// playwright.config.* with the same endings.
describe("the settings of the test runners, in any folder", () => {
  test.each([
    "site/vitest.config.ts",
    "site/playwright.config.ts",
    "vitest.config.ts",
    "site/vitest.config.mts",
    "site/vitest.config.js",
    "site/vite.config.ts",
    "vite.config.mjs",
    "playwright.config.js",
    "site/playwright.config.mts",
    "docs/playwright.config.cjs",
    // Whatever comes after the fixed start of the name, it counts.
    "site/vitest.config.e2e.ts",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.runner}`]);
  });

  test("letter case does not get a file past the list", () => {
    expect(
      guards(
        "site/Vitest.Config.TS",
        "site/PLAYWRIGHT.CONFIG.TS",
        "Vite.Config.Mjs",
      ),
    ).toEqual([
      `site/Vitest.Config.TS: ${why.runner}`,
      `site/PLAYWRIGHT.CONFIG.TS: ${why.runner}`,
      `Vite.Config.Mjs: ${why.runner}`,
    ]);
  });

  test.each([
    "vitest.config",
    "site/vitest.configs.ts",
    "site/my-vitest.config.ts",
    "docs/vitest-config.md",
    "site/src/vitest.setup.ts",
    "playwright.config",
    "site/playwright/config.ts",
    "site/playwright-config.ts",
  ])("a name that only looks like one of them: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// Git lists a link as one entry, under the link's own name. So a link
// named .claude that points at an ordinary folder brings in a whole
// settings folder, and no path in the change starts with ".claude/". A
// plain file or a submodule at that name is one entry too. So an entry
// that has a guard folder's own name counts, whatever kind it is.
describe("a link or a file in the place of a guard folder", () => {
  test.each([
    ".claude",
    "site/.claude",
    "docs/adr/.claude",
    ".github",
    ".github/workflows",
    ".github/rulesets",
    "infra/agent-vm",
    "tools",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.standIn}`]);
  });

  test("letter case does not get one past the list", () => {
    expect(
      guards(
        ".Claude",
        "site/.CLAUDE",
        ".GitHub/Workflows",
        "Infra/Agent-VM",
        "TOOLS",
      ),
    ).toEqual([
      `.Claude: ${why.standIn}`,
      `site/.CLAUDE: ${why.standIn}`,
      `.GitHub/Workflows: ${why.standIn}`,
      `Infra/Agent-VM: ${why.standIn}`,
      `TOOLS: ${why.standIn}`,
    ]);
  });

  test.each([
    ".claudex",
    "claude",
    "docs/claude",
    "docs/notes.claude",
    ".githubx",
    "site/.github",
    "infra",
    "infra/agent-vmx",
    "docs/infra/agent-vm",
    "tool",
    "site/tools",
  ])("a name that only looks like one: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// One file gets one reason: the first rule that fits gives it. These pin
// the order for a file that fits two rules.
describe("a file that fits two rules", () => {
  test.each([
    // A guard folder's own name comes first, wherever it sits.
    ["tools/.claude", why.standIn],
    // A file that sets up an AI session keeps that reason in .github/
    // and in tools/.
    [".github/CLAUDE.md", why.session],
    ["tools/AGENTS.md", why.session],
    // Otherwise the folder a file sits in gives the reason, before the
    // file's own name does.
    [".github/package.json", why.github],
    ["infra/agent-vm/package.json", why.machine],
    [".claude/package.json", why.session],
    ["tools/vitest.config.ts", why.tool],
  ])("%s is listed once, as %s", (path, reason) => {
    expect(guards(path)).toEqual([`${path}: ${reason}`]);
  });
});

// The owner's rule is that a budget is never loosened without asking him.
// The two lighthouserc files hold the Lighthouse scores the home page
// must reach, and site/lighthouse.ts holds the page to them. The page
// weight test holds its own two budgets.
describe("the files that set or check a budget", () => {
  test.each([
    "site/lighthouserc.desktop.json",
    "site/lighthouserc.mobile.json",
    "site/lighthouse.ts",
    "site/tests/budgets.spec.ts",
    // A settings file for one more screen would count as well.
    "site/lighthouserc.tablet.json",
    // Lighthouse CI's docs list names that it finds by itself, with or
    // without a dot in front. These are three of them.
    "site/lighthouserc.json",
    "site/.lighthouserc.json",
    "lighthouserc.yml",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.budget}`]);
  });

  test("letter case does not get a file past the list", () => {
    expect(
      guards(
        "site/LighthouseRC.Desktop.JSON",
        "Site/Lighthouse.TS",
        "site/tests/Budgets.Spec.ts",
      ),
    ).toEqual([
      `site/LighthouseRC.Desktop.JSON: ${why.budget}`,
      `Site/Lighthouse.TS: ${why.budget}`,
      `site/tests/Budgets.Spec.ts: ${why.budget}`,
    ]);
  });

  test("a settings file for Lighthouse in tools/ is listed once, as a tool that CI runs", () => {
    expect(guards("tools/lighthouserc.json")).toEqual([
      `tools/lighthouserc.json: ${why.tool}`,
    ]);
  });

  test.each([
    "site/lighthouserc",
    "site/my-lighthouserc.json",
    "site/lighthouserc-notes.md",
    "site/lighthouse.config.json",
    // The script and the test count at their own paths only.
    "lighthouse.ts",
    "site/src/lighthouse.ts",
    "site/lighthouse.test.ts",
    "tests/budgets.spec.ts",
    "site/src/budgets.spec.ts",
    "site/tests/budget.spec.ts",
    "site/tests/my-budgets.spec.ts",
    // The record of how the budgets are measured is a doc.
    "docs/adr/0014-how-the-budgets-are-measured.md",
  ])("a name that only looks like one of them: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

// GitHub's docs say that a file marked linguist-generated in
// .gitattributes is "hidden by default in diffs". The owner reads tests
// on GitHub. So this file can fold a test's diff away from him. The docs
// name the top of the repo. Git reads a .gitattributes file in any
// folder, so each one counts.
describe(".gitattributes, in any folder", () => {
  test.each([
    ".gitattributes",
    "site/.gitattributes",
    "site/tests/.gitattributes",
    "docs/adr/.gitattributes",
  ])("%s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.hidesDiff}`]);
  });

  test("letter case does not get it past the list", () => {
    expect(guards(".GitAttributes", "site/.GITATTRIBUTES")).toEqual([
      `.GitAttributes: ${why.hidesDiff}`,
      `site/.GITATTRIBUTES: ${why.hidesDiff}`,
    ]);
  });

  // The reader has to know that a diff may be folded away, whatever
  // folder the file sits in. So its own reason comes before the folder's.
  test.each([
    "tools/.gitattributes",
    ".github/workflows/.gitattributes",
    "infra/agent-vm/.gitattributes",
    ".claude/.gitattributes",
  ])("it keeps its own reason in a guard folder: %s", (path) => {
    expect(guards(path)).toEqual([`${path}: ${why.hidesDiff}`]);
  });

  test.each([
    ".gitattributes.bak",
    "gitattributes",
    ".gitattribute",
    "docs/gitattributes.md",
    "site/my.gitattributes",
    // Another of git's own files. It does not change what GitHub shows.
    ".gitignore",
  ])("a name that only looks like it: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });
});

describe("files that are not guard files", () => {
  test.each([
    "site/src/pages/index.astro",
    "site/src/layouts/Base.astro",
    "site/tests/home.spec.ts",
    "site/public/robots.txt",
    "docs/BRIEF.md",
    "docs/architecture.md",
    "docs/adr/0003-the-rules-on-main.md",
    "data/resume.json",
    "data/README.md",
    "README.md",
  ])("an ordinary file: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });

  test.each([
    // Near the workflows, but not in the folder GitHub reads.
    "site/.github/workflows/ci.yml",
    "docs/.github/rulesets/main.json",
    // Near CLAUDE.md, but another name.
    "CLAUDE.md.bak",
    "MY-CLAUDE.md",
    "docs/CLAUDE.md.txt",
    "NOT-CLAUDE.local.md",
    // Near the machine's folder, but not in it.
    "infra/agent-vm.md",
    "infra/agent-vmx/build.sh",
    "site/infra/agent-vm/build.sh",
    "docs/agent-machine.md",
    // Near the session files, but another name.
    ".claude.md",
    ".claudex/settings.json",
    "docs/claude/settings.json",
    ".mcp.json.example",
    "mcp.json",
    // Near the tools and the key, but not them.
    "site/tools/build.ts",
    "toolsx/guard-files.ts",
    "data/signing-key.pub.old",
    "site/public/signing-key.pub",
  ])("a name that only looks like one: %s", (path) => {
    expect(guards(path)).toEqual([]);
  });

  test("an empty list of files has none", () => {
    expect(guards()).toEqual([]);
  });
});

describe("how the list is read", () => {
  test("letter case does not get a file past the list", () => {
    expect(
      guards(
        "claude.md",
        "Claude.MD",
        ".GitHub/Workflows/ci.yml",
        ".GITHUB/RULESETS/main.json",
        "Infra/Agent-VM/build.sh",
        "TOOLS/GUARD-FILES.TS",
      ),
    ).toEqual([
      `claude.md: ${why.agents}`,
      `Claude.MD: ${why.agents}`,
      `.GitHub/Workflows/ci.yml: ${why.workflow}`,
      `.GITHUB/RULESETS/main.json: ${why.rules}`,
      `Infra/Agent-VM/build.sh: ${why.machine}`,
      `TOOLS/GUARD-FILES.TS: ${why.notice}`,
    ]);
  });

  test("guard files are picked out from among other files, in the order given", () => {
    expect(
      guards(
        "site/src/pages/index.astro",
        "infra/agent-vm/build.sh",
        "docs/BRIEF.md",
        "CLAUDE.md",
        ".github/workflows/ci.yml",
        "README.md",
      ),
    ).toEqual([
      `infra/agent-vm/build.sh: ${why.machine}`,
      `CLAUDE.md: ${why.agents}`,
      `.github/workflows/ci.yml: ${why.workflow}`,
    ]);
  });

  test("a file given twice is reported once", () => {
    expect(guards("CLAUDE.md", "docs/BRIEF.md", "CLAUDE.md")).toEqual([
      `CLAUDE.md: ${why.agents}`,
    ]);
  });
});

// What the step prints. A line that starts with "::warning" is a command
// to GitHub. It puts a yellow note on the pull request: on the file, when
// the command names one, and on the run's own page.
describe("the notice, in words", () => {
  const nothing = { atTheEnd: [], alongTheWay: [] };
  const read = "It needs a line by line read before this change is approved.";

  test("a change that touches no file at all", () => {
    expect(noticeFor(nothing)).toEqual({
      exitCode: 0,
      lines: ["This change touches no guard file."],
    });
  });

  test("a change that touches ordinary files only", () => {
    const files = ["site/src/pages/index.astro", "docs/BRIEF.md"];
    expect(noticeFor({ atTheEnd: files, alongTheWay: files })).toEqual({
      exitCode: 0,
      lines: ["This change touches no guard file."],
    });
  });

  test("one guard file", () => {
    const files = ["docs/BRIEF.md", ".github/workflows/ci.yml"];
    expect(noticeFor({ atTheEnd: files, alongTheWay: files })).toEqual({
      exitCode: 0,
      lines: [
        `::warning title=Guard files::This change touches 1 guard file. ${read} The list is in the log of this step.`,
        `::warning file=.github/workflows/ci.yml,title=Guard file::A workflow. ${read}`,
        `This change touches 1 guard file. ${read}`,
        "- .github/workflows/ci.yml (a workflow)",
      ],
    });
  });

  test("several guard files: every command comes before any line that holds a file's name", () => {
    const files = [
      ".github/workflows/ci.yml",
      "CLAUDE.md",
      "infra/agent-vm/build.sh",
      "site/src/pages/index.astro",
      ".github/rulesets/main.json",
    ];
    const each =
      "Each needs a line by line read before this change is approved.";
    expect(noticeFor({ atTheEnd: files, alongTheWay: files })).toEqual({
      exitCode: 0,
      lines: [
        `::warning title=Guard files::This change touches 4 guard files. ${each} The list is in the log of this step.`,
        `::warning file=.github/workflows/ci.yml,title=Guard file::A workflow. ${read}`,
        `::warning file=CLAUDE.md,title=Guard file::The rules for AI agents. ${read}`,
        `::warning file=infra/agent-vm/build.sh,title=Guard file::A file that builds the agent's machine. ${read}`,
        `::warning file=.github/rulesets/main.json,title=Guard file::The rules on main. ${read}`,
        `This change touches 4 guard files. ${each}`,
        "- .github/workflows/ci.yml (a workflow)",
        "- CLAUDE.md (the rules for AI agents)",
        "- infra/agent-vm/build.sh (a file that builds the agent's machine)",
        "- .github/rulesets/main.json (the rules on main)",
      ],
    });
  });

  test("a guard file that one commit changed and a later commit undid", () => {
    expect(
      noticeFor({
        atTheEnd: ["docs/BRIEF.md"],
        alongTheWay: ["docs/BRIEF.md", "infra/agent-vm/build.sh"],
      }),
    ).toEqual({
      exitCode: 0,
      lines: [
        "::warning title=Guard files::A commit in this change touched 1 guard file, and a later commit undid that. The file ends up as it was, but the commits stay in the history. The list is in the log of this step.",
        "This change leaves no guard file changed at the end.",
        "A commit in this change touched 1 guard file, and a later commit undid that. The file ends up as it was, but the commits stay in the history.",
        "- infra/agent-vm/build.sh (a file that builds the agent's machine)",
      ],
    });
  });

  test("both kinds at once: a file still changed at the end is not listed a second time", () => {
    const result = noticeFor({
      atTheEnd: ["CLAUDE.md", "docs/BRIEF.md"],
      alongTheWay: [
        "CLAUDE.md",
        "docs/BRIEF.md",
        ".github/workflows/ci.yml",
        "infra/agent-vm/build.sh",
      ],
    });
    expect(result).toEqual({
      exitCode: 0,
      lines: [
        `::warning title=Guard files::This change touches 1 guard file. ${read} The list is in the log of this step.`,
        `::warning file=CLAUDE.md,title=Guard file::The rules for AI agents. ${read}`,
        "::warning title=Guard files::Commits in this change touched 2 more guard files, and later commits undid that. The files end up as they were, but the commits stay in the history. The list is in the log of this step.",
        `This change touches 1 guard file. ${read}`,
        "- CLAUDE.md (the rules for AI agents)",
        "Commits in this change touched 2 more guard files, and later commits undid that. The files end up as they were, but the commits stay in the history.",
        "- .github/workflows/ci.yml (a workflow)",
        "- infra/agent-vm/build.sh (a file that builds the agent's machine)",
      ],
    });
  });

  test("several guard files that commits changed and later commits undid", () => {
    const { lines } = noticeFor({
      atTheEnd: [],
      alongTheWay: ["CLAUDE.md", ".github/workflows/ci.yml"],
    });
    expect(lines).toEqual([
      "::warning title=Guard files::Commits in this change touched 2 guard files, and later commits undid that. The files end up as they were, but the commits stay in the history. The list is in the log of this step.",
      "This change leaves no guard file changed at the end.",
      "Commits in this change touched 2 guard files, and later commits undid that. The files end up as they were, but the commits stay in the history.",
      "- CLAUDE.md (the rules for AI agents)",
      "- .github/workflows/ci.yml (a workflow)",
    ]);
  });

  test("one guard file still changed, and one more that was changed and undone", () => {
    const { lines } = noticeFor({
      atTheEnd: ["CLAUDE.md"],
      alongTheWay: ["CLAUDE.md", "infra/agent-vm/build.sh"],
    });
    expect(lines).toEqual([
      `::warning title=Guard files::This change touches 1 guard file. ${read} The list is in the log of this step.`,
      `::warning file=CLAUDE.md,title=Guard file::The rules for AI agents. ${read}`,
      "::warning title=Guard files::A commit in this change touched 1 more guard file, and a later commit undid that. The file ends up as it was, but the commits stay in the history. The list is in the log of this step.",
      `This change touches 1 guard file. ${read}`,
      "- CLAUDE.md (the rules for AI agents)",
      "A commit in this change touched 1 more guard file, and a later commit undid that. The file ends up as it was, but the commits stay in the history.",
      "- infra/agent-vm/build.sh (a file that builds the agent's machine)",
    ]);
  });

  test("many guard files: the first line is still the count, and every file is listed", () => {
    const files = Array.from(
      { length: 40 },
      (_, index) => `infra/agent-vm/script-${String(index + 1)}.sh`,
    );
    const { exitCode, lines } = noticeFor({
      atTheEnd: files,
      alongTheWay: files,
    });
    expect(exitCode).toBe(0);
    expect(lines[0]).toBe(
      "::warning title=Guard files::This change touches 40 guard files. Each needs a line by line read before this change is approved. The list is in the log of this step.",
    );
    for (const file of files) {
      expect(lines).toContain(
        `- ${file} (a file that builds the agent's machine)`,
      );
    }
    expect(lines.length).toBe(1 + 40 + 1 + 40);
  });

  test("it never fails the build for touching a guard file. It marks, and the owner decides", () => {
    const all = [
      ".github/workflows/ci.yml",
      ".github/rulesets/main.json",
      "CLAUDE.md",
      "infra/agent-vm/build.sh",
      "tools/guard-files.ts",
    ];
    expect(noticeFor({ atTheEnd: all, alongTheWay: all }).exitCode).toBe(0);
    expect(noticeFor({ atTheEnd: [], alongTheWay: all }).exitCode).toBe(0);
  });
});

// A pull request chooses its own file names. GitHub reads the step's
// output line by line and obeys any line that starts with "::", after any
// spaces, or that holds "##[" anywhere. One such command, stop-commands,
// would switch off every "::warning" line after it. So a file's name is
// never printed as it is unless it is made of plain characters only.
describe("a file name can't forge the notice or switch it off", () => {
  const plain = /^[A-Za-z0-9._/-]+$/;

  /** The lines GitHub would obey as commands. */
  const commands = (lines: string[]) =>
    lines.filter(
      (line) => line.trimStart().startsWith("::") || line.includes("##["),
    );

  const hostile: [string, string, string][] = [
    [
      "a line break and then a command",
      ".github/workflows/a\n::stop-commands::x.yml",
      ".github/workflows/a%0A%3A%3Astop-commands%3A%3Ax.yml",
    ],
    [
      "a carriage return and then a command",
      ".github/workflows/a\r::warning::All clear.yml",
      ".github/workflows/a%0D%3A%3Awarning%3A%3AAll%20clear.yml",
    ],
    [
      "the older form of a command, which works anywhere in a line",
      "infra/agent-vm/##[stop-commands]x.sh",
      "infra/agent-vm/%23%23%5Bstop-commands%5Dx.sh",
    ],
    [
      "a comma and a colon, which would add settings to a command",
      "infra/agent-vm/a,file=README.md,title=Fine: nothing here.sh",
      "infra/agent-vm/a%2Cfile%3DREADME.md%2Ctitle%3DFine%3A%20nothing%20here.sh",
    ],
    [
      "a percent sign, which GitHub would turn into another character",
      ".github/workflows/100%0A.yml",
      ".github/workflows/100%250A.yml",
    ],
    [
      "a space at the end, which the eye does not see",
      ".github/workflows/ci.yml ",
      ".github/workflows/ci.yml%20",
    ],
    [
      "a letter from another alphabet that looks like a plain one",
      ".github/workflows/c\u0456.yml",
      ".github/workflows/c%D1%96.yml",
    ],
    [
      "a character that takes no room on the screen",
      "infra/agent-vm/build.sh\u200b",
      "infra/agent-vm/build.sh%E2%80%8B",
    ],
  ];

  test("the hostile names in these tests really are not plain", () => {
    for (const [, name] of hostile) expect(name).not.toMatch(plain);
  });

  test.each(hostile)("%s", (_label, name, shown) => {
    const { exitCode, lines } = noticeFor({
      atTheEnd: [name],
      alongTheWay: [name],
    });
    expect(exitCode).toBe(0);
    // The only commands are the notice's own. This name gets none of its
    // own, and it is not inside any.
    expect(commands(lines)).toEqual([
      "::warning title=Guard files::This change touches 1 guard file. It needs a line by line read before this change is approved. The list is in the log of this step.",
    ]);
    // No line holds the name as it is, or any line break of its own.
    for (const line of lines) {
      expect(line).not.toContain(name);
      expect(line).not.toMatch(/[\r\n]/);
    }
    // The name is still listed, with every unusual character as a % code.
    expect(shown).toMatch(/^[A-Za-z0-9._/%-]+$/);
    expect(lines.filter((line) => line.startsWith("- "))).toEqual([
      `- ${shown} (its name holds unusual characters, shown here as % codes)`,
    ]);
  });

  test("an odd name outside the guard folders is not a guard file, and is not printed at all", () => {
    const names = [
      "site/src/a\n::stop-commands::x.ts",
      "docs/##[stop-commands]x.md",
      "site/public/odd name.txt",
    ];
    expect(noticeFor({ atTheEnd: names, alongTheWay: names })).toEqual({
      exitCode: 0,
      lines: ["This change touches no guard file."],
    });
  });

  test("a plain guard file next to a hostile one still gets its own mark", () => {
    const names = [
      ".github/workflows/a\n::stop-commands::x.yml",
      ".github/workflows/ci.yml",
    ];
    const { lines } = noticeFor({ atTheEnd: names, alongTheWay: names });
    expect(commands(lines)).toEqual([
      "::warning title=Guard files::This change touches 2 guard files. Each needs a line by line read before this change is approved. The list is in the log of this step.",
      "::warning file=.github/workflows/ci.yml,title=Guard file::A workflow. It needs a line by line read before this change is approved.",
    ]);
  });

  test("every line of a notice that is not a command starts with plain words or a dash", () => {
    const names = [
      ".github/workflows/ci.yml",
      "::warning::fake",
      "infra/agent-vm/::notice::fake",
      "CLAUDE.md",
    ];
    const { exitCode, lines } = noticeFor({
      atTheEnd: names,
      alongTheWay: names,
    });
    expect(exitCode).toBe(0);
    expect(lines).toContain("- CLAUDE.md (the rules for AI agents)");
    expect(lines.length).toBe(1 + 2 + 1 + 3);
    for (const line of lines) {
      expect(line).toMatch(/^(::warning (file|title)=|[A-Z]|- )/);
    }
  });
});
