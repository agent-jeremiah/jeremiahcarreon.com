import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readWanted } from "./zone.ts";
import { runZoneCommand, type CommandInput } from "./zone-command.ts";

// zone.test.ts holds the rules. These tests run the whole command, with a
// stand-in for fetch that plays Cloudflare's API at the level of
// addresses. So the wiring is tested too: which address is asked, with
// which token, and what the command prints and ends with.

const repo = join(import.meta.dirname, "..");

// Made-up values.
const TOKEN = "made-up-token-0123456789abcdefghij";
const ZONE_ID = "0123456789abcdef0123456789abcdef";
const API = `https://api.cloudflare.com/client/v4/zones/${ZONE_ID}`;

const settingsFile = JSON.stringify({
  zone: "example.test",
  settings: [
    { id: "email_obfuscation", value: "off", why: "It rewrites addresses." },
    { id: "nel", value: { enabled: false }, why: "It names another host." },
  ],
});

/** A stand-in for Cloudflare's API, behind a stand-in for fetch. */
class Cloudflare {
  name = "example.test";
  readonly live: Record<string, unknown> = {
    email_obfuscation: "off",
    nel: { enabled: false },
  };
  /** Every request: the method, the address, the token it carried, and its body. */
  readonly asked: {
    method: string;
    url: string;
    token: string;
    body: string;
  }[] = [];
  readonly said: string[] = [];
  /** What a read of the zone itself says in its errors, to show it is hidden. */
  refusal = "";

  fetchIt = ((url: string | URL | Request, init?: RequestInit) => {
    const address =
      typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
    const method = init?.method ?? "GET";
    this.asked.push({
      method,
      url: address,
      token: new Headers(init?.headers).get("authorization") ?? "",
      body: typeof init?.body === "string" ? init.body : "",
    });
    const reply = (status: number, body: unknown) =>
      Promise.resolve(new Response(JSON.stringify(body), { status }));
    if (this.refusal !== "") {
      return reply(403, {
        success: false,
        errors: [{ code: 9109, message: this.refusal }],
      });
    }
    if (address === API) {
      return reply(200, { success: true, result: { name: this.name } });
    }
    const id = address.startsWith(`${API}/settings/`)
      ? address.slice(`${API}/settings/`.length)
      : "";
    if (!(id in this.live)) {
      return reply(400, {
        success: false,
        errors: [{ code: 1006, message: "Unrecognized zone setting name" }],
      });
    }
    if (method === "PATCH") {
      const sent = typeof init?.body === "string" ? init.body : "{}";
      this.live[id] = (JSON.parse(sent) as { value: unknown }).value;
    }
    return reply(200, {
      success: true,
      result: { id, value: this.live[id], editable: true },
    });
  }) as typeof fetch;
}

function input(
  cloudflare: Cloudflare,
  args: string[],
  more: Partial<CommandInput> = {},
): CommandInput {
  return {
    args,
    env: { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ZONE_ID: ZONE_ID },
    readFile: (path) =>
      path === join(repo, "infra", "zone", "settings.json")
        ? settingsFile
        : undefined,
    fetchIt: cloudflare.fetchIt,
    wait: () => Promise.resolve(),
    say: (line) => {
      cloudflare.said.push(line);
    },
    ...more,
  };
}

describe("the report", () => {
  test("reads the zone and each setting from Cloudflare's API, with the token, and ends with 0", async () => {
    const cloudflare = new Cloudflare();
    expect(await runZoneCommand(input(cloudflare, ["report"]))).toBe(0);
    expect(cloudflare.asked).toEqual([
      { method: "GET", url: API, token: `Bearer ${TOKEN}`, body: "" },
      {
        method: "GET",
        url: `${API}/settings/email_obfuscation`,
        token: `Bearer ${TOKEN}`,
        body: "",
      },
      {
        method: "GET",
        url: `${API}/settings/nel`,
        token: `Bearer ${TOKEN}`,
        body: "",
      },
    ]);
    expect(cloudflare.said.at(-1)).toBe("All 2 settings are as the file says.");
  });

  test("ends with 1 when a setting differs, and sends no change", async () => {
    const cloudflare = new Cloudflare();
    cloudflare.live.email_obfuscation = "on";
    expect(await runZoneCommand(input(cloudflare, ["report"]))).toBe(1);
    expect(cloudflare.asked.every((one) => one.method === "GET")).toBe(true);
  });
});

describe("the apply", () => {
  test("changes what differs, and ends with 0", async () => {
    const cloudflare = new Cloudflare();
    cloudflare.live.email_obfuscation = "on";
    expect(await runZoneCommand(input(cloudflare, ["apply"]))).toBe(0);
    expect(cloudflare.live.email_obfuscation).toBe("off");
    expect(cloudflare.asked.filter((one) => one.method === "PATCH")).toEqual([
      {
        method: "PATCH",
        url: `${API}/settings/email_obfuscation`,
        token: `Bearer ${TOKEN}`,
        body: '{"value":"off"}',
      },
    ]);
  });
});

describe("what reaches the log", () => {
  test("not the token, not the zone's ID, and no address, even when Cloudflare's own words hold them", async () => {
    const cloudflare = new Cloudflare();
    cloudflare.refusal = `Token ${TOKEN} of jane.doe@example.com may not read zone ${ZONE_ID}`;
    expect(await runZoneCommand(input(cloudflare, ["report"]))).toBe(2);
    const all = cloudflare.said.join("\n");
    expect(all).not.toContain(TOKEN);
    expect(all).not.toContain(ZONE_ID);
    expect(all).not.toContain("jane");
    expect(cloudflare.said[0]).toBe(
      "Cloudflare did not say which zone this is. It answered with the status 403: Token [the Cloudflare token] of [an email address] may not read zone [the zone ID] (code 9109).",
    );
  });
});

