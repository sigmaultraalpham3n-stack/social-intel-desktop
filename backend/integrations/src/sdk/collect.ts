import { AdapterError } from "./errors";
import type { AdapterContext, CollectJob, NormalizedBatch, PlatformAdapter } from "./adapter";
import type { BudgetGuard } from "./budget";

export interface CollectionStore {
  saveBatch(batch: NormalizedBatch, jobRunId: number | null): Promise<{ itemsIn: number; itemsNew: number }>;
}

export type CollectionOutcome =
  | { status: "succeeded"; itemsIn: number; itemsNew: number }
  | { status: "skipped_budget"; reason: string }
  | { status: "failed"; error: AdapterError };

/**
 * One collection step: reserve budget -> call provider -> normalize -> store -> settle.
 * A failed call releases its reservation; nothing is stored from a failed or invalid response.
 */
export async function runCollection<Raw>(
  adapter: PlatformAdapter<Raw>,
  job: CollectJob,
  ctx: AdapterContext,
  budget: BudgetGuard,
  store: CollectionStore,
  jobRunId: number | null = null,
): Promise<CollectionOutcome> {
  const log = ctx.log.child(`${adapter.platform}:${job.kind}`);
  const cost = adapter.estimateCost(job);
  const reservation = await budget.reserve(cost.provider, cost.endpoint, cost.usd, cost.units, jobRunId);
  if (reservation === null) {
    log.warn("collection skipped: budget cap reached", { provider: cost.provider, usd: cost.usd });
    return { status: "skipped_budget", reason: `${cost.provider} budget cap reached` };
  }

  let raw: Raw;
  try {
    raw = await adapter.collect(job, ctx);
  } catch (err) {
    await budget.settle(reservation, null, false);
    const error = err instanceof AdapterError ? err : new AdapterError(String(err), "upstream", false, undefined, { cause: err });
    log.error("collection failed", { kind: error.kind, message: error.message });
    return { status: "failed", error };
  }
  // The provider was called, so the estimated cost is treated as spent even if later steps fail.
  await budget.settle(reservation, cost.usd, true);

  let batch: NormalizedBatch;
  try {
    batch = adapter.normalize(raw, job, ctx.now().toISOString());
  } catch (err) {
    const error = new AdapterError(`Could not normalize response: ${String(err)}`, "invalid_response", false, undefined, { cause: err });
    log.error("normalize failed", { message: error.message });
    return { status: "failed", error };
  }
  const saved = await store.saveBatch(batch, jobRunId);
  log.info("collection stored", { itemsIn: saved.itemsIn, itemsNew: saved.itemsNew, ...(batch.filteredOut ? { filteredOut: batch.filteredOut } : {}) });
  return { status: "succeeded", ...saved };
}
