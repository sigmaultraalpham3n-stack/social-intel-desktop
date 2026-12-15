import { describe, expect, it } from "vitest";
import { emailProblem, generatePassword, passwordProblem, recoverySql } from "./owner-recovery.mjs";

describe("owner recovery script", () => {
  it("makes strong passwords without look-alike characters", () => {
    const p = generatePassword();
    expect(p).toHaveLength(20);
    expect(p).not.toMatch(/[Il1O0]/);
    expect(passwordProblem(p)).toBeNull();
    expect(new Set(Array.from({ length: 20 }, () => generatePassword())).size).toBe(20);
  });
  it("checks typed passwords and emails", () => {
    expect(passwordProblem("short")).toMatch(/10/);
    expect(passwordProblem("x".repeat(73))).toMatch(/72/);
    expect(passwordProblem("good password\n1")).toMatch(/only/);
    expect(emailProblem("me@example.com")).toBeNull();
    expect(emailProblem("me@example.com'; drop table x; --")).not.toBeNull();
  });
  it("targets the owner by app.owner, quotes values safely and logs the recovery", () => {
    const sql = recoverySql({ password: "it's $$ tricky'--", email: "new@example.com", tag: "abc" });
    expect(sql).toContain("(select user_id from app.owner limit 1)");
    expect(sql).toContain("extensions.crypt($rabc$it's $$ tricky'--$rabc$");
    expect(sql).toContain("email = $rabc$new@example.com$rabc$");
    expect(sql).toContain("delete from auth.sessions where user_id = v_owner");
    expect(sql).toContain("'owner_recovery'");
    expect(() => recoverySql({ password: "x$rabc$y", tag: "abc" })).toThrow();
    const keep = recoverySql({ password: "abcdefghijk", keepSessions: true, tag: "abc" });
    expect(keep).not.toContain("auth.sessions");
    expect(keep).not.toContain("email =");
  });
});
