// An MCP server over Streamable HTTP, with no session, no login, and no
// storage. One POST holds one JSON-RPC message, and the answer is one
// JSON object. Nothing a caller sends is kept.
//
// It speaks the protocol versions that start with an initialize
// handshake. The spec of 2026-07-28 says a client that also knows those
// falls back to them when a request of the newer kind gets a 400 that is
// not one of the newer kind's own errors. So a version it does not speak
// gets -32600, and never -32022.

import {
  blueprintList,
  blueprintText,
  JOB_IDS,
  PARTS,
  type Part,
} from "./blueprints.ts";
import type { Bundle } from "./bundle-types.ts";
import {
  checklistIndex,
  checklistText,
  CHECKLISTS,
  findChecklist,
} from "./checklists.ts";
import { checkAnswers, stepText } from "./flow.ts";
import * as scene from "./generated/scene.js";
import { planAWorkflow, QUESTIONS } from "./plan-a-workflow.ts";
import { applyChanges, MAX_CHANGES, OPS } from "./patch.ts";
import {
  CHAT_CLIENT,
  cleanClientText,
  recordNowhere,
  safely,
  type Recorder,
  type UseEvent,
} from "./record.ts";
import { handOut } from "./samples.ts";
import { testPlan } from "./test-plan.ts";

/** A change's caption, for the page: one short line, at most this long. */
const MAX_CAPTION = 80;

export const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const PATH = "/mcp";
const REPO = "https://github.com/jeremiahcarreon/jeremiahcarreon.com";
const SITE = "https://jeremiahcarreon.com";
/**
 * The largest body it reads, in bytes. The largest call is change_scene: a
 * script as large as a link may hold, 12 KB, and up to 24 changes.
 */
const LIMIT = 32 * 1024;
const TOOL = "build_prior_authorization";
const PROMPT = "build-prior-authorization";
const WALK = "walk-a-blueprint";
/** A Worker with no samples bundled. The tests pass their own. */
const EMPTY: Bundle = { samples: [], scenes: [] };

const INSTRUCTIONS = [
  "This server walks a visitor through building their own prior authorization flow, one step at a time, with Jeremiah Carreon's defaults.",
  `Call ${TOOL} with step 1, ask the visitor each question in your own words, and call it again with the next step and the answers so far.`,
  "For a job that is not on the site, call plan_a_workflow. For any job on the site, call list_blueprints. Each blueprint has five parts: Watch, Read, Build, Deploy, and Operate. get_test_plan gives the tests to write first for a job. get_checklist gives practical checklists from Jeremiah's principles and approved defaults, and get_sample_files hands out the tested sample code and infrastructure files, exactly as CI ran them.",
  "To draw a workflow as a scene on the site, call get_scene_format, write a script in it, and call check_scene, which gives a link that plays it.",
  "Never paste a key or patient data into a call, and never ask the visitor to paste one into the chat. Keys and patient details stay in a file or a terminal on the visitor's own machine.",
].join(" ");

