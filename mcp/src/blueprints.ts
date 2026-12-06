// Blueprints: each job on jeremiahcarreon.com, in five parts.
//
// - Watch: the scene on the site.
// - Read: the tested sample's code.
// - Build: how an agent walks a developer through building it.
// - Deploy: infrastructure as code, and the approved defaults for it.
// - Operate: health, logs, and alerts.
//
// The jobs, their order, their lines, and their "In production" marks
// come from the site's own list, site/src/data/build-items.ts, so the two
// can't differ. A job's scene counts as drawn when the site has its file.
//
// Only the prior authorization job has a build in his own words. For the
// other eight, the short description and the build steps are a
// suggestion that waits on him. The text speaks about him, never as him.

import { buildGroups, buildItems } from "../../site/src/data/build-items.ts";
import type { Bundle } from "./bundle-types.ts";
import { checklistText, findChecklist } from "./checklists.ts";
import { isDeployFile, samplesFor } from "./samples.ts";

export const PARTS = ["watch", "read", "build", "deploy", "operate"] as const;
export type Part = (typeof PARTS)[number];

const SITE = "https://jeremiahcarreon.com";
const GUIDED = "prior-authorization";
const WAITS =
  "These steps are a suggestion. Waits on Jeremiah: he has not described how he would build this job yet.";

export const JOB_IDS: string[] = buildItems.map((item) => item.id);

/** A short, generic picture of each job that has no words of his yet. */
const SHAPES: Record<string, string> = {
  "ebay-store-agent":
    "An order and a buyer's message come in. The agent looks up the order and the stock, updates the listing, and drafts the reply. When money is at stake, such as a refund, it stops and asks a person.",
  "rma-photo-review":
    "A customer uploads photos of a returned part. The agent checks them against the return rules, picks approve, deny, or ask a person, writes the note, and tells the customer.",
  "sales-call-analysis":
    "A call recording becomes a transcript. The agent checks it against a checklist, writes a summary and coaching notes, and files them where the team works.",
  "rest-apis":
    "A storefront sends an order. The API checks its shape, sees the same order sent twice and answers once, writes it to the ERP, and sends word on.",
  monitoring:
    "A service sends its logs and measures to a dashboard. One goes past its limit, an alert goes out, someone takes it, and it clears.",
  "inventory-sync":
    "A sale on one marketplace lowers the count once, in one place, and the new count goes out to every other channel. When a channel is down, its update waits and is tried again.",
  "sql-reporting":
    "Someone asks a business question. A query runs, a table comes back, it becomes a chart, and a report goes out on a schedule.",
  "data-warehouse-chat-bot":
    "Data moves from its sources into the warehouse and is made searchable. Someone asks the chat bot a question, and it answers with its sources.",
};

/** The checklists that fit each job best. A suggestion. */
const FITS: Record<string, string[]> = {
  "prior-authorization": ["ai-autonomy", "platform-permissions"],
  "ebay-store-agent": ["ai-autonomy", "platform-permissions", "ledgers"],
  "rma-photo-review": ["ai-autonomy", "platform-permissions"],
  "sales-call-analysis": ["ai-autonomy", "platform-permissions"],
  "rest-apis": ["idempotent-integrations", "ledgers", "platform-permissions"],
  monitoring: ["operate", "platform-permissions"],
  "inventory-sync": ["ledgers", "idempotent-integrations"],
  "sql-reporting": ["platform-permissions"],
  "data-warehouse-chat-bot": [
    "idempotent-integrations",
    "ai-autonomy",
    "platform-permissions",
  ],
};

const isAgent = (id: string) =>
  buildGroups.some(
    (group) =>
      group.name === "AI agents" && group.items.some((item) => item.id === id),
  );

const urlOf = (id: string) =>
  id === GUIDED ? `${SITE}/` : `${SITE}/job/${id}`;

function watch(id: string, bundle: Bundle): string[] {
  if (bundle.scenes.includes(id)) {
    return [
      `The scene plays at ${urlOf(id)}. It is scripted, with sample data. Press Play, step back, or jump ahead.`,
    ];
  }
  return [
    `The scene for this job is coming. ${urlOf(id)} says so until it is drawn.`,
  ];
}

function read(id: string, bundle: Bundle): string[] {
  const samples = samplesFor(bundle, id);
  if (samples.length === 0) {
    return [
      "The code for this job is coming. No tested sample is bundled for it yet.",
      "Until then, the checklists hold: call get_checklist.",
    ];
  }
  return [
    "The tested samples for this job. They are the files CI ran.",
    ...samples.map(
      (sample) =>
        `- ${sample.name}: ${sample.title}${sample.stack === null ? "" : ` (${sample.stack})`}. Call get_sample_files with sample "${sample.name}".`,
    ),
  ];
}

