// Stands in for Cloudflare's runtime module in the tests, which run in
// Node. vitest.config.ts points "cloudflare:workers" here. The real class
// keeps ctx and env the same way.

import type { DurableObjectState } from "cloudflare:workers";

export abstract class DurableObject<Env = unknown> {
  protected ctx: DurableObjectState;
  protected env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