const TOOLS = [
  {
    name: TOOL,
    title: "Build your own prior authorization flow",
    description:
      "One step of a guided build of a prior authorization flow: which EHR, its API, a safely saved key, one test patient, earlier letters, and the size of the job. Then a plan with Jeremiah Carreon's defaults. It takes no key and no patient data.",
    inputSchema: {
      type: "object",
      properties: {
        step: {
          type: "integer",
          minimum: 1,
          maximum: 7,
          description: "Which step to show, from 1 to 7.",
        },
        answers: {
          type: "object",
          description: "The visitor's answers so far. Short choices only.",
          properties: {
            ehr: {
              type: "string",
              maxLength: 40,
              description: "The EHR's name, in plain words.",
            },
            has_api: { type: "string", enum: ["yes", "no", "not sure"] },
            key_saved: {
              type: "string",
              enum: ["yes", "no"],
              description:
                "Whether the visitor saved their API credential on their own machine.",
            },
            test_patient_ready: { type: "string", enum: ["yes", "no"] },
            earlier_letters: { type: "string", enum: ["yes", "no"] },
            size: { type: "string", enum: ["small", "large"] },
          },
          additionalProperties: false,
        },
      },
      required: ["step"],
      additionalProperties: false,
    },
  },
  {
    name: "list_blueprints",
    title: "List the blueprints",
    description:
      "Lists every job on jeremiahcarreon.com as a blueprint in five parts: Watch, Read, Build, Deploy, and Operate, and says which parts are ready.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_blueprint",
    title: "Walk through one blueprint",
    description:
      "One blueprint, part by part, or one part of it. Build walks an agent through building the job. Deploy and Operate hold the approved defaults and the tested infrastructure files.",
    inputSchema: {
      type: "object",
      properties: {
        blueprint: {
          type: "string",
          enum: JOB_IDS,
          description: "The job's id, from list_blueprints.",
        },
        part: {
          type: "string",
          enum: [...PARTS],
          description: "One part. Leave it out for all five.",
        },
      },
      required: ["blueprint"],
      additionalProperties: false,
    },
  },
  {
    name: "get_checklist",
    title: "Get a checklist",
    description:
      "Practical engineering checklists from Jeremiah Carreon's principles and approved service defaults. Each item names its source. Call it with nothing to list them.",
    inputSchema: {
      type: "object",
      properties: {
        checklist: {
          type: "string",
          enum: CHECKLISTS.map((list) => list.id),
          description: "Which checklist. Leave it out to list them.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_test_plan",
    title: "Get the tests to write first",
    description:
      "The tests to write before any code for one job: the normal run, and one for each trouble (the other system is down, sent twice, the wrong person, a field is missing). Each is named, says what it sets up, and says what must be true. Write them in the project's own stack.",
    inputSchema: {
      type: "object",
      properties: {
        blueprint: {
          type: "string",
          enum: JOB_IDS,
          description: "The job's id, from list_blueprints.",
        },
      },
      required: ["blueprint"],
      additionalProperties: false,
    },
  },
  {
    name: "plan_a_workflow",
    title: "Plan a workflow that is not one of the nine",
    description:
      "For a job that is not on the site. Gives the questions to ask, in order, the nearest of the nine blueprints once the answers point to one, and the four troubles as questions. Call it again with every answer so far. It keeps nothing. Answers are short choices only.",
    inputSchema: {
      type: "object",
      properties: {
        answers: {
          type: "object",
          description: "The visitor's answers so far. Short choices only.",
          properties: Object.fromEntries(
            QUESTIONS.map((question) => [
              question.key,
              { type: "string", enum: Object.keys(question.choices) },
            ]),
          ),
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_sample_files",
    title: "Get the tested sample files",
    description:
      "Hands out a tested sample's code and infrastructure files, exactly as CI ran them, with a SHA-256 for each. Call it with nothing to list the samples, with sample to list its files, then with path for one file or all for every file.",
    inputSchema: {
      type: "object",
      properties: {
        sample: {
          type: "string",
          maxLength: 60,
          description: "A sample's name, from this tool's list.",
        },
        path: {
          type: "string",
          maxLength: 300,
          description: "A file the sample lists.",
        },
        all: { type: "boolean", description: "Every file in the sample." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_scene_format",
    title: "Get the scene format",
    description:
      "The script format for an animated scene, as a JSON Schema, with the kits of drawn objects, kinds of job, and verbs, and one small worked example. A script says who is on stage and what happens, and the site's stage does the motion. Use it to draw a workflow of your own, then call check_scene.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "check_scene",
    title: "Check a scene",
    description:
      "Checks a scene's script against the format, and plays it on the stage's own engine. Gives every problem by where it is, or a link to the site with the script carried after the #. Sample data only: a script that looks like it holds a key, a patient's details, or an address is refused.",
    inputSchema: {
      type: "object",
      properties: {
        script: {
          type: "object",
          description: "A script in the format get_scene_format gives.",
        },
      },
      required: ["script"],
      additionalProperties: false,
    },
  },
  {
    name: "change_scene",
    title: "Change a scene",
    description:
      "Changes a scene's script by JSON Patch operations (add, remove, replace, or move), then checks it as check_scene does. Gives the changed script back with its link, or the problems and no script. Send only what changes. It keeps nothing: the script rides with each call.",
    inputSchema: {
      type: "object",
      properties: {
        script: {
          type: "object",
          description:
            "The script as it is now, in the format get_scene_format gives.",
        },
        caption: {
          type: "string",
          maxLength: MAX_CAPTION,
          description:
            "One short line that says what changed, in the visitor's own words, such as: Added: a manager looks at orders over 500 dollars. A page that shows the change uses it as the caption. The server keeps nothing.",
        },
        changes: {
          type: "array",
          description: `JSON Patch operations, applied in order, all or none. At most ${String(MAX_CHANGES)}.`,
          minItems: 1,
          maxItems: MAX_CHANGES,
          items: {
            type: "object",
            required: ["op", "path"],
            properties: {
              op: { type: "string", enum: [...OPS] },
              path: {
                type: "string",
                maxLength: 200,
                description:
                  "A JSON Pointer into the script, such as /beats/2/caption. - is the end of a list.",
              },
              from: {
                type: "string",
                maxLength: 200,
                description: "For move: where the value comes from.",
              },
              value: { description: "For add and replace: the new value." },
            },
            additionalProperties: false,
          },
        },
      },
      required: ["script", "changes"],
      additionalProperties: false,
    },
  },
  {
    name: "about_this_server",
    title: "About this server",
    description:
      "What this server is: the commit it was built from, when, the protocol versions it speaks, its tools, and where its code is. So an agent or a person can check what it is talking to.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
];

/** What this server is, for an agent or a person to check. */
function about(bundle: Bundle): string {
  const commit = bundle.build?.commit ?? null;
  const exact = commit === null ? null : commit.slice(0, 40);
  return [
    "jeremiahcarreon.com's MCP server, for building the jobs on Jeremiah Carreon's site.",
    "",
    `Commit: ${commit ?? "not recorded by this build"}`,
    `Built: ${bundle.build?.builtAt ?? "not recorded by this build"}`,
    `Protocol versions: ${VERSIONS.join(", ")}`,
    `Code: ${REPO}/tree/${exact ?? "main"}/mcp`,
    "",
    "Tools:",
    ...TOOLS.map((tool) => `- ${tool.name}: ${tool.title}.`),
    "",
    "It has no login and no session. It keeps nothing, logs nothing, and binds no storage. It takes no key and no patient data. It runs on Cloudflare's free plan.",
  ].join("\n");
}

const PROMPTS = [
  {
    name: PROMPT,
    title: "Build your own prior authorization flow",
    description: "Starts the guided build at step 1.",
  },
  {
    name: WALK,
    title: "Walk through a blueprint",
    description:
      "Walks through one job's blueprint, part by part: Watch, Read, Build, Deploy, and Operate.",
    arguments: [
      {
        name: "blueprint",
        description: `The job's id: ${JOB_IDS.join(", ")}.`,
        required: true,
      },
    ],
  },
];

const HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

type Id = string | number | null;

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...HEADERS },
  });
}

const ok = (id: Id, result: unknown) =>
  reply(200, { jsonrpc: "2.0", id, result });

const fail = (status: number, id: Id, code: number, message: string) =>
  reply(status, { jsonrpc: "2.0", id, error: { code, message } });

function plain(
  status: number,
  text: string,
  more: Record<string, string> = {},
) {
  return new Response(text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...HEADERS,
      ...more,
    },
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const texts = (id: Id, parts: string[], isError = false) =>
  ok(id, {
    content: parts.map((text) => ({ type: "text", text })),
    isError,
  });

const BLUEPRINT_REFUSED =
  "This tool takes blueprint, one of the ids list_blueprints gives, and part: watch, read, build, deploy, or operate.";
const CHECKLIST_REFUSED =
  "This tool takes checklist, one of the ids it lists when called with nothing.";
const NOTHING_REFUSED = "This tool takes no arguments.";
const SCENE_REFUSED =
  "This tool takes script, one object in the format get_scene_format gives.";
const CHANGE_REFUSED = `This tool takes script and changes: the script, as get_scene_format gives it, and a list of 1 to ${String(MAX_CHANGES)} JSON Patch operations, each add, remove, replace, or move.`;
const CAPTION_REFUSED = `The caption is one line of words, at most ${String(MAX_CAPTION)} characters, in the visitor's own words. Leave it out if there is none.`;
const CAPTION_HELD =
  "The caption holds words that look like a key, a patient's details, or an address. Nothing in it is said back. Use sample data only.";
const SCENE_FORMAT = [
  "The script format for a scene as a JSON Schema, then the kits, then a worked example, each as JSON.",
  "A script says who is on stage and what happens. The cast is a list of stations, left to right, each played by a kit object. Each beat has a caption, the station it happens at, and one verb. The stage turns each verb into motion. Troubles are runs where something goes wrong. A script has no poses and no pixels.",
  "A script draws from the shared kit, and from at most one job's kit, which it names in kit. That kit's objects, kinds of job, and verbs join the shared ones. Each verb's line says which beat fields it reads. Each object may stand once in a scene.",
  "Use sample data only, never a key or a patient's details. Then call check_scene with the script.",
].join(" ");

const onlyKeys = (args: Record<string, unknown>, keys: string[]) =>
  Object.keys(args).every((key) => keys.includes(key));

/** One call to a tool, answered. Nothing a caller sends is said back. */
function callTool(
  id: Id,
  name: unknown,
  input: unknown,
  bundle: Bundle,
): Response {
  const args = input ?? {};
  switch (name) {
    case TOOL: {
      const checked = checkAnswers(args);
      return texts(
        id,
        [checked.ok ? stepText(checked.step, checked.answers) : checked.reason],
        !checked.ok,
      );
    }
    case "list_blueprints":
      if (!isRecord(args) || !onlyKeys(args, [])) {
        return texts(id, [NOTHING_REFUSED], true);
      }
      return texts(id, [blueprintList(bundle)]);
    case "get_blueprint": {
      if (!isRecord(args) || !onlyKeys(args, ["blueprint", "part"])) {
        return texts(id, [BLUEPRINT_REFUSED], true);
      }
      const { blueprint, part } = args;
      if (typeof blueprint !== "string" || !JOB_IDS.includes(blueprint)) {
        return texts(id, [BLUEPRINT_REFUSED], true);
      }
      if (part !== undefined && !(PARTS as readonly unknown[]).includes(part)) {
        return texts(id, [BLUEPRINT_REFUSED], true);
      }
      return texts(id, [
        blueprintText(blueprint, part as Part | undefined, bundle),
      ]);
    }
    case "get_checklist": {
      if (!isRecord(args) || !onlyKeys(args, ["checklist"])) {
        return texts(id, [CHECKLIST_REFUSED], true);
      }
      if (args.checklist === undefined) return texts(id, [checklistIndex()]);
      const list =
        typeof args.checklist === "string"
          ? findChecklist(args.checklist)
          : undefined;
      if (list === undefined) return texts(id, [CHECKLIST_REFUSED], true);
      return texts(id, [checklistText(list)]);
    }
    case "get_test_plan": {
      if (
        !isRecord(args) ||
        !onlyKeys(args, ["blueprint"]) ||
        typeof args.blueprint !== "string" ||
        !JOB_IDS.includes(args.blueprint)
      ) {
        return texts(id, [BLUEPRINT_REFUSED], true);
      }
      return texts(id, [testPlan(args.blueprint)]);
    }
    case "plan_a_workflow": {
      const planned = planAWorkflow(args);
      return planned.ok
        ? texts(id, [planned.text])
        : texts(id, [planned.reason], true);
    }
    case "get_scene_format":
      if (!isRecord(args) || !onlyKeys(args, [])) {
        return texts(id, [NOTHING_REFUSED], true);
      }
      return texts(id, [
        SCENE_FORMAT,
        JSON.stringify(scene.SCRIPT_SCHEMA, null, 2),
        JSON.stringify(scene.KITS, null, 2),
        JSON.stringify(scene.EXAMPLE_SCRIPT, null, 2),
      ]);
    case "check_scene": {
      if (
        !isRecord(args) ||
        !onlyKeys(args, ["script"]) ||
        !isRecord(args.script)
      ) {
        return texts(id, [SCENE_REFUSED], true);
      }
      const checked = scene.checkScript(args.script, { forLink: true });
      if (!checked.ok) {
        return texts(
          id,
          [
            checked.refused === true
              ? checked.problems.join("\n")
              : [
                  "The script has these problems:",
                  ...checked.problems.map((one) => `- ${one}`),
                ].join("\n"),
          ],
          true,
        );
      }
      return texts(id, [
        `The script is good. Play it here: ${scene.playerLink(args.script)}`,
      ]);
    }
    case "change_scene": {
      if (
        !isRecord(args) ||
        !onlyKeys(args, ["script", "changes", "caption"]) ||
        !isRecord(args.script) ||
        !Array.isArray(args.changes) ||
        args.changes.length === 0 ||
        args.changes.length > MAX_CHANGES
      ) {
        return texts(id, [CHANGE_REFUSED], true);
      }
      const { caption } = args;
      if (
        caption !== undefined &&
        (typeof caption !== "string" ||
          caption.trim() === "" ||
          caption.length > MAX_CAPTION)
      ) {
        return texts(id, [CAPTION_REFUSED], true);
      }
      if (scene.holdsRefusedWords(caption)) {
        return texts(id, [CAPTION_HELD], true);
      }
      const applied = applyChanges(args.script, args.changes as unknown[]);
      if (!applied.ok) {
        return texts(
          id,
          [
            `The script is unchanged. The changes have a problem:\n- ${applied.problem}`,
          ],
          true,
        );
      }
      const checked = scene.checkScript(applied.script, { forLink: true });
      if (!checked.ok) {
        return texts(
          id,
          [
            checked.refused === true
              ? checked.problems.join("\n")
              : [
                  "The script is unchanged. With these changes it has these problems:",
                  ...checked.problems.map((one) => `- ${one}`),
                ].join("\n"),
          ],
          true,
        );
      }
      const count = args.changes.length;
      return texts(id, [
        `The script is good, with ${String(count)} ${count === 1 ? "change" : "changes"}. Play it here: ${scene.playerLink(applied.script)}`,
        JSON.stringify(applied.script),
      ]);
    }
    case "about_this_server":
      if (!isRecord(args) || !onlyKeys(args, [])) {
        return texts(id, [NOTHING_REFUSED], true);
      }
      return texts(id, [about(bundle)]);
    case "get_sample_files": {
      const handed = handOut(bundle, args);
      return handed.ok
        ? texts(id, handed.texts)
        : texts(id, [handed.reason], true);
    }
    default:
      return fail(
        200,
        id,
        -32602,
        "This server has no tool by that name. Call tools/list.",
      );
  }
}

/** One JSON-RPC request, answered. */
function answer(
  id: Id,
  method: string,
  params: Record<string, unknown>,
  bundle: Bundle,
): Response {
  switch (method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const version =
        typeof asked === "string" && VERSIONS.includes(asked)
          ? asked
          : VERSIONS[0];
      return ok(id, {
        protocolVersion: version,
        capabilities: { tools: {}, prompts: {} },
        serverInfo: {
          name: "jeremiahcarreon.com",
          title: "Build your own, from jeremiahcarreon.com",
          version: "1.0.0",
        },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "tools/call":
      return callTool(id, params.name, params.arguments, bundle);
    case "prompts/list":
      return ok(id, { prompts: PROMPTS });
    case "prompts/get": {
      if (params.name === WALK) {
        const given = isRecord(params.arguments)
          ? params.arguments.blueprint
          : undefined;
        if (typeof given !== "string" || !JOB_IDS.includes(given)) {
          return fail(
            200,
            id,
            -32602,
            `Give blueprint, one of: ${JOB_IDS.join(", ")}.`,
          );
        }
        return ok(id, {
          description: PROMPTS[1]?.description,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Walk the visitor through the ${given} blueprint. Call get_blueprint with blueprint "${given}", then take the five parts in turn: Watch, Read, Build, Deploy, and Operate. Use get_checklist and get_sample_files where a part points to them. Never ask for a key or patient data in the chat.`,
              },
            },
          ],
        });
      }
      if (params.name !== PROMPT) {
        return fail(
          200,
          id,
          -32602,
          "This server has no prompt by that name. Call prompts/list.",
        );
      }
      return ok(id, {
        description: PROMPTS[0]?.description,
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Walk the visitor through building their own prior authorization flow. Call ${TOOL} with step 1, ask each question in turn, and never ask for a key or patient data in the chat.`,
            },
          },
        ],
      });
    }
    default:
      return fail(200, id, -32601, `This server does not know ${method}.`);
  }
}

/** The Worker's whole handler. */
/** The names of the server's own tools, the only ones an event may name. */
const TOOL_NAMES = new Set(TOOLS.map((tool) => tool.name));

export async function handle(
  request: Request,
  bundle: Bundle = EMPTY,
  record: Recorder = recordNowhere,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== PATH) {
    return plain(404, `This server answers at ${PATH}.`);
  }
  // A browser page may call it only from this site.
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== SITE) {
    return plain(403, "This server does not answer pages on other sites.");
  }
  if (request.method !== "POST") {
    return plain(405, "This server takes POST only. It opens no stream.", {
      allow: "POST",
    });
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).length > LIMIT) {
    return plain(413, "That message is too large for this server.");
  }

  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return fail(400, null, -32700, "The body is not JSON.");
  }
  if (!isRecord(message) || message.jsonrpc !== "2.0") {
    return fail(400, null, -32600, "Send one JSON-RPC 2.0 message per POST.");
  }

  const { id, method } = message;
  // A notification, or a client's answer: taken, with nothing to say.
  if (!("id" in message) || typeof method !== "string") {
    return new Response(null, { status: 202, headers: HEADERS });
  }
  const theId: Id =
    typeof id === "string" || typeof id === "number" ? id : null;

  // After the handshake, the client names its version on every request.
  const version = request.headers.get("mcp-protocol-version") ?? "";
  if (
    method !== "initialize" &&
    version !== "" &&
    !VERSIONS.includes(version)
  ) {
    return fail(
      400,
      theId,
      -32600,
      `This server speaks MCP ${VERSIONS.join(", ")}. Start with initialize.`,
    );
  }

  const params = isRecord(message.params) ? message.params : {};
  // Who called: the site's chat names itself in its user-agent, since the
  // server keeps no session. Nothing else of the request is kept.
  const source: UseEvent["source"] = (
    request.headers.get("user-agent") ?? ""
  ).startsWith(CHAT_CLIENT)
    ? "chat"
    : "agent";
  if (method === "initialize") {
    const client = isRecord(params.clientInfo) ? params.clientInfo : {};
    safely(record, {
      kind: "handshake",
      source,
      outcome: "fine",
      client: {
        name: cleanClientText(client.name),
        version: cleanClientText(client.version),
      },
    });
  }
  if (method !== "tools/call") return answer(theId, method, params, bundle);

  const tool =
    typeof params.name === "string" && TOOL_NAMES.has(params.name)
      ? params.name
      : undefined;
  const event = (outcome: UseEvent["outcome"]): UseEvent =>
    tool === undefined
      ? { kind: "tool-call", source, outcome }
      : { kind: "tool-call", source, outcome, tool };
  let response: Response;
  try {
    response = answer(theId, method, params, bundle);
  } catch (error) {
    safely(record, event("failed"));
    throw error;
  }
  const body = (await response.clone().json()) as {
    result?: { isError?: boolean };
  };
  safely(
    record,
    event(
      body.result === undefined || body.result.isError === true
        ? "refused"
        : "fine",
    ),
  );
  return response;
}
