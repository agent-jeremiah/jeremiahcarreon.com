import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { afterEach, describe, expect, test } from "vitest";
import { requestBytesWithin, requestWithin } from "./request.ts";

// The check that asks GitHub hands each request to one small function.
// These tests run that function for real, against a server that the test
// starts on this machine. Nothing here leaves the machine.
//
// signing-key.test.ts says what the check does with an answer, and with
// no answer. These tests say what a real connection hands it: an answer
// as it came, or a plain reason why none came.

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

let server: Server | undefined;

/** Starts a server on this machine and gives the address it listens at. */
function serve(handler: Handler): Promise<string> {
  return new Promise((resolve) => {
    const started = createServer(handler);
    server = started;
    started.listen(0, "127.0.0.1", () => {
      const address = started.address();
      const port =
        typeof address === "object" && address !== null ? address.port : 0;
      resolve(`http://127.0.0.1:${String(port)}`);
    });
  });
}

/** Stops the server, even if a request is still open. */
function stop(): Promise<void> {
  return new Promise((resolve) => {
    const running = server;
    server = undefined;
    if (running === undefined) {
      resolve();
      return;
    }
    running.closeAllConnections();
    running.close(() => {
      resolve();
    });
  });
}

afterEach(stop);

/** The message a request fails with. */
async function failure(request: Promise<unknown>): Promise<string> {
  try {
    await request;
  } catch (error) {
    return error instanceof Error
      ? error.message
      : `It failed with something that is not an error: ${String(error)}`;
  }
  return "It did not fail.";
}

// Long enough that a server on this machine always answers in time.
const get = requestWithin(5000);

describe("a request that gets an answer", () => {
  test("gives the status and the body, as they came", async () => {
    const base = await serve((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end('[{"id":1,"key":"a key"}]');
    });
    expect(await get(`${base}/keys`, {})).toEqual({
      status: 200,
      body: '[{"id":1,"key":"a key"}]',
    });
  });

  test("asks the address it was given, once, with the headers it was given", async () => {
    const asked: {
      method: string | undefined;
      url: string | undefined;
      headers: IncomingMessage["headers"];
    }[] = [];
    const base = await serve((request, response) => {
      asked.push({
        method: request.method,
        url: request.url,
        headers: request.headers,
      });
      response.end("[]");
    });
    await get(`${base}/users/someone/ssh_signing_keys?per_page=100`, {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: "Bearer a-token-for-tests",
    });
    expect(asked.length).toBe(1);
    expect(asked[0]?.method).toBe("GET");
    expect(asked[0]?.url).toBe("/users/someone/ssh_signing_keys?per_page=100");
    expect(asked[0]?.headers.accept).toBe("application/vnd.github+json");
    expect(asked[0]?.headers["x-github-api-version"]).toBe("2022-11-28");
    expect(asked[0]?.headers.authorization).toBe("Bearer a-token-for-tests");
  });

  test("given no token, it sends none of its own", async () => {
    const asked: IncomingMessage["headers"][] = [];
    const base = await serve((request, response) => {
      asked.push(request.headers);
      response.end("[]");
    });
    await get(`${base}/`, { Accept: "application/vnd.github+json" });
    expect(asked.length).toBe(1);
    expect(asked[0]?.authorization).toBeUndefined();
    expect(asked[0]?.cookie).toBeUndefined();
  });

  test.each([403, 404, 429, 500, 503])(
    "an answer with status %i comes back as it is, so the check can report it",
    async (code) => {
      const base = await serve((_request, response) => {
        response.writeHead(code, { "Content-Type": "application/json" });
        response.end('{"message":"An answer that is not a list."}');
      });
      expect(await get(`${base}/`, {})).toEqual({
        status: code,
        body: '{"message":"An answer that is not a list."}',
      });
    },
  );

  test("a redirect comes back as it is, and the other address is never asked", async () => {
    const asked: (string | undefined)[] = [];
    const base = await serve((request, response) => {
      asked.push(request.url);
      if (request.url === "/moved") {
        response.writeHead(302, { Location: "/elsewhere" });
        response.end();
      } else {
        // What a request that followed the redirect would get.
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end("[]");
      }
    });
    const answer = await get(`${base}/moved`, {});
    expect(answer.status).toBe(302);
    expect(asked).toEqual(["/moved"]);
  });
});

