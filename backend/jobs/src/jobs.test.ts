// TEST DATA ONLY.
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import { runJob, type JobStore, type JobSpec } from "./index";

const log = createLogger("test", { sink: () => {} });
const spec: JobSpec = { name: "collect-test", platform: "youtube", everyMinutes: 60, respectsPause: true };
const makeStore = (enabled: boolean): JobStore & { finish: ReturnType<typeof vi.fn>; recordSkipped: ReturnType<typeof vi.fn> } => ({
  monitoringEnabled: async () => enabled,
  start: async () => 42,
  finish: vi.fn(async () => {}),
  recordSkipped: vi.fn(async () => {}),
});

describe("runJob", () => {
  it("skips scheduled runs while monitoring is paused", async () => {
    const store = makeStore(false);
    const work = vi.fn();
    expect(await runJob(spec, "schedule", store, log, work)).toBe("skipped_paused");
    expect(work).not.toHaveBeenCalled();
    expect(store.recordSkipped).toHaveBeenCalledOnce();
  });

  it("lets an explicit manual refresh run while paused", async () => {
    const store = makeStore(false);
    expect(await runJob(spec, "manual", store, log, async () => ({ status: "succeeded" }))).toBe("succeeded");
  });

  it("records thrown errors as failed runs with next run time", async () => {
    const store = makeStore(true);
    const status = await runJob(spec, "schedule", store, log, async () => { throw new Error("boom"); }, () => new Date("2026-01-01T00:00:00Z"));
    expect(status).toBe("failed");
    expect(store.finish).toHaveBeenCalledWith(42, { status: "failed", itemsIn: 0, itemsNew: 0, error: "boom", nextRunAt: "2026-01-01T01:00:00.000Z" });
  });
});
