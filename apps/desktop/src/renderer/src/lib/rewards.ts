import { SPECIAL_BANNERS } from "@sid/shared";
import type { Achievement } from "./lifetime";

/**
 * Reward banners earned by the achievements that are done. "all" means every other achievement is unlocked.
 * Pure, for tests.
 */
export function earnedRewards(list: Achievement[]): string[] {
  const done = new Set(list.filter((a) => a.done).map((a) => a.id));
  const all = list.length > 0 && list.every((a) => a.done);
  return SPECIAL_BANNERS.filter((b) => b.source === "reward" && b.unlock && (b.unlock === "all" ? all : done.has(b.unlock))).map((b) => b.id);
}
