import { describe, expect, it } from "vitest";
import { createLogger, redact, type LogRecord } from "./logger";

describe("logger", () => {
  it("redacts secret-looking keys at any depth", () => {
    expect(redact({ apiKey: "abc", nested: { refresh_token: "x", ok: 1 } })).toEqual({
      apiKey: "[REDACTED]",
      nested: { refresh_token: "[REDACTED]", ok: 1 },
    });
  });

  it("filters below the minimum level and emits structured records", () => {
    const out: LogRecord[] = [];
    const log = createLogger("test", { level: "info", sink: (r) => out.push(r), now: () => new Date(0) });
    log.debug("hidden");
    log.child("sub").warn("shown", { password: "p", count: 2 });
    expect(out).toEqual([
      { ts: "1970-01-01T00:00:00.000Z", level: "warn", scope: "test:sub", msg: "shown", password: "[REDACTED]", count: 2 },
    ]);
  });
});
