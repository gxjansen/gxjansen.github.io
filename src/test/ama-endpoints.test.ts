import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";

// One in-memory map per Netlify Blobs store.
const stores = new Map<string, Map<string, unknown>>();
const blobsDown = { value: false };
function storeNamed(name: string) {
  if (!stores.has(name)) stores.set(name, new Map());
  return stores.get(name)!;
}
vi.mock("@netlify/blobs", () => ({
  getStore: (opts: string | { name: string }) => {
    if (blobsDown.value) throw new Error("blobs unavailable");
    const data = storeNamed(typeof opts === "string" ? opts : opts.name);
    return {
      get: async (key: string) => data.get(key) ?? null,
      set: async (key: string, value: unknown) => {
        data.set(key, value);
      },
      setJSON: async (key: string, value: unknown) => {
        data.set(key, value);
      },
      delete: async (key: string) => {
        data.delete(key);
      },
    };
  },
}));

const verifySolution = vi.fn();
vi.mock("altcha-lib/v1", () => ({
  verifySolution: (...args: unknown[]) => verifySolution(...args),
}));

// Card rendering (satori + resvg) is covered by ama-card.test.ts.
const renderAmaCard = vi.fn(async () => Buffer.from("png"));
vi.mock("../lib/ama/render", () => ({
  renderAmaCard: (...args: unknown[]) => renderAmaCard(...(args as [])),
}));

const { POST: submit } = await import("../pages/api/ama/submit");
const { POST: telegramCallback } =
  await import("../pages/api/ama/telegram-callback");
const { POST: adminAction } = await import("../pages/api/ama/q/[id]/action");

const SIGNING_SECRET = "signing-secret";
const WEBHOOK_SECRET = "webhook-secret";

// APIRoute handlers only read these context fields.
type Ctx = Parameters<typeof submit>[0];

function submitRequest(body: Record<string, unknown>, ip = "203.0.113.7") {
  const request = new Request("https://gui.do/api/ama/submit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return submit({ request, clientAddress: ip } as unknown as Ctx);
}

const valid = {
  question: "What are you reading this month?",
  altcha: "solved-payload",
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  stores.clear();
  blobsDown.value = false;
  verifySolution.mockReset().mockResolvedValue(true);
  renderAmaCard.mockClear();
  vi.stubEnv("ALTCHA_HMAC_KEY", "altcha-key");
  vi.stubEnv("AMA_SIGNING_SECRET", SIGNING_SECRET);
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "bot-token");
  vi.stubEnv("TELEGRAM_CHAT_ID", "123");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", WEBHOOK_SECRET);
  fetchMock = vi.fn(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("POST /api/ama/submit", () => {
  it("accepts a valid question and delivers it", async () => {
    const res = await submitRequest(valid);
    expect(res.status).toBe(200);
    const { ok, id } = await res.json();
    expect(ok).toBe(true);
    expect(storeNamed("ama-questions").has(id)).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toContain("/sendPhoto");
  });

  it("fails closed when ALTCHA_HMAC_KEY is missing", async () => {
    vi.stubEnv("ALTCHA_HMAC_KEY", "");
    const res = await submitRequest(valid);
    expect(res.status).toBe(500);
    // Generic message: no variable names in the response.
    expect(JSON.stringify(await res.json())).not.toContain("ALTCHA");
    expect(renderAmaCard).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a missing ALTCHA payload", async () => {
    const res = await submitRequest({ question: valid.question });
    expect(res.status).toBe(400);
    expect(verifySolution).not.toHaveBeenCalled();
  });

  it("rejects an invalid ALTCHA solution", async () => {
    verifySolution.mockResolvedValue(false);
    const res = await submitRequest(valid);
    expect(res.status).toBe(400);
    expect(renderAmaCard).not.toHaveBeenCalled();
  });

  it("rejects a replayed ALTCHA solution", async () => {
    expect((await submitRequest(valid)).status).toBe(200);
    renderAmaCard.mockClear();
    const res = await submitRequest(
      { ...valid, question: "A different question this time?" },
      "198.51.100.9",
    );
    expect(res.status).toBe(400);
    expect(renderAmaCard).not.toHaveBeenCalled();
    // Refused before the rate-limit write: only the first IP has an entry.
    expect(storeNamed("ama-ratelimit").size).toBe(1);
  });

  it("fails closed when the replay store is unavailable", async () => {
    blobsDown.value = true;
    const res = await submitRequest(valid);
    // The replay store is unreachable: refuse, don't fall through.
    expect(res.status).toBe(400);
    expect(renderAmaCard).not.toHaveBeenCalled();
  });

  it("rate-limits after five questions per hour from one IP", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await submitRequest({ ...valid, altcha: `payload-${i}` });
      expect(res.status).toBe(200);
    }
    const res = await submitRequest({ ...valid, altcha: "payload-6" });
    expect(res.status).toBe(429);
  });

  it("rejects questions that are too short", async () => {
    const res = await submitRequest({ ...valid, question: "Hi?" });
    expect(res.status).toBe(400);
    expect(verifySolution).not.toHaveBeenCalled();
  });
});

