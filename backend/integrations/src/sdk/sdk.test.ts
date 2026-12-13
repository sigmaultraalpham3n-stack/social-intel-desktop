// Unit tests for the adapter SDK. All inputs are synthetic TEST DATA.
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import { TokenBucket } from "./rate-limiter";
import { parseRetryAfter, requestJson } from "./http";
import { AdapterError } from "./errors";
import { runCollection, type CollectionStore } from "./collect";
import type { AdapterContext, NormalizedBatch, PlatformAdapter } from "./adapter";
import type { BudgetGuard } from "./budget";

const silent = createLogger("test", { sink: () => {} });
const noSleep = async () => {};

describe("TokenBucket", () => {
  it("allows `capacity` immediate requests then waits for refill", async () => {
    let t = 0;
    const waits: number[] = [];
    const b = new TokenBucket(2, 1, () => t, async (ms) => { waits.push(ms); t += ms; });
    await b.take(); await b.take(); await b.take();
    expect(waits).toEqual([1000]);
  });
  it("honours pauseUntil", () => {
    const b = new TokenBucket(5, 5, () => 0);
    b.pauseUntil(3000);
    expect(b.waitTimeMs()).toBe(3000);
  });
});

describe("requestJson", () => {
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

  it("retries 429 using Retry-After and 5xx, then succeeds", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json(429, {}, { "retry-after": "2" }))
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(200, { ok: true }));
    const sleeps: number[] = [];
    const r = await requestJson<{ ok: boolean }>("https://api.test.invalid/x", {}, {
      fetch: f, sleep: async (ms) => { sleeps.push(ms); }, random: () => 0.5, now: () => 0,
    });
    expect(r.data).toEqual({ ok: true });
    expect(sleeps).toEqual([2000, 1000]);
  });

  it("does not retry auth failures", async () => {
    const f = vi.fn().mockResolvedValue(json(401, {}));
    await expect(requestJson("https://api.test.invalid/x", {}, { fetch: f, sleep: noSleep })).rejects.toMatchObject({ kind: "auth" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("maps 404 to not_available without retrying", async () => {
    const f = vi.fn().mockResolvedValue(json(404, {}));
    await expect(requestJson("https://api.test.invalid/x", {}, { fetch: f, sleep: noSleep })).rejects.toMatchObject({ kind: "not_available" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("gives up after maxRetries network errors", async () => {
    const f = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(requestJson("https://api.test.invalid/x", {}, { fetch: f, sleep: noSleep, maxRetries: 2 })).rejects.toMatchObject({ kind: "network" });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("parses Retry-After dates", () => {
    expect(parseRetryAfter("Thu, 01 Jan 1970 00:00:05 GMT", 0)).toBe(5000);
    expect(parseRetryAfter(null, 0)).toBeUndefined();
  });
});

describe("runCollection", () => {
  const ctx: AdapterContext = { log: silent, fetch, now: () => new Date("2026-01-01T00:00:00Z"), secret: async () => null };
  const batch: NormalizedBatch = { platform: "youtube", provider: "youtube", endpoint: "test", observedAt: "", items: [], creators: [] };
  const adapter = (collect: () => Promise<unknown>): PlatformAdapter => ({
    platform: "youtube",
    capabilities: async () => ({ platform: "youtube", checkedAt: "", capabilities: {} }),
    estimateCost: () => ({ provider: "x", endpoint: "test", units: 1, usd: 0.5 }),
    collect,
    normalize: (_r, _j, observedAt) => ({ ...batch, observedAt }),
  });
  const job = { platform: "youtube" as const, kind: "test", params: {} };
  const store: CollectionStore = { saveBatch: async () => ({ itemsIn: 3, itemsNew: 1 }) };

  it("skips the provider call entirely when the budget guard blocks", async () => {
    const collect = vi.fn();
    const budget: BudgetGuard = { reserve: async () => null, settle: vi.fn() };
    const r = await runCollection(adapter(collect), job, ctx, budget, store);
    expect(r.status).toBe("skipped_budget");
    expect(collect).not.toHaveBeenCalled();
  });

  it("releases the reservation when the provider call fails", async () => {
    const settle = vi.fn();
    const budget: BudgetGuard = { reserve: async () => 7, settle };
    const r = await runCollection(adapter(async () => { throw new AdapterError("down", "upstream", true); }), job, ctx, budget, store);
    expect(r.status).toBe("failed");
    expect(settle).toHaveBeenCalledWith(7, null, false);
  });

  it("charges and stores on success", async () => {
    const settle = vi.fn();
    const budget: BudgetGuard = { reserve: async () => 9, settle };
    const r = await runCollection(adapter(async () => ({})), job, ctx, budget, store);
    expect(r).toEqual({ status: "succeeded", itemsIn: 3, itemsNew: 1 });
    expect(settle).toHaveBeenCalledWith(9, 0.5, true);
  });
});
