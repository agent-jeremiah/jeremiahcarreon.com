// The eval harness (slice 2). It runs each chore's talk through the real
// chat Worker and MCP server, in this process, as the page would: the talk
// so far, the last script, and the answers go with each line. Once the
// visitor says the picture is right, part two goes by "Use the recommended
// answer for the rest", which calls no model.
//
// Every reply is metered from the token counts the API returns. The run
// stops itself once the cost reaches its ceiling (direction/24), and calls
// nothing after. The results say where it stopped.

import { writeFileSync } from "node:fs";
import { handle as handleMcp } from "../../mcp/src/server.ts";
import type { Bundle } from "../../mcp/src/bundle-types.ts";
import * as scene from "../../mcp/src/generated/scene.js";
import { CONFIG } from "../src/config.ts";
import type { PromptForm } from "../src/prompt-form.ts";
import { costOf, NO_USAGE, type Usage } from "../src/cost.ts";
import { MemoryCounter } from "../src/counter.ts";
import type { Driver } from "../src/drivers/driver.ts";
import { handleChat } from "../src/handle.ts";
import { recordNowhere } from "../src/record.ts";
import { checkTalk, type CheckResult, type Talk } from "./checks.ts";
import { PICTURE_RIGHT, type Chore } from "./chores.ts";
import { nextLine, type Visitor } from "./visitor.ts";

/** What the visitor's line says for the tap on the rest, as the page sends it. */
const REST_LINE = "Use the recommended answer for the rest.";
/** The plan's tools need no samples or scenes. */
const NO_BUNDLE: Bundle = { samples: [], scenes: [] };

export interface RunOptions {
  model: string;
  driver: Driver;
  /** The most dollars the run may spend. It stops once it reaches this. */
  ceiling: number;
  chores: readonly Chore[];
  /** How the prompt is made. The Worker's own when left out. */
  prompt?: PromptForm;
  /** The time, in milliseconds. Date.now when left out. */
  clock?: () => number;
  /** Says how each chore went, as the run goes. */
  say?: (line: string) => void;
}

export interface ChoreResult {
  id: string;
  trade: string;
  passed: boolean;
  checks: CheckResult[];
  turns: number;
  calls: number;
  tokens: Usage;
  dollars: number;
  /** The talk, turn by turn, so a failure can be read. Sample data only. */
  talk: Talk["turns"];
  /** The last script the talk drew. */
  script: Talk["script"];
}

export interface RunResult {
  model: string;
  /** How the prompt was made. */
  prompt: PromptForm;
  ceiling: number;
  calls: number;
  tokens: Usage;
  dollars: number;
  chores: ChoreResult[];
  /** Where the run stopped itself, if it reached its ceiling. */
  stopped?: { chore: string; dollars: number; ceiling: number };
}

const added = (one: Usage, two: Usage): Usage => ({
  input_tokens: one.input_tokens + two.input_tokens,
  output_tokens: one.output_tokens + two.output_tokens,
  cache_read_input_tokens:
    one.cache_read_input_tokens + two.cache_read_input_tokens,
  cache_creation_input_tokens:
    one.cache_creation_input_tokens + two.cache_creation_input_tokens,
});

/** The ceiling was reached. No more calls. */
class CeilingReached extends Error {}

