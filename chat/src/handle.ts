// The chat's whole handler, with no Cloudflare in it. worker.ts wires a
// Worker's env to it. The tests call it, and so can a Node server.
//
// GET /api/chat says the mode. POST /api/chat takes one turn of a talk and
// answers with a stream of lines, one JSON object each. The page keeps the
// talk, the script, and the failure plan's answers. This side stores
// nothing a visitor typed, and logs nothing at all.
//
// Before a turn runs, it holds, in order: a key in the talk, the script,
// the answers, or the tap, the message's length, the talk's turns, the
// caller's turns this hour, and the day's dollars. A tap is a turn like
// any other, so it counts toward each. If the counter fails, the turn
// stops. It never runs uncapped.

import { KEY_REFUSAL, looksLikeKey } from "../../site/src/lib/key-shapes.ts";
import type { ChatConfig } from "./config.ts";
import { callerMark, dayOf, hourOf, type Counter } from "./counter.ts";
import type { Driver } from "./drivers/driver.ts";
import { McpClient, type Transport } from "./mcp-client.ts";
import { chatEvents, type Recorder, type StopReason } from "./record.ts";
import {
  CounterDown,
  DaySpent,
  runTurn,
  type Answer,
  type Answers,
  type Entry,
  type Line,
  type Tap,
  type Turn,
} from "./turn.ts";

export interface ChatDeps {
  /** How the client reaches the MCP server. */
  transport: Transport;
  counter: Counter;
  driver: Driver;
  recorder: Recorder;
  config: ChatConfig;
  /** The time now, in milliseconds. */
  clock: () => number;
  /**
   * The caller's address, used only to make their mark. On Cloudflare it
   * is cf-connecting-ip, which is read when this is left out. A Node
   * server gives the socket's.
   */
  address?: string | null | undefined;
}

export const ERROR_TEXT =
  "Something went wrong on our side. Try again in a minute.";

const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

const json = (
  status: number,
  body: unknown,
  more: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...HEADERS,
      ...more,
    },
  });

/** A refusal of the request itself. It never says back what was sent. */
const refuse = (status: number, error: string) => json(status, { error });