function build(id: string, bundle: Bundle): string[] {
  const fits = (FITS[id] ?? []).join(", ");
  const samples = samplesFor(bundle, id).map((sample) => sample.name);
  const start =
    samples.length > 0
      ? [
          `Start from the tested sample: ${samples.join(", ")}. Call get_sample_files.`,
        ]
      : [];
  if (id === GUIDED) {
    return [
      "This job has a guided build. Call build_prior_authorization with step 1. It walks the visitor through which EHR, its API, a key saved on their own machine, one test patient, earlier letters, and the size of the job. Then it gives a plan with Jeremiah's defaults.",
      ...start,
      `Checklists that fit (a suggestion, waits on Jeremiah): ${fits}, service-defaults.`,
    ];
  }
  const steps = [
    "Name each system the job touches. Get a sandbox or a test account for each, never live data.",
    "Save each key on the visitor's own machine, not into this chat: in a .env file that git ignores, or in a new terminal as an environment variable.",
    "Pick one invented test record, and keep its ID with the keys.",
    "Build the smallest path from start to end first, with a test through HTTP from the first commit.",
    "Make every write safe to send twice: get_checklist idempotent-integrations.",
    ...(isAgent(id)
      ? [
          "Put a person in front of every action the agent takes, at first: get_checklist ai-autonomy.",
        ]
      : []),
    `Read the checklists that fit: ${fits}, and service-defaults.`,
    "Then the Deploy and Operate parts of this blueprint.",
  ];
  return [
    WAITS,
    "",
    `The job, in short (a suggestion): ${SHAPES[id] ?? ""}`,
    "",
    ...start,
    ...steps.map((step, at) => `${String(at + 1)}. ${step}`),
  ];
}

function inline(id: string): string[] {
  const list = findChecklist(id);
  // Only the items: the part says where they come from.
  return list === undefined ? [] : checklistText(list).split("\n").slice(4);
}

function deploy(id: string, bundle: Bundle): string[] {
  const files = samplesFor(bundle, id).flatMap((sample) =>
    sample.files
      .filter((file) => isDeployFile(file.path))
      .map((file) => `- ${sample.name}: ${file.path}`),
  );
  const head =
    files.length > 0
      ? [
          "The infrastructure files from the tested samples. Call get_sample_files with sample and path for each.",
          ...files,
          "",
          "They follow Jeremiah's approved defaults for putting a service live, quoted by number:",
        ]
      : [
          "Infrastructure as code for this job is coming. Until a tested sample has it, these are Jeremiah's approved defaults for putting a service live, quoted by number:",
        ];
  return [...head, ...inline("deploy-defaults")];
}

const operate = (): string[] => [
  "How to run it once it is live. Jeremiah's approved defaults are quoted by number. The alert steps are a suggestion that waits on him.",
  ...inline("operate"),
];

const PART_TEXT: Record<Part, (id: string, bundle: Bundle) => string[]> = {
  watch,
  read,
  build,
  deploy,
  operate,
};

const title = (part: Part) =>
  `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`;

/** One blueprint, or one part of it, as text. */
export function blueprintText(
  id: string,
  part: Part | undefined,
  bundle: Bundle,
): string {
  const item = buildItems.find((one) => one.id === id);
  if (item === undefined) return "";
  const parts = part === undefined ? [...PARTS] : [part];
  const head = [
    `# ${item.title} (${item.id})`,
    ...(item.text === undefined ? [] : [item.text]),
    ...(item.production ? ["In production."] : []),
  ];
  const body = parts.flatMap((one) => [
    "",
    `## ${title(one)}`,
    "",
    ...PART_TEXT[one](id, bundle),
  ]);
  return [...head, ...body].join("\n");
}

/** Every blueprint, with which parts are ready. */
export function blueprintList(bundle: Bundle): string {
  const lines = buildItems.map((item) => {
    const scene = bundle.scenes.includes(item.id) ? "drawn" : "coming";
    const samples = samplesFor(bundle, item.id);
    const code = samples.length > 0 ? "tested sample" : "coming";
    const iac = samples.some((sample) =>
      sample.files.some((file) => isDeployFile(file.path)),
    )
      ? "files and defaults"
      : "defaults only";
    const guide = item.id === GUIDED ? "guided" : "suggested steps";
    return `- ${item.id}: ${item.title}.${item.production ? " In production." : ""} Watch: ${scene}. Read: ${code}. Build: ${guide}. Deploy: ${iac}. Operate: checklist.`;
  });
  return [
    "Blueprints, one for each job on jeremiahcarreon.com, in five parts: Watch (the scene on the site), Read (the tested code), Build (a walk through building it), Deploy (infrastructure as code), and Operate (health, logs, and alerts).",
    "Call get_blueprint with a blueprint id, and a part if only one is needed.",
    "",
    ...lines,
  ].join("\n");
}
