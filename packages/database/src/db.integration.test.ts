/**
 * Database integration tests (RLS, owner claim, budget enforcement).
 * Runs only when TEST_DATABASE_URL points at a disposable Postgres with all migrations applied
 * (see docs/development/SETUP.md). Every test runs in a transaction that is rolled back.
 * TEST DATA ONLY: the users and amounts below are synthetic.
 */
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import pg from "pg";

const url = process.env["TEST_DATABASE_URL"];
const OWNER = "00000000-0000-4000-8000-000000000001";
const INTRUDER = "00000000-0000-4000-8000-000000000002";

describe.skipIf(!url)("database (integration, TEST DATA)", () => {
  let client: pg.Client;

  beforeAll(async () => {
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });
  afterAll(async () => client?.end());

  beforeEach(async () => {
    await client.query("begin");
    await client.query("insert into auth.users (id, email) values ($1, 'owner@test.invalid'), ($2, 'intruder@test.invalid')", [OWNER, INTRUDER]);
  });
  afterEach(async () => client.query("rollback"));

  const asUser = async (id: string) => {
    await client.query("set local role authenticated");
    // Hosted Supabase reads request.jwt.claims; the bare postgres image's auth.uid() stub reads request.jwt.claim.sub.
    await client.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [
      JSON.stringify({ sub: id, role: "authenticated" }),
      id,
    ]);
  };
  const asService = async () => {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)");
  };
  /** Runs a statement expected to fail, inside a savepoint so the test transaction stays usable. */
  const expectFail = async (sql: string, params: unknown[], pattern: RegExp) => {
    await client.query("savepoint expect_fail");
    await expect(client.query(sql, params)).rejects.toThrow(pattern);
    await client.query("rollback to savepoint expect_fail");
  };
  const reserve = async (provider: string, cost: number) =>
    (await client.query<{ id: string | null }>("select app.budget_reserve($1, 'test-endpoint', $2) as id", [provider, cost])).rows[0]!.id;

  it("makes the first user the owner and seeds default budgets", async () => {
    const owner = await client.query("select user_id from app.owner");
    expect(owner.rows).toEqual([{ user_id: OWNER }]);
    const caps = await client.query("select scope, monthly_cap_usd::float as cap from public.budget_limits order by scope");
    expect(caps.rows).toEqual([
      { scope: "anthropic", cap: 4 },
      { scope: "apify", cap: 0 },
      { scope: "scrapecreators", cap: 0 },
      { scope: "total", cap: 20 },
      { scope: "x", cap: 7 },
    ]);
  });

  it("refuses a total cap above the $20 hard ceiling", async () => {
    await expectFail("update public.budget_limits set monthly_cap_usd = 25 where scope = 'total'", [], /total_hard_ceiling/);
  });

  it("server-side inserts are stamped with the owner id", async () => {
    await asService();
    await client.query("insert into public.saved_items (entity_type, entity_id) values ('topic', 'test-topic')");
    const r = await client.query("select owner_id from public.saved_items");
    expect(r.rows).toEqual([{ owner_id: OWNER }]);
  });

  it("row level security hides the owner's rows from any other account", async () => {
    await client.query("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'topic', 'test-topic')", [OWNER]);
    await asUser(INTRUDER);
    expect((await client.query("select * from public.saved_items")).rowCount).toBe(0);
    expect((await client.query("select * from public.budget_limits")).rowCount).toBe(0);
    await expectFail("insert into public.saved_items (owner_id, entity_type, entity_id) values ($1, 'topic', 'x')", [OWNER], /row-level security/);
    await client.query("reset role");
    await asUser(OWNER);
    expect((await client.query("select * from public.saved_items")).rowCount).toBe(1);
  });

  it("the owner can insert without specifying owner_id", async () => {
    await asUser(OWNER);
    await client.query("insert into public.saved_filters (name, view, filters) values ('test filter', 'videos', '{}')");
    expect((await client.query("select owner_id from public.saved_filters")).rows).toEqual([{ owner_id: OWNER }]);
  });

  it("signed-in users cannot call budget functions or write the usage ledger", async () => {
    await asUser(OWNER);
    await expectFail("select app.budget_reserve('x', 'e', 0.01)", [], /permission denied/);
    await expectFail("insert into public.api_usage (provider, endpoint, est_cost_usd, status) values ('x','e',0,'charged')", [], /row-level security/);
  });

  it("reserves within the provider cap and blocks the request that would exceed it", async () => {
    await asService();
    expect(await reserve("x", 6.5)).not.toBeNull();
    expect(await reserve("x", 0.5)).not.toBeNull(); // exactly $7.00
    expect(await reserve("x", 0.01)).toBeNull();
    const blocked = await client.query("select reason from public.api_usage where status = 'blocked'");
    expect(blocked.rows).toEqual([{ reason: "provider monthly cap reached" }]);
  });

  it("blocks providers with a $0 cap and providers with no configured budget", async () => {
    await asService();
    expect(await reserve("apify", 0.01)).toBeNull();
    expect(await reserve("unknown-provider", 0.01)).toBeNull();
    expect(await reserve("unknown-provider", 0)).not.toBeNull(); // free calls are logged, never blocked
  });

  it("enforces the total ceiling across providers", async () => {
    await asService();
    await client.query("update public.budget_limits set monthly_cap_usd = 20 where scope in ('x','anthropic')");
    expect(await reserve("x", 15)).not.toBeNull();
    expect(await reserve("anthropic", 5.01)).toBeNull();
    const r = await client.query("select reason from public.api_usage where status = 'blocked'");
    expect(r.rows[0]).toEqual({ reason: "total monthly cap reached" });
  });

  it("releases a failed reservation and counts actual cost when charged", async () => {
    await asService();
    const a = await reserve("anthropic", 3);
    await client.query("select app.budget_settle($1, null, false)", [a]);
    const b = await reserve("anthropic", 3.5); // allowed because the failed one was released
    expect(b).not.toBeNull();
    await client.query("select app.budget_settle($1, 1.25, true)", [b]);
    await asUser(OWNER);
    const status = await client.query("select scope, spent_usd::float as spent from public.budget_status() where scope in ('anthropic','total')");
    expect(status.rows).toEqual([
      { scope: "total", spent: 1.25 },
      { scope: "anthropic", spent: 1.25 },
    ]);
  });

  it("blocks all optional paid requests when the owner turns them off", async () => {
    await asService();
    await client.query("update public.app_state set value = 'false' where key = 'optional_paid_enabled'");
    expect(await reserve("x", 0.01)).toBeNull();
  });
});
