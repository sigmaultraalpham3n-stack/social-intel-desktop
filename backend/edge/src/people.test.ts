import { describe, expect, it } from "vitest";
import { mayManage } from "./people";

describe("who may manage people", () => {
  it("the owner manages everyone except the owner", () => {
    expect(mayManage("owner", "member")).toBe(true);
    expect(mayManage("owner", "co_owner", "member")).toBe(true);
    expect(mayManage("owner", "pending", "co_owner")).toBe(true);
    expect(mayManage("owner", null, "co_owner")).toBe(true);
    expect(mayManage("owner", "owner")).toBe(false);
  });
  it("co-owners manage members and requests, never the owner, co-owners, or co-owner roles", () => {
    expect(mayManage("co_owner", "member")).toBe(true);
    expect(mayManage("co_owner", "pending")).toBe(true);
    expect(mayManage("co_owner", null)).toBe(true);
    expect(mayManage("co_owner", "owner")).toBe(false);
    expect(mayManage("co_owner", "co_owner")).toBe(false);
    expect(mayManage("co_owner", "member", "co_owner")).toBe(false);
    expect(mayManage("co_owner", null, "co_owner")).toBe(false);
  });
  it("members and waiting logins manage nobody", () => {
    expect(mayManage("member", "member")).toBe(false);
    expect(mayManage("member", null)).toBe(false);
    expect(mayManage("pending", "pending")).toBe(false);
  });
});
