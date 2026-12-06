// The Deploy tab's drawing, from what the sample's Terraform makes. It
// reads resources.json, the list the Terraform's own check keeps true,
// and draws each kind of thing once, with the lines between them that
// the Terraform sets up. A kind the Terraform does not make is left out.

/** One resource, as resources.json lists it. */
export interface Resource {
  address: string;
  group: string;
  words: string;
  count: number;
  when: string;
  file: string;
}

export interface Resources {
  module: string;
  resources: Resource[];
}

/** One part of the drawing, and the Terraform behind it. */
export interface DeployPart {
  id: string;
  name: string;
  /** The Terraform addresses this part stands for. */
  addresses: string[];
  /** Drawn inside another part, such as the queue in the database. */
  inside?: string;
}

interface Kind {
  id: string;
  name: string;
  match: RegExp;
  inside?: string;
}

// Each kind of thing, in the order the drawing reads them. The queue is
// a table in the database, since the sample's queue is Laravel's database
// queue. So it stands for the database's own address.
const KINDS: Kind[] = [
  {
    id: "web",
    name: "Web service",
    match: /^aws_ecs_express_gateway_service\./,
  },
  { id: "worker", name: "Worker", match: /^aws_ecs_service\./ },
  {
    id: "queue",
    name: "Queue",
    match: /^aws_db_instance\./,
    inside: "database",
  },
  { id: "database", name: "Database", match: /^aws_db_instance\./ },
  { id: "secrets", name: "Secrets", match: /^aws_secretsmanager_secret\./ },
  { id: "logs", name: "Logs", match: /^aws_cloudwatch_log_group\./ },
  {
    id: "alarm",
    name: "Alarm",
    match: /^aws_cloudwatch_(?:log_metric_filter|metric_alarm)\./,
  },
  { id: "topic", name: "Alert topic", match: /^aws_sns_topic\./ },
];

// The lines the Terraform sets up: the web service and the worker reach
// the database and its queue, read the secrets, and write the logs. The
// alarm counts failed jobs in the logs, and tells the alert topic.
const LINES: [string, string][] = [
  ["web", "database"],
  ["worker", "queue"],
  ["web", "secrets"],
  ["worker", "secrets"],
  ["web", "logs"],
  ["worker", "logs"],
  ["logs", "alarm"],
  ["alarm", "topic"],
];

/** The parts to draw, and the lines between them. */
export function deployPlan(list: Resources): {
  parts: DeployPart[];
  lines: [string, string][];
} {
  const parts: DeployPart[] = [];
  for (const kind of KINDS) {
    const addresses = list.resources
      .map((one) => one.address)
      .filter((address) => kind.match.test(address));
    if (addresses.length === 0) continue;
    parts.push({
      id: kind.id,
      name: kind.name,
      addresses,
      ...(kind.inside === undefined ? {} : { inside: kind.inside }),
    });
  }
  const has = new Set(parts.map((part) => part.id));
  return {
    parts,
    lines: LINES.filter(([a, b]) => has.has(a) && has.has(b)),
  };
}

/**
 * What each beat uses, by the mark the stage sets: a step's own name, or
 * a trouble beat's mark. The request reaches the web service. The retry
 * is the queue handing the job to the worker again. The alert is the
 * alarm and the topic.
 */
export const LIGHTS: Record<string, string[]> = {
  request: ["web"],
  retry: ["queue", "worker"],
  alert: ["alarm", "topic"],
};
