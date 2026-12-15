import { TAG_BY_ID } from "@sid/shared";
import type { MyProfile } from "@sid/validation";
import type { UserRole } from "@sid/validation";

/**
 * Tags next to a display name (2026-12-15), like Discord's: Owner / Co-owner, VIP and Beta come with the account;
 * then up to 3 tags the person earned from achievements and picked in Edit profile > Tags.
 */
export function Tag({ id, label, color }: { id: string; label: string; color?: string }) {
  return <span className={`ptag ptag-${id.replace(/^tag\./, "")}`} style={color ? { ["--tc" as string]: color } : undefined}>{label}</span>;
}

export function ProfileTags({ profile, role }: { profile: MyProfile | null | undefined; role?: UserRole | null }) {
  if (!profile) return null;
  const earned = (profile.tags ?? []).map((id) => TAG_BY_ID.get(id)).filter((t): t is NonNullable<typeof t> => Boolean(t));
  const roleTag = role === "owner" ? "Owner" : role === "co_owner" ? "Co-owner" : null;
  if (!roleTag && !profile.isVip && !profile.isBeta && !earned.length) return null;
  return (
    <span className="ptags">
      {roleTag && <Tag id="role" label={roleTag} />}
      {profile.isVip && <Tag id="vip" label="VIP" />}
      {profile.isBeta && <Tag id="beta" label="BETA" />}
      {earned.map((t) => <Tag key={t.id} id={t.id} label={t.name} color={t.color} />)}
    </span>
  );
}