describe("POST /api/ama/telegram-callback", () => {
  function callback(data: string | undefined, secret?: string) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (secret !== undefined)
      headers["x-telegram-bot-api-secret-token"] = secret;
    const request = new Request("https://gui.do/api/ama/telegram-callback/", {
      method: "POST",
      headers,
      body: JSON.stringify({
        callback_query: {
          id: "cq-1",
          data,
          message: { message_id: 5, chat: { id: 123 } },
        },
      }),
    });
    return telegramCallback({ request } as unknown as Ctx);
  }

  function answered(): string | undefined {
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/answerCallbackQuery"),
    );
    return call ? JSON.parse(call[1].body).text : undefined;
  }

  beforeEach(() => {
    storeNamed("ama-questions").set("abc123", {
      id: "abc123",
      question: valid.question,
      createdAt: "2027-01-01T00:00:00.000Z",
    });
  });

  it("rejects a wrong webhook secret", async () => {
    const res = await callback("delete:abc123", "not-the-secret");
    expect(res.status).toBe(403);
    expect(storeNamed("ama-questions").has("abc123")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a missing webhook secret", async () => {
    expect((await callback("delete:abc123")).status).toBe(403);
  });

  it("does not name missing env vars in the response", async () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
    const res = await callback("delete:abc123", WEBHOOK_SECRET);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toMatch(/TELEGRAM|SECRET|TOKEN/);
  });

  it("deletes a question with the right secret", async () => {
    const res = await callback("delete:abc123", WEBHOOK_SECRET);
    expect(res.status).toBe(200);
    expect(storeNamed("ama-questions").has("abc123")).toBe(false);
    expect(answered()).toBe("Deleted.");
  });

  it("answers an unknown action without changing anything", async () => {
    const res = await callback("explode:abc123", WEBHOOK_SECRET);
    expect(res.status).toBe(200);
    expect(storeNamed("ama-questions").has("abc123")).toBe(true);
    expect(answered()).toBe("Unknown action.");
  });
});

describe("POST /api/ama/q/[id]/action", () => {
  function action(id: string, token: string, value: string) {
    const url = new URL(`https://gui.do/api/ama/q/${id}/action?t=${token}`);
    const form = new FormData();
    form.append("action", value);
    const request = new Request(url, { method: "POST", body: form });
    return adminAction({ params: { id }, request, url } as unknown as Ctx);
  }

  const goodToken = crypto
    .createHmac("sha256", SIGNING_SECRET)
    .update("admin:abc123")
    .digest("hex")
    .slice(0, 16);

  beforeEach(() => {
    storeNamed("ama-questions").set("abc123", {
      id: "abc123",
      question: valid.question,
      createdAt: "2027-01-01T00:00:00.000Z",
    });
  });

  it("returns 403 on a token mismatch", async () => {
    const res = await action("abc123", "0000000000000000", "delete");
    expect(res.status).toBe(403);
    expect(storeNamed("ama-questions").has("abc123")).toBe(true);
  });

  it("returns 403 on a token of another length", async () => {
    expect((await action("abc123", "short", "delete")).status).toBe(403);
  });

  it("deletes with the right token", async () => {
    const res = await action("abc123", goodToken, "delete");
    expect(res.status).toBe(303);
    expect(storeNamed("ama-questions").has("abc123")).toBe(false);
  });
});
