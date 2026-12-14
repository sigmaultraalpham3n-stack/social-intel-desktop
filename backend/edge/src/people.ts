import type { PersonRole } from "./runtime";

export type Role = "member" | "co_owner";

/** Pure permission rule (unit-tested): may `actor` act on a person whose role is `target`, optionally giving them `newRole`? */
export function mayManage(actor: PersonRole, target: PersonRole | null, newRole?: Role): boolean {
  if (actor !== "owner" && actor !== "co_owner") return false;
  if (target === "owner") return false;
  if (actor === "co_owner" && (target === "co_owner" || newRole === "co_owner")) return false;
  return true;
}
