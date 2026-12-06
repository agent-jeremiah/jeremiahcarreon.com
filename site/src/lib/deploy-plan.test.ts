import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { deployPlan, LIGHTS, type Resources } from "./deploy-plan";

// The Deploy tab draws what the sample's Terraform makes: each kind of
// thing once, and the lines between them. It reads resources.json, the
// list the Terraform's own check keeps true.

const real = JSON.parse(
  readFileSync(
    join(
      process.cwd(),
      "..",
      "samples",
      "laravel-php",
      "deploy",
      "aws",
      "resources.json",
    ),
    "utf8",
  ),
) as Resources;

const one = (address: string, group: string) => ({
  address,
  group,
  words: "",
  count: 1,
  when: "always",
  file: "x.tf",
});

describe("the deploy plan, from the sample's resources", () => {
  test("draws the eight kinds of thing, once each, in order", () => {
    expect(deployPlan(real).parts.map((part) => part.id)).toEqual([
      "web",
      "worker",
      "queue",
      "database",
      "secrets",
      "logs",
      "alarm",
      "topic",
    ]);
  });

  test("names the Terraform addresses behind each part", () => {
    const parts = Object.fromEntries(
      deployPlan(real).parts.map((part) => [part.id, part.addresses]),
    );
    expect(parts.web).toEqual(["aws_ecs_express_gateway_service.web"]);
    expect(parts.worker).toEqual(["aws_ecs_service.worker"]);
    expect(parts.database).toEqual(["aws_db_instance.main"]);
    expect(parts.secrets).toEqual([
      "aws_secretsmanager_secret.app_key",
      "aws_secretsmanager_secret.ehr_api_key",
    ]);
    expect(parts.logs).toEqual(["aws_cloudwatch_log_group.app"]);
    expect(parts.alarm).toEqual([
      "aws_cloudwatch_log_metric_filter.failed_jobs",
      "aws_cloudwatch_metric_alarm.failed_jobs",
    ]);
    expect(parts.topic).toEqual(["aws_sns_topic.alerts"]);
  });

  test("draws the queue inside the database, since the queue is a table there", () => {
    const queue = deployPlan(real).parts.find((part) => part.id === "queue");
    expect(queue?.inside).toBe("database");
    expect(queue?.addresses).toEqual(["aws_db_instance.main"]);
  });

  test("draws the lines the Terraform sets up, and only between parts it makes", () => {
    expect(deployPlan(real).lines).toEqual([
      ["web", "database"],
      ["worker", "queue"],
      ["web", "secrets"],
      ["worker", "secrets"],
      ["web", "logs"],
      ["worker", "logs"],
      ["logs", "alarm"],
      ["alarm", "topic"],
    ]);
    const noAlerts = {
      ...real,
      resources: real.resources.filter((one) => one.group !== "alerts"),
    };
    const plan = deployPlan(noAlerts);
    expect(plan.parts.map((part) => part.id)).not.toContain("alarm");
    expect(plan.lines.flat()).not.toContain("alarm");
  });

  test("leaves out a kind the Terraform does not make", () => {
    const small: Resources = {
      module: "x",
      resources: [one("aws_db_instance.main", "database")],
    };
    expect(deployPlan(small).parts.map((part) => part.id)).toEqual([
      "queue",
      "database",
    ]);
    expect(deployPlan(small).lines).toEqual([]);
  });
});

describe("what lights at each beat", () => {
  test("the request lights the web service, the retry the queue and the worker, the alert the alarm and the topic", () => {
    expect(LIGHTS.request).toEqual(["web"]);
    expect(LIGHTS.retry).toEqual(["queue", "worker"]);
    expect(LIGHTS.alert).toEqual(["alarm", "topic"]);
  });
});
