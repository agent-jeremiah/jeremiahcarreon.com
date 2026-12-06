// The bindings the chat Worker is given, written by hand so the package
// needs no types package. Each matches Cloudflare's own shape for the
// calls made here and nothing more. The Durable Object's own types are in
// cloudflare-workers.d.ts.

/** A binding to a Durable Object class. Its stubs answer by RPC. */
export interface DurableObjectNamespace<Stub> {
  idFromName(name: string): unknown;
  get(id: unknown): Stub;
}

/** A service binding to another Worker. */
export interface Fetcher {
  fetch(request: Request): Promise<Response>;
}
