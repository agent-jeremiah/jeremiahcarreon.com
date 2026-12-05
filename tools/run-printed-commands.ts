// Runs every command a page of the site prints, exactly as printed, on a
// clean machine, and compares what each prints with what the page says to
// expect.
//
//   node tools/run-printed-commands.ts <page> <count> [image]
//
// The page is its full address, such as https://jeremiahcarreon.com/verify.
// The count is how many commands the page has to print. The image is the
// clean machine, built from tools/clean-machine. It is named
// printed-commands unless another name is given.
//
// The clean machine is one container. Every command runs in it, in one
// empty folder, as a plain user with no login. So a later command finds
// the files an earlier one fetched, as it would for a visitor.
//
// If GITHUB_TOKEN is set, the machine may be given it for GitHub's API,
// and only there. That happens only after GitHub has refused a command
// three times for want of a login, which it does when too many calls
// come from one address. The token is taken away again after one try,
// and the log says which commands needed it.
//
// It exits with 0 when every command printed its lines, with 1 when one
// did not, and with 2 when it could not be checked.
//
// The steps are in printed-commands.ts.

import { execFile, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { hideValues } from "./hide-addresses.ts";
import { runPrinted, type Ran } from "./printed-commands.ts";

const USAGE =
  "Give the page and how many commands it prints, like: node tools/run-printed-commands.ts https://example.com/verify 6";

// An https address, with a port if it has one. A copy of the site on
// this machine can be checked too.
const PAGE =
  /^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?(?:\/[A-Za-z0-9._~/-]*)?$/;
const IMAGE = /^[a-z0-9][a-z0-9._/-]*(?::[A-Za-z0-9._-]+)?$/;

// Five minutes for one command, and half an hour for the machine.
const COMMAND_LIMIT = 5 * 60 * 1000;
const MACHINE_SECONDS = 30 * 60;

const docker = promisify(execFile);

const [page = "", countText = "", image = "printed-commands", ...rest] =
  process.argv.slice(2);
if (
  !PAGE.test(page) ||
  !/^[1-9][0-9]?$/.test(countText) ||
  !IMAGE.test(image) ||
  rest.length > 0
) {
  console.error(USAGE);
  process.exit(2);
}

const token = process.env.GITHUB_TOKEN ?? "";
const hide = (text: string) =>
  token === "" ? text : hideValues(text, { "a token": token });

/** Runs a program in the clean machine, with something to read if given. */
function inMachine(
  machine: string,
  command: string,
  input?: string,
): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "docker",
      [
        "exec",
        ...(input === undefined ? [] : ["--interactive"]),
        machine,
        "sh",
        "-c",
        command,
      ],
      { stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    child.stdout?.setEncoding("utf8").on("data", (text: string) => {
      out += text;
    });
    child.stderr?.setEncoding("utf8").on("data", (text: string) => {
      err += text;
    });
    const limit = setTimeout(() => {
      child.kill("SIGKILL");
    }, COMMAND_LIMIT);
    child.on("error", (error) => {
      clearTimeout(limit);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(limit);
      if (signal !== null) {
        resolve({
          code: 124,
          out,
          err: `${err}The command was stopped after five minutes.\n`,
        });
        return;
      }
      resolve({ code: code ?? 1, out, err });
    });
    if (input !== undefined) child.stdin?.end(input);
  });
}

let machine = "";
let exitCode = 2;
try {
  // The machine does nothing but wait, so each command can be run in it.
  const started = await docker("docker", [
    "run",
    "--detach",
    "--rm",
    "--init",
    image,
    "sleep",
    String(MACHINE_SECONDS),
  ]);
  machine = started.stdout.trim();

  exitCode = await runPrinted({
    page,
    count: Number(countText),
    get: async (url) => {
      const answer = await fetch(url, {
        headers: { accept: "text/html" },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      return { status: answer.status, body: await answer.text() };
    },
    run: (command) => inMachine(machine, command),
    token:
      token === ""
        ? undefined
        : {
            // curl reads these two files from the user's own folder. The
            // first says the second may be used. The second names one
            // host, so the token goes to GitHub's API and nowhere else.
            give: async () => {
              const gave = await inMachine(
                machine,
                'umask 077 && cat > "$HOME/.netrc" && echo netrc-optional > "$HOME/.curlrc"',
                `machine api.github.com login x-access-token password ${token}\n`,
              );
              if (gave.code !== 0) {
                throw new Error("The token could not be given to the machine.");
              }
            },
            take: async () => {
              const took = await inMachine(
                machine,
                'rm -f "$HOME/.netrc" "$HOME/.curlrc"',
              );
              if (took.code !== 0) {
                throw new Error(
                  "The token could not be taken off the machine.",
                );
              }
            },
          },
    wait: async (seconds) => {
      await sleep(seconds * 1000);
    },
    hide,
    say: (line) => {
      console.log(line);
    },
  });
} catch (error) {
  console.error(
    `The clean machine could not be used: ${hide(error instanceof Error ? error.message : String(error))}`,
  );
} finally {
  if (machine !== "") {
    await docker("docker", ["rm", "--force", machine]).catch(() => undefined);
  }
}
process.exit(exitCode);
