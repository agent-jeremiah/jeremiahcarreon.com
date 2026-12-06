// Checklists a developer can follow. Four are titled with the words of
// the summary on jeremiahcarreon.com. Three hold his approved service
// defaults from docs/service-defaults.md, by number.
//
// Every item names where it comes from. An item that is only a reading
// of his views, and not his words or an approved default, ends with
// "Suggestion. Waits on Jeremiah". He has not seen those yet.
//
// The text speaks about him, never as him.

type Source =
  | { summary: true }
  | { skills: true }
  | { default: number }
  | { leftOut: string }
  | { suggestion: true };

interface Item {
  text: string;
  from: Source;
}

export interface Checklist {
  id: string;
  title: string;
  /** One line on where the title and the items come from. */
  about: string;
  items: Item[];
}

const d = (n: number, text: string): Item => ({ text, from: { default: n } });
const s = (text: string): Item => ({ text, from: { suggestion: true } });

const FROM_SUMMARY =
  "The title is a line from Jeremiah's summary on jeremiahcarreon.com. The steps under it are a practical reading of that line.";
const FROM_DEFAULTS =
  "Jeremiah's approved service defaults, from docs/service-defaults.md in the site's repo, quoted by number.";

export const CHECKLISTS: Checklist[] = [
  {
    id: "idempotent-integrations",
    title: "Idempotent integrations",
    about: FROM_SUMMARY,
    items: [
      {
        text: "Integrations that move money, such as payments, accounting sync, and an API with idempotent writes.",
        from: { skills: true },
      },
      d(
        13,
        "Require an Idempotency-Key header on every write. The same key with the same body returns the first response again. The same key with a different body is refused.",
      ),
      d(
        13,
        "Save the key and the write as one step. In Postgres that is one transaction.",
      ),
      d(
        13,
        "Prove it with a replay test, including two copies of one request arriving at once.",
      ),
      d(
        9,
        "Put a timeout on everything that waits: the request, each database statement, and each call to another system.",
      ),
      s(
        "When the other system takes a key of its own, send one made from your own record's ID, so a retry from your side is the same request on theirs.",
      ),
      s(
        "Save the other system's ID for each thing sent, and check it before sending again.",
      ),
      s(
        "Retry only what is safe to retry, with backoff and a cap. Send the rest to a person.",
      ),
    ],
  },
  {
    id: "ledgers",
    title: "Ledgers that never rewrite history",
    about: FROM_SUMMARY,
    items: [
      s("Write each change as a new row. Never update or delete a ledger row."),
      s(
        "Fix a mistake with a new row that reverses it, and another that sets it right. Link both to the row they fix.",
      ),
      s(
        "Take UPDATE and DELETE away from the app's database role on ledger tables, so the database holds the rule and not only the code.",
      ),
      s(
        "Work out balances and counts from the rows. A stored total must be one that can be rebuilt from them at any time.",
      ),
      s(
        "Give each row who or what wrote it, when, and the request ID it came from.",
      ),
      d(
        16,
        "Keep the schema in plain SQL migrations, applied before the new version starts.",
      ),
    ],
  },
  {
    id: "platform-permissions",
    title: "Permissions enforced by the platform rather than the prompt",
    about: FROM_SUMMARY,
    items: [
      d(
        14,
        "Check an API key on every endpoint except the two health checks. Store only a hash of each key.",
      ),
      d(
        21,
        "Commit an example env file that documents every setting. The real one stays out of git.",
      ),
      d(30, "Deploy with GitHub OIDC. Store no cloud keys in GitHub."),
      s(
        "Give an AI agent tools, not raw access. Each tool checks the caller's rights in code before it acts.",
      ),
      s(
        "Give the agent's account only the rights its tools need. Read-only where it only reads.",
      ),
      s(
        "Never count on the prompt to stop an action. If the agent must not refund, it has no refund tool, or the tool waits for a person.",
      ),
      s(
        "Keep keys, and customer or patient data the task does not need, out of the model's context.",
      ),
    ],
  },
  {
    id: "ai-autonomy",
    title: "AI that earns autonomy through measurement and human review",
    about: FROM_SUMMARY,
    items: [
      {
        text: "Production AI agents with human review.",
        from: { skills: true },
      },
      s("Start with a person approving every action the agent proposes."),
      s(
        "Record each proposal, the person's decision, and any edit, so agreement can be measured.",
      ),
      s(
        "Keep a test set of invented cases with the expected outcome. Run it on every change to the prompt or the model.",
      ),
      s(
        "Let the agent act alone on one kind of action at a time, and only when the measured agreement for that kind clears a bar set in advance. The bar for each job waits on Jeremiah.",
      ),
      s(
        "Anything that moves money, or can't be undone, keeps a person in the loop.",
      ),
      s(
        "A demo that uses recorded or scripted model output says so on screen.",
      ),
    ],
  },
  {
    id: "service-defaults",
    title: "What every service starts with",
    about: FROM_DEFAULTS,
    items: [
      d(
        1,
        "Tests from the first commit: a unit test, a test through HTTP, and a replay test.",
      ),
      d(
        2,
        "CI from the first commit, running the same commands a person runs.",
      ),
      d(3, "Lint and format config, enforced in CI."),
      d(
        4,
        "A committed lockfile. CI installs from it and fails if it is out of date.",
      ),
      d(
        7,
        "Config checked at startup. A missing or malformed value stops the service before it takes traffic.",
      ),
      d(
        10,
        "Errors in one JSON shape: RFC 9457 problem details, with the request ID and no stack trace.",
      ),
      d(11, "Request bodies checked against a schema before the handler runs."),
      d(12, "API docs generated from those schemas."),
      d(13, "An Idempotency-Key header, required on every write."),
      d(
        15,
        "Rate limiting on every endpoint except the health checks, answering 429 with Retry-After.",
      ),
      d(16, "PostgreSQL, with migrations as plain SQL files."),
      d(
        18,
        "A multi-stage Dockerfile. The final image has no build tools, runs as a non-root user, and pins its base image by digest.",
      ),
      d(19, "Local dev with one command, with Docker Compose."),
      d(
        20,
        "The same five make targets in every language: dev, test, lint, fmt, and build.",
      ),
      d(22, "CI actions pinned to full commit SHAs."),
      d(
        23,
        "Dependabot for packages, the base image, and CI actions, weekly and grouped.",
      ),
      d(25, "A README that gets a new person running in five minutes."),
      d(26, "A first decision record that lists these defaults and why."),
      {
        text: "No queue and no background workers until a request can't finish in time.",
        from: { leftOut: "B" },
      },
      {
        text: "No cache until there is a measured reason for a second store.",
        from: { leftOut: "E" },
      },
    ],
  },
  {
    id: "deploy-defaults",
    title: "Putting it live",
    about: FROM_DEFAULTS,
    items: [
      d(
        27,
        "Infrastructure in HCL that runs under both Terraform and OpenTofu. CI validates it with both.",
      ),
      d(
        28,
        "The cloud's simplest managed container runtime. On AWS that is Amazon ECS Express Mode. No cluster to manage until the service outgrows it.",
      ),
      d(
        29,
        "The smallest managed Postgres in the same module, with its password in the cloud's secret store.",
      ),
      d(30, "Deploys use GitHub OIDC. No cloud keys are stored in GitHub."),
      d(
        31,
        "Remote state with locking, in a bucket that one bootstrap command creates.",
      ),
      d(
        32,
        "A deploy workflow that builds the image, pushes it, and applies the module. It runs only when started by hand until that is changed.",
      ),
      d(33, "One teardown command that removes everything the module made."),
      {
        text: "No Kubernetes manifests or Helm charts while the managed runtime does the job.",
        from: { leftOut: "A" },
      },
      {
        text: "No staging environment until there are users to protect.",
        from: { leftOut: "F" },
      },
    ],
  },
  {
    id: "operate",
    title: "Running it",
    about:
      "Jeremiah's approved service defaults, by number, and a practical reading of how alerts would work.",
    items: [
      d(
        5,
        "GET /healthz says the process is up. GET /readyz says it can reach the database.",
      ),
      d(
        6,
        "One JSON log line per event, each with a request ID that goes back in the response.",
      ),
      d(
        8,
        "Graceful shutdown: on SIGTERM, finish the requests in flight within a deadline, then close the database pool.",
      ),
      d(9, "A timeout on everything that waits."),
      {
        text: "Tracing and a metrics stack come later, when there is a second service. Logs with request IDs come first.",
        from: { leftOut: "D" },
      },
      s(
        "Watch each step of the job. When one fails or gets no answer, alert a person on a channel they read, such as Slack, email, or a text.",
      ),
      s(
        "Each alert says what failed, for which record, and what to do next. No keys and no patient data in it.",
      ),
      s(
        "Send a second message when it recovers, so nobody chases a problem that is gone.",
      ),
      s(
        "Test the alert path on purpose: make a step fail in a sandbox and check that the alert arrives.",
      ),
    ],
  },
];

function sourceOf(from: Source): string {
  if ("summary" in from) return "his summary";
  if ("skills" in from) return "his top skills";
  if ("default" in from) return `approved default ${String(from.default)}`;
  if ("leftOut" in from) return `approved default, left out ${from.leftOut}`;
  return "Suggestion. Waits on Jeremiah";
}

/** One checklist as text: each item a box to tick, with its source. */
export function checklistText(list: Checklist): string {
  return [
    `# ${list.title}`,
    "",
    list.about,
    "",
    ...list.items.map((item) => `- [ ] ${item.text} (${sourceOf(item.from)})`),
  ].join("\n");
}

/** The list of checklists, to pick from. */
export function checklistIndex(): string {
  return [
    "Checklists, from Jeremiah's summary on jeremiahcarreon.com and his approved service defaults. Call get_checklist with one of these ids.",
    "",
    ...CHECKLISTS.map((list) => `- ${list.id}: ${list.title}`),
    "",
    "An item marked 'Suggestion. Waits on Jeremiah' is a practical reading of his views that he has not confirmed yet.",
  ].join("\n");
}

export const findChecklist = (id: string): Checklist | undefined =>
  CHECKLISTS.find((list) => list.id === id);