export async function runEvals(options: RunOptions): Promise<RunResult> {
  const { model, ceiling, say = () => undefined } = options;
  const prompt = options.prompt ?? CONFIG.prompt;
  const clock = options.clock ?? Date.now;
  const run = {
    calls: 0,
    tokens: NO_USAGE,
    dollars: 0,
    reached: false,
  };
  let chore = { calls: 0, tokens: NO_USAGE, dollars: 0 };

  // The driver, metered: each reply's cost is added up, and once the total
  // reaches the ceiling, no call is made.
  const inner = options.driver;
  const driver: Driver = {
    mode: inner.mode,
    ...(inner.next === undefined
      ? {}
      : { next: (request) => inner.next?.(request) ?? null }),
    async call(request, onText) {
      if (run.reached || run.dollars >= ceiling) {
        run.reached = true;
        throw new CeilingReached();
      }
      const reply = await inner.call(request, onText);
      const dollars = costOf(model, reply.usage);
      run.calls += 1;
      run.tokens = added(run.tokens, reply.usage);
      run.dollars += dollars;
      chore = {
        calls: chore.calls + 1,
        tokens: added(chore.tokens, reply.usage),
        dollars: chore.dollars + dollars,
      };
      if (run.dollars >= ceiling) run.reached = true;
      return reply;
    },
  };

  const counter = new MemoryCounter();
  const config = {
    ...CONFIG,
    mode: inner.mode,
    model,
    prompt,
    // The harness has its own ceiling. The Worker's caps for one visitor
    // and one day are set out of its way.
    requestsPerHour: Number.MAX_SAFE_INTEGER,
    dayDollars: Number.MAX_SAFE_INTEGER,
  };
  const deps = {
    transport: (request: Request) => handleMcp(request, NO_BUNDLE),
    counter,
    driver,
    recorder: recordNowhere,
    config,
    clock: () => Date.now(),
    address: "evals",
  };

  /** One turn, as the page sends it. The lines of its stream, read. */
  /** One turn, and the seconds from send to its last line, to a tenth. */
  async function turn(
    body: unknown,
  ): Promise<{ lines: Record<string, unknown>[]; seconds: number }> {
    const sent = clock();
    const lines = await turnLines(body);
    return { lines, seconds: Math.round((clock() - sent) / 100) / 10 };
  }

  async function turnLines(body: unknown): Promise<Record<string, unknown>[]> {
    const response = await handleChat(
      new Request("https://jeremiahcarreon.com/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      deps,
    );
    const raw = await response.text();
    return raw
      .split("\n")
      .filter((line) => line !== "")
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as Record<string, unknown>];
        } catch {
          return [];
        }
      });
  }

  // Read fresh each time: the metered driver sets it during a turn.
  const reached = () => run.reached;
  const results: ChoreResult[] = [];
  let stopped: RunResult["stopped"];
  for (const one of options.chores) {
    if (reached() || run.dollars >= ceiling) {
      stopped = { chore: one.id, dollars: run.dollars, ceiling };
      break;
    }
    chore = { calls: 0, tokens: NO_USAGE, dollars: 0 };
    const talk: { role: "visitor" | "chat"; text: string }[] = [];
    let script: Record<string, unknown> | null = null;
    let answers: unknown = null;
    let plan: Talk["plan"] = null;
    const turns: Talk["turns"] = [];

    const take = (
      visitor: string,
      { lines, seconds }: { lines: Record<string, unknown>[]; seconds: number },
      offQuestion?: boolean,
    ): void => {
      const said = lines
        .filter((line) => line.type === "text")
        .map((line) => String(line.text))
        .join("");
      const drew = lines.some((line) => line.type === "script");
      for (const line of lines) {
        if (line.type === "script") {
          script = line.script as Record<string, unknown>;
        }
        if (line.type === "answers") answers = line.answers;
        if (line.type === "plan") {
          plan = {
            answered: Number(line.answered),
            total: Number(line.total),
            complete: line.complete === true,
          };
        }
      }
      const tools = lines
        .filter((line) => line.type === "tool" && line.phase === "start")
        .map((line) => String(line.tool));
      turns.push({
        visitor,
        said,
        drew,
        tools,
        seconds,
        ...(offQuestion === undefined ? {} : { offQuestion }),
      });
      talk.push({ role: "visitor", text: visitor });
      if (said !== "") talk.push({ role: "chat", text: said });
    };

    // On recorded replies the fixed lines, in order. On a live model the
    // visitor answers what the chat asks, until the picture is right.
    const say1 = async (line: string, offQuestion?: boolean) => {
      take(
        line,
        await turn({
          talk: [...talk, { role: "visitor", text: line }],
          script,
          answers,
        }),
        offQuestion,
      );
    };
    if (inner.mode === "recorded" || one.first === undefined) {
      for (const line of one.lines) {
        await say1(line);
        if (reached()) break;
      }
    } else {
      const visitor: Visitor = { given: [], turns: 0 };
      // The first line starts the talk, so it answers nothing.
      let line = one.first;
      let offQuestion: boolean | undefined;
      let saidRight = false;
      for (;;) {
        await say1(line, offQuestion);
        const partTwo = (plan as Talk["plan"]) !== null;
        if (reached() || one.offSubject === true || partTwo) break;
        // Saying the picture is right once may only get code's own "Is
        // that close?". Twice in a row, and part two still not started,
        // is the end.
        if (line === PICTURE_RIGHT && saidRight) break;
        saidRight = line === PICTURE_RIGHT;
        const next = nextLine(one, turns.at(-1)?.said ?? "", visitor);
        line = next.line;
        offQuestion = !next.answers;
      }
    }
    // Part two: the rest, by tap, as a visitor might. No model is called.
    const open = plan as Talk["plan"];
    if (!reached() && open !== null && !open.complete) {
      take(
        REST_LINE,
        await turn({
          talk: [...talk, { role: "visitor", text: REST_LINE }],
          script,
          answers,
          tap: { rest: true },
        }),
      );
    }

    const checks = checkTalk({ chore: one, turns, script, plan });
    const passed = checks.every((check) => check.ok);
    results.push({
      id: one.id,
      trade: one.trade,
      passed,
      checks,
      turns: turns.length,
      ...chore,
      talk: turns,
      script,
    });
    say(
      `${one.id}: ${passed ? "passed" : "failed"}, ${String(chore.calls)} calls, $${chore.dollars.toFixed(4)}`,
    );
    if (reached()) {
      stopped = { chore: one.id, dollars: run.dollars, ceiling };
      break;
    }
  }

  return {
    model,
    prompt,
    ceiling,
    calls: run.calls,
    tokens: run.tokens,
    dollars: run.dollars,
    chores: results,
    ...(stopped === undefined ? {} : { stopped }),
  };
}

/** The results, as JSON, in a file. Only what the run measured. Never a key. */
export function writeResults(path: string, run: RunResult): void {
  writeFileSync(path, `${JSON.stringify(run, null, 2)}\n`);
}

/** Where the local site opens a script on /create. */
// The local site listens on the loopback address only. It is built here,
// so no address is written into the code.
const CREATE = `http://${[127, 0, 0, 1].join(".")}:4400/create#scene=`;

/** One line per chore, with the address that opens its last script on /create. */
export function writeLinks(path: string, run: RunResult): void {
  const lines = run.chores.map((one) =>
    one.script === null
      ? `${one.id}: no drawing`
      : `${one.id}: ${CREATE}${scene.encodeScript(one.script)}`,
  );
  writeFileSync(path, `${lines.join("\n")}\n`);
}
