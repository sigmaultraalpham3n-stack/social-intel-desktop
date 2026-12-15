/** A round profile picture, or the first letter of the name on the accent gradient when there's none. */
export function Avatar({ src, name, size = 64, plus = false }: { src: string | null | undefined; name: string; size?: number; plus?: boolean }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-label={`${name}'s picture`}>
      {src ? <img src={src} alt="" width={size} height={size} /> : <span>{(name.trim()[0] ?? "?").toUpperCase()}</span>}
      {plus && <i className="avatar-plus" aria-hidden>+</i>}
    </span>
  );
}
