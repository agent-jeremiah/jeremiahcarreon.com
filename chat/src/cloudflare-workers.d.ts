// What the chat takes from Cloudflare's runtime module: the class a Durable
// Object extends to answer by RPC, and the shape of its storage. Written
// by hand, with Cloudflare's own shapes for the calls made here and
// nothing more, so the package needs no types package. The tests swap in
// test-fixtures/cloudflare-workers.ts.

declare module "cloudflare:workers" {
  /** A Durable Object's storage, as ctx.storage gives it. */
  export interface DurableObjectStorage {
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    delete(keys: string[]): Promise<number>;
    list<T>(options: { prefix: string }): Promise<Map<string, T>>;
    getAlarm(): Promise<number | null>;
    setAlarm(time: number): Promise<void>;
  }

  /** What a Durable Object is given as ctx. */
  export interface DurableObjectState {
    storage: DurableObjectStorage;
  }

  export abstract class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}
