// Camera fit math (pure). Port of CameraFitter.cs: the whole play field is fitted into the canvas without being
// hidden by the HUD top/bottom bars; handled in CSS pixels (the renderer applies devicePixelRatio itself).
import { CAMERA_MARGIN, FIELD_MAX, FIELD_MIN, HUD_BAR_HEIGHT } from "../core";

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

export interface Camera {
  /** CSS px per world unit */
  scale: number;
  /** world point shown at the canvas centre */
  cx: number;
  cy: number;
  /** canvas size in CSS px */
  width: number;
  height: number;
}

/**
 * HUDManager.BarHeight scaled like the Unity CanvasScaler (reference 1920x1080, match 0.5 => geometric mean of both ratios).
 * The DOM HUD uses the same value for its bar height, so the camera and HUD agree.
 */
export function hudBarPx(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  const scaleFactor = Math.sqrt((width / 1920) * (height / 1080));
  return HUD_BAR_HEIGHT * scaleFactor;
}

/** CameraFitter.Fit */
export function fitCamera(width: number, height: number, bounds: Bounds = FIELD_WORLD_BOUNDS, margin: number = CAMERA_MARGIN): Camera {
  const fw = bounds.maxX - bounds.minX;
  const fh = bounds.maxY - bounds.minY;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  if (width <= 0 || height <= 0 || fw <= 0 || fh <= 0) return { scale: 1, cx, cy, width, height };
  const aspect = width / height;
  const sizeForWidth = fw * 0.5 / aspect;
  const usableHeightRatio = Math.min(Math.max(1 - (2 * hudBarPx(width, height)) / height, 0.1), 1);
  const sizeForHeight = (fh * 0.5) / usableHeightRatio;
  const orthoSize = Math.max(sizeForWidth, sizeForHeight) * margin; // half of the visible world height
  return { scale: height / (2 * orthoSize), cx, cy, width, height };
}

export function worldToScreen(cam: Camera, wx: number, wy: number): { x: number; y: number } {
  return { x: cam.width / 2 + (wx - cam.cx) * cam.scale, y: cam.height / 2 - (wy - cam.cy) * cam.scale };
}

export function screenToWorld(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: cam.cx + (sx - cam.width / 2) / cam.scale, y: cam.cy - (sy - cam.height / 2) / cam.scale };
}

/** MapManager.WorldToGrid of the world point under a screen position */
export function screenToCell(cam: Camera, sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(cam, sx, sy);
  return { x: Math.floor(w.x), y: Math.floor(w.y) };
}
