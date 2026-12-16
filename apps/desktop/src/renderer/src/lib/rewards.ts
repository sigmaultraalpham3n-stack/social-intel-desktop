import { BORDERS, FRAMES, SPECIAL_BANNERS, TAGS } from "@sid/shared";
import type { Achievement } from "./lifetime";

/**
 * Reward banners and tags earned by the achievements that are done. "all" means every other achievement is unlocked.
 * Pure, for tests.
 */
export function earnedRewards(list: Achievement[]): string[] {
  const done = new Set(list.filter((a) => a.done).map((a) => a.id));
  const all = list.length > 0 && list.every((a) => a.done);
  const won = (unlock: string | undefined) => Boolean(unlock) && (unlock === "all" ? all : done.has(unlock!));
  return [...SPECIAL_BANNERS.filter((b) => b.source === "reward" && won(b.unlock)).map((b) => b.id), ...TAGS.filter((t) => won(t.unlock)).map((t) => t.id),
    ...BORDERS.filter((b) => b.source === "reward" && won(b.unlock)).map((b) => b.id), ...FRAMES.filter((f) => f.source === "reward" && won(f.unlock)).map((f) => f.id)];
}
