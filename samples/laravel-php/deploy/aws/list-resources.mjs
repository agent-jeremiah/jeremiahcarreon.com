// Lists what this module makes, from its own .tf files, into
// resources.json, for the site's Deploy tab to draw. Run it after a
// change to the Terraform:
//
//   node list-resources.mjs          writes resources.json
//   node list-resources.mjs --check  fails if resources.json is out of date
//
// It reads each "resource" block's type, name, and count. A type it has
// no words for stops it, so the list can't fall behind the module.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { argv, exit, stderr, stdout } from "node:process";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "resources.json");

/** Plain words for each kind of resource, and the group the site draws it in. */
const WORDS = {
  aws_vpc: ["network", "A private network"],
  aws_internet_gateway: ["network", "A way out to the internet"],
  aws_subnet: ["network", "A subnet"],
  aws_route_table: ["network", "A route table"],
  aws_route_table_association: ["network", "A subnet's route"],
  aws_security_group: ["network", "A firewall"],
  aws_vpc_security_group_egress_rule: ["network", "A firewall rule, out"],
  aws_vpc_security_group_ingress_rule: ["network", "A firewall rule, in"],
  aws_db_subnet_group: ["database", "Where the database may run"],
  aws_db_instance: ["database", "One small Postgres database"],
  aws_secretsmanager_secret: ["secrets", "A secret, filled in by hand"],
  aws_ecr_repository: ["image", "A repository for the app's image"],
  aws_cloudwatch_log_group: ["logs", "The app's logs"],
  aws_ecs_cluster: ["compute", "A container cluster"],
  aws_ecs_task_definition: ["compute", "A container's settings"],
  aws_ecs_service: ["compute", "A container that runs all the time"],
  aws_ecs_express_gateway_service: [
    "compute",
    "A web service with its own load balancer",
  ],
  aws_iam_role: ["access", "A role"],
  aws_iam_role_policy: ["access", "What a role may do"],
  aws_iam_role_policy_attachment: ["access", "What a role may do"],
  aws_sns_topic: ["alerts", "A topic for alerts"],
  aws_cloudwatch_log_metric_filter: [
    "alerts",
    "A count of failed jobs, from the logs",
  ],
  aws_cloudwatch_metric_alarm: ["alerts", "An alarm"],
};

/** Every resource block in the module's .tf files, in file and line order. */
export function listResources(folder = HERE) {
  const files = readdirSync(folder)
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const out = [];
  for (const file of files) {
    const text = readFileSync(join(folder, file), "utf8");
    const blocks = text.split(/^(?=resource\s+")/m).slice(1);
    for (const block of blocks) {
      const head = /^resource\s+"([a-z0-9_]+)"\s+"([a-z0-9_]+)"/.exec(block);
      if (head === null) continue;
      const [, type, name] = head;
      const words = WORDS[type];
      if (words === undefined) {
        throw new Error(`${file}: no words for ${type}. Add them to WORDS.`);
      }
      const count = /^\s{2}count\s*=\s*(.+)$/m.exec(block)?.[1]?.trim();
      const when =
        count === undefined
          ? "always"
          : count === "var.web ? 1 : 0"
            ? "when web is on"
            : "always";
      const how =
        count !== undefined && /^\d+$/.test(count) ? Number(count) : 1;
      out.push({
        address: `${type}.${name}`,
        group: words[0],
        words: words[1],
        count: how,
        when,
        file,
      });
    }
  }
  return out;
}

const text = `${JSON.stringify({ module: "samples/laravel-php/deploy/aws", resources: listResources() }, null, 2)}\n`;

if (argv.includes("--check")) {
  if (readFileSync(OUT, "utf8") !== text) {
    stderr.write(
      "resources.json is out of date. Run: node list-resources.mjs\n",
    );
    exit(1);
  }
  stdout.write("resources.json matches the module.\n");
} else {
  writeFileSync(OUT, text);
  stdout.write(`Wrote ${OUT}.\n`);
}
