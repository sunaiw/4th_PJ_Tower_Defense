// Camera math (pure). Port of CameraFitter.cs: the whole play field is fitted into the canvas without being hidden by the
// HUD top/bottom bars; handled in CSS pixels (the renderer applies devicePixelRatio itself).
// P8 adds a zoom (fit x1 .. MAX_ZOOM) and a pan offset for touch (pinch / two-finger drag), clamped to the usable area.
// The renderer and input/mapping use the same Camera, so drawing and picking can never disagree.
import { CAMERA_MARGIN, FIELD_MAX, FIELD_MIN } from "../core";
import { computeLayout, hudBarPx, type Layout, type UsableRect } from "../ui/layout";

export { hudBarPx };

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** MapManager.GetFieldWorldBounds: field cells span [FIELD_MIN, FIELD_MAX + 1) in world units (cell size 1). */
export const FIELD_WORLD_BOUNDS: Bounds = {
  minX: FIELD_MIN.x,
  minY: FIELD_MIN.y,
  maxX: FIELD_MAX.x + 1,
  maxY: FIELD_MAX.y + 1,
};

/** Largest zoom relative to the fit (the fit itself is the smallest). */
export const MAX_ZOOM = 3;

export interface Camera {
  /** CSS px per world unit (= fitScale * zoom) */
  scale: number;
  /** world point shown at the screen anchor (sx, sy) */
  cx: number;
  cy: number;
  /** canvas size in CSS px */
  width: number;
  height: number;
  /** screen anchor: the centre of the usable area (the canvas centre when there are no bars / insets) */
  sx: number;
  sy: number;
  /** scale of the fit camera and the zoom on top of it (1 = fit) */
  fitScale: number;
  zoom: number;
  /** the area the field is fitted into / clamped to */
  usable: UsableRect;
  bounds: Bounds;
}

/**
 * CameraFitter.Fit. `layout` carries the bar heights (UI scale included) and the safe-area insets; without it the plain
 * Unity bars (UI scale 1, no insets) are used.
 */
export function fitCamera(
  width: number,
  height: number,
  bounds: Bounds = FIELD_WORLD_BOUNDS,
  margin: number = CAMERA_MARGIN,
  layout: Layout = computeLayout(width, height),
): Camera {
  const fw = bounds.maxX - bounds.minX;
  const fh = bounds.maxY - bounds.minY;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const u: UsableRect = layout.usable;
  const base = { cx, cy, width, height, zoom: 1, bounds };
  if (width <= 0 || height <= 0 || fw <= 0 || fh <= 0) {
    return { ...base, scale: 1, fitScale: 1, sx: width / 2, sy: height / 2, usable: { x0: 0, y0: 0, x1: width, y1: height } };
  }
  const usableW = Math.max(u.x1 - u.x0, width * 0.1);
  const usableH = Math.max(u.y1 - u.y0, height * 0.1);
  // CameraFitter: orthoSize = max(width condition, height condition) * margin; scale = height / (2 * orthoSize)
  const scale = Math.min(usableW / (fw * margin), usableH / (fh * margin));
  return { ...base, scale, fitScale: scale, sx: (u.x0 + u.x1) / 2, sy: (u.y0 + u.y1) / 2, usable: u };
}

/** Keeps the view inside the field: an axis that fits entirely stays centred, otherwise the field edge cannot enter the usable area. */
export function clampCamera(cam: Camera): Camera {
  const b = cam.bounds;
  const visW = (cam.usable.x1 - cam.usable.x0) / cam.scale;
  const visH = (cam.usable.y1 - cam.usable.y0) / cam.scale;
  const clampAxis = (v: number, min: number, max: number, vis: number): number =>
    max - min <= vis ? (min + max) / 2 : Math.min(max - vis / 2, Math.max(min + vis / 2, v));
  return { ...cam, cx: clampAxis(cam.cx, b.minX, b.maxX, visW), cy: clampAxis(cam.cy, b.minY, b.maxY, visH) };
}

/** Back to the fit (zoom 1, field centred). */
export function resetCamera(cam: Camera): Camera {
  return clampCamera({ ...cam, scale: cam.fitScale, zoom: 1, cx: (cam.bounds.minX + cam.bounds.maxX) / 2, cy: (cam.bounds.minY + cam.bounds.maxY) / 2 });
}

/**
 * Two-finger gesture: the world point under `prev` (previous finger midpoint) follows `center` (current midpoint) while the
 * zoom is multiplied by `zoomFactor` (current finger distance / previous distance). Zoom is limited to [1, MAX_ZOOM].
 */
export function pinchCamera(cam: Camera, prev: { x: number; y: number }, center: { x: number; y: number }, zoomFactor: number): Camera {
  const w = screenToWorld(cam, prev.x, prev.y);
  const zoom = Math.min(MAX_ZOOM, Math.max(1, cam.zoom * (zoomFactor > 0 ? zoomFactor : 1)));
  const scale = cam.fitScale * zoom;
  return clampCamera({ ...cam, zoom, scale, cx: w.x - (center.x - cam.sx) / scale, cy: w.y + (center.y - cam.sy) / scale });
}

export function worldToScreen(cam: Camera, wx: number, wy: number): { x: number; y: number } {
  return { x: cam.sx + (wx - cam.cx) * cam.scale, y: cam.sy - (wy - cam.cy) * cam.scale };
}

export function screenToWorld(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: cam.cx + (sx - cam.sx) / cam.scale, y: cam.cy - (sy - cam.sy) / cam.scale };
}

/** MapManager.WorldToGrid of the world point under a screen position */
export function screenToCell(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(cam, sx, sy);
  return { x: Math.floor(w.x), y: Math.floor(w.y) };
}