describe("when the job is not set up", () => {
  const notSetUp =
    "This job holds no Cloudflare token for the zone yet, so nothing was read. Add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID as secrets of this job's environment, and then run it again.";

  test.each([
    ["no token", { CLOUDFLARE_ZONE_ID: ZONE_ID }],
    [
      "an empty token, which is what a missing secret gives",
      { CLOUDFLARE_API_TOKEN: "", CLOUDFLARE_ZONE_ID: ZONE_ID },
    ],
    ["no zone ID", { CLOUDFLARE_API_TOKEN: TOKEN }],
    [
      "an empty zone ID",
      { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ZONE_ID: "" },
    ],
  ])(
    "%s: it ends with 2, says what to add, and asks Cloudflare nothing",
    async (_label, env) => {
      const cloudflare = new Cloudflare();
      expect(await runZoneCommand(input(cloudflare, ["report"], { env }))).toBe(
        2,
      );
      expect(cloudflare.said).toEqual([notSetUp]);
      expect(cloudflare.asked).toEqual([]);
    },
  );

  test("a zone ID that is not in the form of one: it ends with 2, does not print it, and asks Cloudflare nothing", async () => {
    const cloudflare = new Cloudflare();
    const env = {
      CLOUDFLARE_API_TOKEN: TOKEN,
      CLOUDFLARE_ZONE_ID: "example.test/../user",
    };
    expect(await runZoneCommand(input(cloudflare, ["apply"], { env }))).toBe(2);
    expect(cloudflare.said).toEqual([
      "The zone ID this job was given is not in the form of one. Nothing was read or changed.",
    ]);
    expect(cloudflare.asked).toEqual([]);
  });
});

describe("when the command is not given what it needs", () => {
  const usage =
    "Say what to do, like: node tools/check-zone.ts report, or: node tools/check-zone.ts apply";

  test.each([
    ["nothing", []],
    ["a word it doesn't know", ["fix"]],
    ["two words", ["report", "apply"]],
    ["an option", ["--apply"]],
  ])("%s: it ends with 2 and asks Cloudflare nothing", async (_label, args) => {
    const cloudflare = new Cloudflare();
    expect(await runZoneCommand(input(cloudflare, args))).toBe(2);
    expect(cloudflare.said).toEqual([usage]);
    expect(cloudflare.asked).toEqual([]);
  });

  test.each([
    ["a settings file that is not there", () => undefined],
    ["a settings file that is not in shape", () => '{"zone": "example.test"}'],
  ])(
    "%s: it ends with 2 and asks Cloudflare nothing",
    async (_label, readFile) => {
      const cloudflare = new Cloudflare();
      expect(
        await runZoneCommand(input(cloudflare, ["apply"], { readFile })),
      ).toBe(2);
      expect(cloudflare.said).toEqual([
        "The file of zone settings is not in the shape this tool reads.",
        "Nothing was read or changed.",
      ]);
      expect(cloudflare.asked).toEqual([]);
    },
  );
});

// The file that says what this site's zone has to be.
describe("infra/zone/settings.json", () => {
  const read = () =>
    readWanted(
      readFileSync(join(repo, "infra", "zone", "settings.json"), "utf8"),
    );
  const settings = () => {
    const result = read();
    return result.ok ? result.wanted.settings : [];
  };

  test("is in the shape the tool reads, and is for this site's domain", () => {
    const result = read();
    expect(result.ok).toBe(true);
    expect(result.ok ? result.wanted.zone : "").toBe("jeremiahcarreon.com");
  });

  test("pins exactly these settings to these values, so a change to the list must change this test too", () => {
    expect(
      Object.fromEntries(settings().map((one) => [one.id, one.value])),
    ).toEqual({
      // Each of these would change a page, or add something to it.
      email_obfuscation: "off",
      automatic_https_rewrites: "off",
      rocket_loader: "off",
      replace_insecure_js: "off",
      webmcp_enabled: "off",
      mirage: "off",
      server_side_exclude: "off",
      // Each of these would answer some visitors with something the repo
      // does not hold.
      content_converter: "off",
      pre_render: "off",
      redirects_for_ai_training: "off",
      search_for_agents: "off",
      always_online: "off",
      // Each of these would change a picture's bytes, or serve pictures
      // at addresses the repo does not hold.
      polish: "off",
      webp: "off",
      avif: "off",
      image_resizing: "off",
      transformations: "off",
      hotlink_protection: "off",
      // Each of these would send a header the repo does not define, and
      // most of those name another host.
      nel: { enabled: false },
      speed_brain: "off",
      early_hints: "off",
      opportunistic_onion: "off",
      security_header: { strict_transport_security: { enabled: false } },
      // How a visitor connects.
      always_use_https: "on",
      min_tls_version: "1.2",
      tls_1_3: "on",
    });
    expect(settings().length).toBe(26);
  });

  // Cloudflare's docs say these four are on for a new zone on the free
  // plan, and each changes what a visitor gets.
  test.each(["email_obfuscation", "replace_insecure_js", "speed_brain", "nel"])(
    "%s, which Cloudflare turns on by itself, is pinned off",
    (id) => {
      const found = settings().find((one) => one.id === id);
      expect(found?.value).toEqual(id === "nel" ? { enabled: false } : "off");
    },
  );

  // Routine. The reasons are words a reader will see in the job's log.
  test("every setting has a reason of one or two plain sentences", () => {
    expect(settings().length).toBeGreaterThan(0);
    for (const one of settings()) {
      expect(one.why, one.id).toMatch(/^[A-Z][^;\u2014]{10,160}\.$/);
    }
  });
});
