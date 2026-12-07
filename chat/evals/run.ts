// The evals, as one command (slice 2). It runs the chores through the real
// chat Worker and MCP server, writes the results to a file, and prints a
// line for each chore.
//
//   node chat/evals/run.ts --mode recorded
//   node chat/evals/run.ts --mode live --model claude-haiku-5-5 --ceiling 1
//   node chat/evals/run.ts --mode live --kits shared --schema short ...
//
// recorded runs the three recorded talks and the one off the subject, at no
// cost. live runs the twelve chores and the one off the subject on the
// model given, and stops itself once the cost reaches the ceiling, in
// dollars. live needs ANTHROPIC_API_KEY in this command's environment. The
// key is read once, handed to the SDK, and never printed or written.

import { fileURLToPath } from "node:url";
import { CONFIG, PRICES } from "../src/config.ts";
import type { Driver } from "../src/drivers/driver.ts";
import { liveDriver, NO_KEY } from "../src/drivers/live.ts";
import { recordedDriver } from "../src/drivers/recorded.ts";
import { RECORDINGS } from "../src/recordings.ts";
import type { PromptForm } from "../src/prompt-form.ts";
import { CHORES, OFF_SUBJECT, type Chore } from "./chores.ts";
import { runEvals, writeLinks, writeResults } from "./harness.ts";

/** The command's --name value pairs. */
function argsOf(given: readonly string[]): Map<string, string> {
  const args = new Map<string, string>();
  for (let at = 0; at < given.length; at += 2) {
    const name = given[at]?.replace(/^--/, "");
    const value = given[at + 1];
    if (name !== undefined && value !== undefined) args.set(name, value);
  }
  return args;
}

const args = argsOf(process.argv.slice(2));
const mode = args.get("mode") ?? "recorded";
const model = args.get("model") ?? "claude-haiku-5-5";
const ceiling = Number(args.get("ceiling") ?? "1");
const only = args.get("only")?.split(",");
// The Worker's own prompt, unless --kits all|shared or --schema full|short
// says otherwise (direction/27 and 29).
const kits = args.get("kits");
const schema = args.get("schema");
const prompt: PromptForm = {
  kits: kits === "all" || kits === "shared" ? kits : CONFIG.prompt.kits,
  schema:
    schema === "full" || schema === "short" ? schema : CONFIG.prompt.schema,
};
const out =
  args.get("out") ??
  fileURLToPath(
    new URL(
      `./results/${mode}-${model}-${prompt.kits}-${prompt.schema}-${String(Date.now())}.json`,
      import.meta.url,
    ),
  );

if (!Object.hasOwn(PRICES.models, model)) {
  console.error(
    `There is no price for ${model}, so its cost can't be counted.`,
  );
  process.exit(1);
}
if (!Number.isFinite(ceiling) || ceiling < 0) {
  console.error("The ceiling is a number of dollars, such as 1.");
  process.exit(1);
}

let driver: Driver;
let chores: Chore[];
if (mode === "live") {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey === undefined || apiKey === "") {
    console.error(NO_KEY);
    process.exit(1);
  }
  driver = liveDriver({ apiKey });
  chores = [...CHORES, OFF_SUBJECT];
} else {
  driver = recordedDriver(RECORDINGS);
  chores = [
    ...CHORES.filter((one) => RECORDINGS.some((rec) => rec.id === one.id)),
    OFF_SUBJECT,
  ];
}
if (only !== undefined) chores = chores.filter((one) => only.includes(one.id));

console.log(
  `Running ${String(chores.length)} talks on ${mode} replies, model ${model}, kits ${prompt.kits}, schema ${prompt.schema}, ceiling $${ceiling.toFixed(2)}.`,
);
const run = await runEvals({
  model,
  driver,
  ceiling,
  chores,
  prompt,
  say: (line) => {
    console.log(line);
  },
});
writeResults(out, run);
const passed = run.chores.filter((one) => one.passed).length;
console.log(
  `${String(passed)} of ${String(run.chores.length)} passed. ${String(run.calls)} calls, $${run.dollars.toFixed(4)}.`,
);
// Tokens per call, as direction/27 asks for each run.
const per = (tokens: number) =>
  run.calls === 0 ? "0" : Math.round(tokens / run.calls).toLocaleString("en");
console.log(
  `Per call: ${per(run.tokens.cache_read_input_tokens)} cache read, ${per(run.tokens.input_tokens)} new input, ${per(run.tokens.output_tokens)} output. Cache written: ${run.tokens.cache_creation_input_tokens.toLocaleString("en")}.`,
);
if (run.stopped !== undefined) {
  console.log(
    `Stopped at ${run.stopped.chore}: the cost reached the ceiling of $${run.stopped.ceiling.toFixed(2)}.`,
  );
}
console.log(`The results are in ${out}.`);
const links = out.replace(/\.json$/, "") + ".links.txt";
writeLinks(links, run);
console.log(`The links to each drawing are in ${links}.`);
