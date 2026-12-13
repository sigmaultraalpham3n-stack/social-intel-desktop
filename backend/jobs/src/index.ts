import type { Logger, PlatformId } from "@sid/shared";

export type JobTrigger = "schedule" | "manual" | "startup" | "retry";
export type JobStatus = "succeeded" | "failed" | "skipped_paused" | "skipped_budget" | "partial";

export interface JobStore {
  monitoringEnabled(): Promise<boolean>;
  start(job: string, platform: PlatformId | null, trigger: JobTrigger): Promise<number>;
  finish(runId: number, result: { status: JobStatus; itemsIn: number; itemsNew: number; error: string | null; nextRunAt: string | null }): Promise<void>;
  recordSkipped(job: string, platform: PlatformId | null, trigger: JobTrigger, status: "skipped_paused"): Promise<void>;
}

export interface JobResult {
  status: Exclude<JobStatus, "skipped_paused">;
  itemsIn?: number;
  itemsNew?: number;
  error?: string;
}

export interface JobSpec {
  name: string;
  platform: PlatformId | null;
  /** Interval in minutes; used to compute next_run_at shown in the app. */
  everyMinutes: number;
  /** Manual runs bypass the pause switch only when the user explicitly asks for them. */
  respectsPause: boolean;
}

/**
 * Runs one job with bookkeeping: honours the global pause switch, records a job_runs row,
 * never throws (failures are recorded and logged so the scheduler keeps going).
 */
export async function runJob(
  spec: JobSpec,
  trigger: JobTrigger,
  store: JobStore,
  log: Logger,
  work: (runId: number) => Promise<JobResult>,
  now: () => Date = () => new Date(),
): Promise<JobStatus> {
  const jlog = log.child(spec.name);
  if (spec.respectsPause && trigger !== "manual" && !(await store.monitoringEnabled())) {
    await store.recordSkipped(spec.name, spec.platform, trigger, "skipped_paused");
    jlog.info("skipped: monitoring paused");
    return "skipped_paused";
  }
  const runId = await store.start(spec.name, spec.platform, trigger);
  const nextRunAt = new Date(now().getTime() + spec.everyMinutes * 60_000).toISOString();
  let result: JobResult;
  try {
    result = await work(runId);
  } catch (err) {
    result = { status: "failed", error: err instanceof Error ? err.message : String(err) };
  }
  await store.finish(runId, {
    status: result.status,
    itemsIn: result.itemsIn ?? 0,
    itemsNew: result.itemsNew ?? 0,
    error: result.error ?? null,
    nextRunAt,
  });
  (result.status === "failed" ? jlog.error : jlog.info)("job finished", { status: result.status, runId });
  return result.status;
}