describe("a request that gets no answer", () => {
  const quick = requestWithin(300);
  const tooSlow = "It took longer than 0.3 seconds.";

  test("gives up when nothing comes back within the limit", async () => {
    const base = await serve(() => {
      // The server takes the request and never answers.
    });
    expect(await failure(quick(`${base}/`, {}))).toBe(tooSlow);
  });

  test("gives up when an answer starts and then stalls", async () => {
    const base = await serve((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.write("[");
      // The rest never comes.
    });
    expect(await failure(quick(`${base}/`, {}))).toBe(tooSlow);
  });

  test("says why when nothing listens at the address", async () => {
    const base = await serve(() => undefined);
    await stop();
    expect(await failure(get(`${base}/`, {}))).toBe(
      `connect ECONNREFUSED ${base.replace("http://", "")}`,
    );
  });

  test("says why when a name may lead to two addresses and nothing listens at either", async () => {
    // On most machines localhost is both 127.0.0.1 and ::1.
    const base = await serve(() => undefined);
    await stop();
    const port = base.split(":").at(-1) ?? "";
    expect(await failure(get(`http://localhost:${port}/`, {}))).toMatch(
      /^connect ECONNREFUSED (127\.0\.0\.1|::1):\d+$/,
    );
  });
});

// The check of the live files compares the hash of each answer, so it
// needs the bytes as they came. A font or a picture is not text.
describe("a request for bytes", () => {
  const getBytes = requestBytesWithin(5000);

  test("gives the body byte for byte, also when it is not text", async () => {
    const every = Buffer.from(Array.from({ length: 256 }, (_, at) => at));
    const base = await serve((_request, response) => {
      response.writeHead(200, { "Content-Type": "font/woff2" });
      response.end(every);
    });
    const answer = await getBytes(`${base}/a.woff2`, {});
    expect(answer.status).toBe(200);
    expect(Buffer.from(answer.body).equals(every)).toBe(true);
  });

  test("asks the address it was given, once, with the headers it was given", async () => {
    const asked: [string | undefined, string | undefined][] = [];
    const base = await serve((request, response) => {
      asked.push([request.url, request.headers["x-version"]?.toString()]);
      response.writeHead(200);
      response.end("ok");
    });
    await getBytes(`${base}/short`, { "X-Version": 'a-site="1234"' });
    expect(asked).toEqual([["/short", 'a-site="1234"']]);
  });

  test("a redirect comes back as it is, and the other address is never asked", async () => {
    const asked: (string | undefined)[] = [];
    const base = await serve((request, response) => {
      asked.push(request.url);
      if (request.url === "/short/") {
        response.writeHead(307, { Location: "/short" });
        response.end();
      } else {
        response.writeHead(200);
        response.end("The page.");
      }
    });
    const answer = await getBytes(`${base}/short/`, {});
    expect(answer.status).toBe(307);
    expect(asked).toEqual(["/short/"]);
  });

  test("gives up when nothing comes back within the limit, and says so plainly", async () => {
    const base = await serve(() => {
      // The server takes the request and never answers.
    });
    expect(await failure(requestBytesWithin(300)(`${base}/`, {}))).toBe(
      "It took longer than 0.3 seconds.",
    );
  });

  test("says why when nothing listens at the address", async () => {
    const base = await serve(() => undefined);
    await stop();
    expect(await failure(getBytes(`${base}/`, {}))).toBe(
      `connect ECONNREFUSED ${base.replace("http://", "")}`,
    );
  });
});
