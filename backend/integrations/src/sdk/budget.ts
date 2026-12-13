/** Server-side budget enforcement. The Supabase implementation calls app.budget_reserve / app.budget_settle. */
export interface BudgetGuard {
  /** Returns a reservation id, or null if the request would exceed a cap (the block is logged by the guard). */
  reserve(provider: string, endpoint: string, usd: number, units: number, jobRunId: number | null): Promise<number | null>;
  settle(reservationId: number, actualUsd: number | null, succeeded: boolean): Promise<void>;
}
