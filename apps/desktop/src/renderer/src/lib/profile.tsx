import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { IpcRequest, MyProfile } from "@sid/validation";
import { THEME_BY_ID } from "@sid/shared";
import { getThemeId, onThemeChange, setThemeId } from "./theme";

/**
 * The signed-in person's profile (username, picture, banner, theme), inventory and banner drop, loaded once after
 * sign-in and shared by every page. `act` sends one change and returns why it was refused (null = done).
 * The database checks every rule again; this only keeps the screens in step.
 */
interface ProfileState {
  /** undefined while loading; null when not available (backend not updated yet, or offline). */
  profile: MyProfile | null | undefined;
  act(req: IpcRequest<"profile:act">): Promise<string | null>;
  reload(): void;
}
const Ctx = createContext<ProfileState>({ profile: null, act: async () => "Not available.", reload: () => undefined });
export const useProfile = () => useContext(Ctx);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<MyProfile | null | undefined>(undefined);
  const reload = useCallback(() => { void window.desktop.profile.get().then(setProfile).catch(() => setProfile(null)); }, []);
  useEffect(() => {
    reload();
    // A new banner drop can start while the app is open: look again every 30 minutes.
    const t = setInterval(reload, 30 * 60_000);
    return () => clearInterval(t);
  }, [reload]);
  const act = useCallback(async (req: IpcRequest<"profile:act">) => {
    try {
      const r = await window.desktop.profile.act(req);
      if (r.profile) setProfile(r.profile);
      return r.error;
    } catch {
      return "Couldn't save that. Check your connection and try again.";
    }
  }, []);
  const value = useMemo(() => ({ profile, act, reload }), [profile, act, reload]);
  // Themes follow the person: the profile's theme wins when it loads; a theme picked here is saved to the profile.
  const serverTheme = profile?.themeId ?? null;
  useEffect(() => { if (serverTheme && serverTheme !== getThemeId()) setThemeId(serverTheme, true); }, [serverTheme]);
  const loaded = Boolean(profile);
  useEffect(() => {
    if (!loaded) return;
    return onThemeChange((fromServer) => { if (!fromServer) void act({ action: "theme", id: getThemeId() }); });
  }, [loaded, act]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Can this person use a theme: the free ones always, others once unlocked, everything with VIP. */
export function themeOpen(profile: MyProfile | null | undefined, id: string): boolean {
  const t = THEME_BY_ID.get(id);
  if (!t) return false;
  if (t.source === "free" || profile?.isVip) return true;
  return Boolean(profile?.inventory.some((i) => i.itemId === id));
}

/** The name to show: the chosen username, else the part of the email before the @. */
export function displayName(profile: MyProfile | null | undefined, email: string | null): string {
  return profile?.username ?? (email ? email.replace(/@.*/, "") : "You");
}

/** Shrinks a picked image file to a 160 x 160 centre-cropped WebP data URL (about 10-30 KB). */
export async function shrinkPicture(file: File, size = 160): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) throw new Error("Pick a PNG, JPEG, WebP, GIF or BMP picture.");
  if (file.size > 15 * 1024 * 1024) throw new Error("That picture is over 15 MB. Pick a smaller one.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn't read that picture."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Couldn't read that picture.");
    g.imageSmoothingQuality = "high";
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    for (const q of [0.86, 0.7, 0.5]) {
      const data = canvas.toDataURL("image/webp", q);
      if (data.length <= 150_000) return data.startsWith("data:image/webp") ? data : canvas.toDataURL("image/jpeg", q);
    }
    throw new Error("That picture is too detailed. Try another one.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
