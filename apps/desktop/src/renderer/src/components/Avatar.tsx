import type { ReactNode } from "react";
import { FRAME_BY_ID } from "@sid/shared";

/**
 * A round profile picture, or the first letter of the name on the accent gradient when there's none. `frame` is an
 * animated picture frame id (frame.*): a ring drawn around the circle, outside it, so the picture isn't covered.
 */
export function Avatar({ src, name, size = 64, plus = false, frame }: { src: string | null | undefined; name: string; size?: number; plus?: boolean; frame?: string | null | undefined }) {
  const pic = (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-label={`${name}'s picture`}>
      {src ? <img src={src} alt="" width={size} height={size} /> : <span>{(name.trim()[0] ?? "?").toUpperCase()}</span>}
      {plus && <i className="avatar-plus" aria-hidden>+</i>}
    </span>
  );
  const f = frame ? FRAME_BY_ID.get(frame) : undefined;
  if (!f) return pic;
  return <AvatarFrame style={f.style} colors={f.colors} size={size}>{pic}</AvatarFrame>;
}

/** The animated ring on its own (also used for the picker tiles). */
export function AvatarFrame({ style, colors, size, children }: { style: string; colors: [string, string]; size: number; children?: ReactNode }) {
  return (
    <span className={`aframe aframe-${style}`} style={{ ["--f1" as string]: colors[0], ["--f2" as string]: colors[1], ["--as" as string]: `${size}px` }}>
      {children}
      <i className="aframe-ring" aria-hidden />
      {style === "orbit" && <><i className="aframe-dot" aria-hidden /><i className="aframe-dot d2" aria-hidden /></>}
      {style === "sparkle" && <><i className="aframe-star s1" aria-hidden>✦</i><i className="aframe-star s2" aria-hidden>✦</i><i className="aframe-star s3" aria-hidden>✦</i></>}
      {style === "crown" && <i className="aframe-crown" aria-hidden>👑</i>}
      {style === "ripple" && <i className="aframe-ring r2" aria-hidden />}
    </span>
  );
}
