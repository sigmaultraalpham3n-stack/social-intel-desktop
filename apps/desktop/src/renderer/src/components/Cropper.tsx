import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Modal } from "./Overlays";

/**
 * TikTok-style crop (2026-12-15): the picked photo fills a frame (a circle for profile pictures, a wide strip for
 * banners); drag to move it, scroll or use the slider to zoom, then Save. The result is drawn to a canvas at
 * outW x outH and returned as a small WebP (or JPEG) data URL under maxChars.
 */
export interface CropSpec { aspect: number; round: boolean; outW: number; outH: number; maxChars: number; title: string }

export const AVATAR_CROP: CropSpec = { aspect: 1, round: true, outW: 240, outH: 240, maxChars: 150_000, title: "Crop your picture" };

/** VIP photo banner: a wide strip like the Lifetime profile header. */
export const BANNER_CROP: CropSpec = { aspect: 3.6, round: false, outW: 1440, outH: 400, maxChars: 400_000, title: "Position your banner" };

export function checkImageFile(file: File): string | null {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) return "Pick a PNG, JPEG, WebP, GIF or BMP picture.";
  if (file.size > 15 * 1024 * 1024) return "That picture is over 15 MB. Pick a smaller one.";
  return null;
}

const FRAME_W = 380;

export function CropModal({ file, spec, onSave, onClose }: { file: File; spec: CropSpec; onSave(dataUrl: string): Promise<string | null>; onClose(): void }) {
  const frameH = Math.round(FRAME_W / spec.aspect);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Read as a data: URL (the app's content security policy allows data: images, not blob: ones).
  useEffect(() => {
    let live = true;
    const r = new FileReader();
    r.onload = () => {
      const u = String(r.result);
      const i = new Image();
      i.onload = () => { if (live) { setImg(i); setUrl(u); } };
      i.onerror = () => { if (live) setError("Couldn't read that picture."); };
      i.src = u;
    };
    r.onerror = () => { if (live) setError("Couldn't read that picture."); };
    r.readAsDataURL(file);
    return () => { live = false; r.abort(); };
  }, [file]);

  // Scale so the photo just covers the frame at zoom 1.
  const base = img ? Math.max(FRAME_W / img.naturalWidth, frameH / img.naturalHeight) : 1;
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : 0;
  const h = img ? img.naturalHeight * scale : 0;
  const clamp = (p: { x: number; y: number }, ww = w, hh = h) => ({
    x: Math.min((ww - FRAME_W) / 2, Math.max(-(ww - FRAME_W) / 2, p.x)),
    y: Math.min((hh - frameH) / 2, Math.max(-(hh - frameH) / 2, p.y)),
  });
  const setZoomTo = (z: number) => {
    const nz = Math.min(4, Math.max(1, z));
    if (!img) return setZoom(nz);
    const nw = img.naturalWidth * base * nz, nh = img.naturalHeight * base * nz;
    setPos((p) => clamp({ x: (p.x * nz) / zoom, y: (p.y * nz) / zoom }, nw, nh));
    setZoom(nz);
  };

  const down = (e: ReactPointerEvent) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; };
  const move = (e: ReactPointerEvent) => { const d = drag.current; if (d) setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y })); };
  const up = () => { drag.current = null; };

  const save = async () => {
    if (!img) return;
    setBusy(true); setError(null);
    try {
      const c = document.createElement("canvas");
      c.width = spec.outW; c.height = spec.outH;
      const g = c.getContext("2d");
      if (!g) throw new Error("Couldn't read that picture.");
      g.imageSmoothingQuality = "high";
      // The frame's top-left corner, in the photo's own pixels.
      const sx = (w / 2 - FRAME_W / 2 - pos.x) / scale;
      const sy = (h / 2 - frameH / 2 - pos.y) / scale;
      g.drawImage(img, sx, sy, FRAME_W / scale, frameH / scale, 0, 0, spec.outW, spec.outH);
      let data: string | null = null;
      for (const q of [0.88, 0.75, 0.6, 0.45]) {
        const d = c.toDataURL("image/webp", q);
        const out = d.startsWith("data:image/webp") ? d : c.toDataURL("image/jpeg", q);
        if (out.length <= spec.maxChars) { data = out; break; }
      }
      if (!data) throw new Error("That picture is too detailed. Try another one.");
      const err = await onSave(data);
      if (err) setError(err); else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't use that picture.");
    } finally {
      setBusy(false);
    }
  };

  // Portalled to <body>: the cards it opens from use transforms, which would trap a fixed overlay inside them.
  return createPortal(
    <Modal title={spec.title} icon="eye" onClose={onClose}>
      <div className="crop">
        <div className={`crop-frame${spec.round ? " round" : ""}`} style={{ width: FRAME_W, height: frameH }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => setZoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}>
          {img && url && <img src={url} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` }} />}
          <span className="crop-mask" aria-hidden />
        </div>
        <label className="crop-zoom">
          <span className="faint tiny">Zoom</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoomTo(Number(e.target.value))} aria-label="Zoom" />
        </label>
        <div className="faint tiny">Drag to move. Scroll or slide to zoom.</div>
        {error && <div className="profile-msg bad">{error}</div>}
        <div className="crop-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!img || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