/** What each stop says. Polite and plain. */
export function stopText(reason: StopReason, config: ChatConfig): string {
  switch (reason) {
    case "secret":
      return KEY_REFUSAL;
    case "too-long":
      return `That message is longer than I can read. Please keep it under ${String(config.messageChars)} characters.`;
    case "turns":
      return "This talk is as long as I can go. Your drawing stays on the stage. Start a new talk to keep going.";
    case "rate":
      return "That is a lot of messages for one hour. Please try again a little later.";
    case "day":
      return "The chat is closed for today. It opens again tomorrow. You can start from one of my workflows, or use the server with your own agent.";
    case "busy":
      return "The chat is busy right now. Please try again in a minute.";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The body, read up to the limit. Null if it is longer. */
async function readLimited(
  request: Request,
  limit: number,
): Promise<string | null> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > limit) return null;
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** A question's or an answer's id, as the server's catalog writes them. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

const FIELDS = ["talk", "script", "answers", "tap", "question"];

/** The failure plan's answers, checked: the plan so far, or why not. */
function readAnswers(
  value: unknown,
  config: ChatConfig,
): { answers: Answers } | { problem: string } {
  const problem = {
    problem:
      "answers must map each question's id to its choice, who chose it, and an optional short note.",
  };
  if (!isRecord(value)) return problem;
  const entries = Object.entries(value);
  if (entries.length > config.planAnswers) {
    return { problem: "answers holds more than a plan can." };
  }
  // Kept as pairs and made own properties at the end, so an id such as
  // __proto__ is only a key.
  const answers: [string, Answer][] = [];
  for (const [id, answer] of entries) {
    if (
      !isId(id) ||
      !isRecord(answer) ||
      Object.keys(answer).some(
        (key) => key !== "choice" && key !== "by" && key !== "note",
      ) ||
      !isId(answer.choice) ||
      (answer.by !== "visitor" && answer.by !== "recommended")
    ) {
      return problem;
    }
    const { note } = answer;
    if (note === undefined) {
      answers.push([id, { choice: answer.choice, by: answer.by }]);
      continue;
    }
    if (
      typeof note !== "string" ||
      Array.from(note).length > config.noteChars
    ) {
      return problem;
    }
    answers.push([id, { choice: answer.choice, by: answer.by, note }]);
  }
  return { answers: Object.fromEntries(answers) };
}

/** A tap, checked: one answer, or the rest, or why not. */
function readTap(value: unknown): Tap | { problem: string } {
  const problem = {
    problem: "tap must be a question's id and a choice's id, or rest: true.",
  };
  if (!isRecord(value)) return problem;
  const keys = Object.keys(value).sort().join(" ");
  if (keys === "rest") return value.rest === true ? { rest: true } : problem;
  if (
    keys === "choice question" &&
    isId(value.question) &&
    isId(value.choice)
  ) {
    return { question: value.question, choice: value.choice };
  }
  return problem;
}

/** A turn's request, checked: the talk, the script, the plan, or why not. */
function readTurn(
  body: unknown,
  config: ChatConfig,
): Turn | { problem: string } {
  if (!isRecord(body)) return { problem: "Send one JSON object." };
  if (Object.keys(body).some((key) => !FIELDS.includes(key))) {
    return { problem: "Send only talk, script, answers, tap, and question." };
  }
  const { talk, script = null } = body;
  if (!Array.isArray(talk) || talk.length === 0) {
    return { problem: "talk must be a list with at least one entry." };
  }
  const entries: Entry[] = [];
  for (const entry of talk as unknown[]) {
    if (
      !isRecord(entry) ||
      Object.keys(entry).length !== 2 ||
      (entry.role !== "visitor" && entry.role !== "chat") ||
      typeof entry.text !== "string"
    ) {
      return {
        problem: "Each entry of talk needs role and text, and nothing else.",
      };
    }
    entries.push({ role: entry.role, text: entry.text });
  }
  const newest = entries.at(-1);
  if (newest?.role !== "visitor" || newest.text.trim() === "") {
    return { problem: "The last entry of talk must be the visitor's message." };
  }
  if (script !== null && !isRecord(script)) {
    return { problem: "script must be an object or null." };
  }
  let answers: Answers | null = null;
  if (body.answers !== undefined && body.answers !== null) {
    const read = readAnswers(body.answers, config);
    if ("problem" in read) return read;
    answers = read.answers;
  }
  let tap: Tap | null = null;
  if (body.tap !== undefined) {
    const read = readTap(body.tap);
    if ("problem" in read) return read;
    if (script === null) {
      return { problem: "A tap needs the script it answers for." };
    }
    tap = read;
  }
  // The question on show, when the visitor types while its taps are up.
  let question: string | null = null;
  if (body.question !== undefined && body.question !== null) {
    if (!isId(body.question)) return { problem: "question must be an id." };
    question = body.question;
  }
  return { talk: entries, script, answers, tap, question };
}

const clients = new WeakMap<Transport, Map<string, McpClient>>();

/** One MCP client per transport and endpoint, kept for the instance's life. */
export function clientFor(transport: Transport, endpoint: string): McpClient {
  const byEndpoint = clients.get(transport) ?? new Map<string, McpClient>();
  clients.set(transport, byEndpoint);
  let client = byEndpoint.get(endpoint);
  if (client === undefined) {
    client = new McpClient(transport, endpoint);
    byEndpoint.set(endpoint, client);
  }
  return client;
}

/** The caps held before a turn, in order. The stop's reason, or null to go on. */
async function capBefore(
  turn: Turn,
  request: Request,
  deps: ChatDeps,
): Promise<StopReason | null> {
  const { config, counter } = deps;
  const { talk, script, answers, tap } = turn;
  const newest = talk.at(-1)?.text ?? "";
  // The answers and the tap are held to the same check as the script.
  if (
    looksLikeKey(newest) ||
    talk.some((entry) => looksLikeKey(entry.text)) ||
    (script !== null && looksLikeKey(JSON.stringify(script))) ||
    (answers !== null && looksLikeKey(JSON.stringify(answers))) ||
    (tap !== null && looksLikeKey(JSON.stringify(tap)))
  ) {
    return "secret";
  }
  if (Array.from(newest).length > config.messageChars) return "too-long";
  const turns = talk.filter((entry) => entry.role === "visitor").length;
  if (turns > config.talkTurns) return "turns";
  const now = deps.clock();
  const hour = hourOf(now);
  const address =
    deps.address === undefined
      ? request.headers.get("cf-connecting-ip")
      : deps.address;
  let hits: number;
  let spent: number;
  try {
    const salt = await counter.salt(hour);
    hits = await counter.hit(await callerMark(salt, address ?? ""), hour);
    spent = await counter.spent(dayOf(now));
  } catch {
    return "busy";
  }
  if (!Number.isFinite(hits) || !Number.isFinite(spent)) return "busy";
  if (hits > config.requestsPerHour) return "rate";
  if (spent >= config.dayDollars) return "day";
  return null;
}

/** One turn, as a stream of lines. */
function stream(
  turn: Turn,
  request: Request,
  deps: ChatDeps,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const events = chatEvents(deps.recorder);
  let gone = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (line: Line) => {
        if (gone) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          gone = true;
        }
      };
      const stop = (reason: StopReason) => {
        events.stopped(reason);
        emit({ type: "stop", reason, text: stopText(reason, deps.config) });
      };
      const run = async () => {
        emit({ type: "start", mode: deps.config.mode });
        const capped = await capBefore(turn, request, deps);
        if (capped !== null) {
          stop(capped);
          return;
        }
        if (
          turn.talk.filter((entry) => entry.role === "visitor").length === 1
        ) {
          events.talkStarted();
        }
        try {
          await runTurn(
            turn,
            {
              client: clientFor(deps.transport, deps.config.mcpEndpoint),
              driver: deps.driver,
              counter: deps.counter,
              events,
              config: deps.config,
              day: dayOf(deps.clock()),
              gone: () => gone,
            },
            emit,
          );
        } catch (error) {
          if (error instanceof DaySpent) stop("day");
          else if (error instanceof CounterDown) stop("busy");
          else emit({ type: "error", text: ERROR_TEXT });
        }
      };
      void run()
        .catch(() => {
          emit({ type: "error", text: ERROR_TEXT });
        })
        .finally(() => {
          if (gone) return;
          try {
            controller.close();
          } catch {
            // The visitor has gone.
          }
        });
    },
    cancel() {
      gone = true;
    },
  });
}

/** The chat's handler: GET says the mode, POST runs one turn. */
export async function handleChat(
  request: Request,
  deps: ChatDeps,
): Promise<Response> {
  if (request.method === "GET") return json(200, { mode: deps.config.mode });
  if (request.method !== "POST") {
    return json(
      405,
      { error: "This takes GET and POST only." },
      { allow: "GET, POST" },
    );
  }
  const text = await readLimited(request, deps.config.bodyBytes);
  if (text === null) return refuse(413, "That request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuse(400, "The body is not JSON.");
  }
  const read = readTurn(body, deps.config);
  if ("problem" in read) return refuse(400, read.problem);
  return new Response(stream(read, request, deps), {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      ...HEADERS,
    },
  });
}
