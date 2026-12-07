// HUD / camera layout metrics (pure, no DOM). One source of truth: the DOM HUD (CSS variables), the lobby / screens and the
// camera fit all read the same Layout, so a UI scale change keeps the HUD bars and the field aligned.
// Unity's CanvasScaler (reference 1920x1080, match 0.5) gives u = sqrt(W/1920 * H/1080); the UI scale multiplies it.
import { HUD_BAR_HEIGHT } from "../core";

/** UI scale choices (pause menu). */
export const SCALE_STEPS: readonly number[] = [0.8, 1, 1.25, 1.5, 1.75, 2];
/** Default UI scale: phones / tablets start larger than PC. */
export const defaultScale = (mobile: boolean): number => (mobile ? 1.5 : 1);
/** Smallest height (CSS px) of the bottom bar on touch devices, so the cards / buttons stay tappable (about 40 px). */
export const TOUCH_MIN_BOTTOM_BAR = 44;

export interface EdgeInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const NO_INSETS: EdgeInsets = { left: 0, right: 0, top: 0, bottom: 0 };

export interface UsableRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Layout {
  width: number;
  height: number;
  uiScale: number;
  mobile: boolean;
  /** CSS px per Unity canvas unit (CanvasScaler factor x UI scale) */
  u: number;
  /** height of the top bar content (without the safe-area inset) */
  topBar: number;
  /** height of the bottom bar content (without the safe-area inset); at least TOUCH_MIN_BOTTOM_BAR on touch devices */
  bottomBar: number;
  insets: EdgeInsets;
  /** the canvas area not covered by the bars / the safe-area insets: the camera fits and clamps the field into it */
  usable: UsableRect;
  /** x offset (Unity units from the centre) of the outer reward cards: 600, narrowed so three cards fit narrow screens */
  rewardX: number;
}

/** CanvasScaler factor sqrt(W/1920 * H/1080) */
export function canvasScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 0;
  return Math.sqrt((width / 1920) * (height / 1080));
}

/** HUDManager.BarHeight scaled like the Unity CanvasScaler and the UI scale. */
export function hudBarPx(width: number, height: number, uiScale = 1): number {
  return HUD_BAR_HEIGHT * canvasScale(width, height) * uiScale;
}

export function computeLayout(width: number, height: number, uiScale = 1, mobile = false, insets: EdgeInsets = NO_INSETS): Layout {
  const u = canvasScale(width, height) * uiScale;
  const topBar = HUD_BAR_HEIGHT * u;
  const bottomBar = Math.max(topBar, mobile ? TOUCH_MIN_BOTTOM_BAR : 0);
  const usable: UsableRect = {
    x0: insets.left,
    x1: width - insets.right,
    y0: insets.top + topBar,
    y1: height - insets.bottom - bottomBar,
  };
  const rewardX = u > 0 ? Math.max(340, Math.min(600, width / (2 * u) - 190)) : 600;
  return { width, height, uiScale, mobile, u, topBar, bottomBar, insets, usable, rewardX };
}

/** Index of the scale step closest to `value`. */
export function nearestStep(value: number): number {
  let best = 0;
  for (let i = 1; i < SCALE_STEPS.length; i++) if (Math.abs(SCALE_STEPS[i] - value) < Math.abs(SCALE_STEPS[best] - value)) best = i;
  return best;
}

/** Next (dir = 1) or previous (dir = -1) scale step, clamped at both ends. */
export function stepScale(value: number, dir: 1 | -1): number {
  return SCALE_STEPS[Math.min(SCALE_STEPS.length - 1, Math.max(0, nearestStep(value) + dir))];
}

/**
 * Safe-area insets in CSS px from a safeArea rect (origin top-left, like env(safe-area-inset-*)'s containing rect).
 * Empty / invalid input gives zero insets.
 */
export function safeInsets(safe: { x: number; y: number; width: number; height: number }, screenW: number, screenH: number): EdgeInsets {
  if (screenW <= 0 || screenH <= 0 || safe.width <= 1 || safe.height <= 1) return NO_INSETS;
  return {
    left: Math.max(0, safe.x),
    top: Math.max(0, safe.y),
    right: Math.max(0, screenW - (safe.x + safe.width)),
    bottom: Math.max(0, screenH - (safe.y + safe.height)),
  };
}

/** `?safe=l,t,r,b` (CSS px): a test override for the safe-area insets (headless browsers have none). */
export function parseSafeOverride(value: string | null): EdgeInsets | null {
  if (!value) return null;
  const n = value.split(",").map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x) || x < 0)) return null;
  return { left: n[0], top: n[1], right: n[2], bottom: n[3] };
}

// ---------------------------------------------------------------- persistence (localStorage "tower-defense.ui_scale")
export const UI_SCALE_KEY = "tower-defense.ui_scale";

export function loadUiScale(storage: Pick<Storage, "getItem"> | null, mobile: boolean): number {
  try {
    const raw = storage?.getItem(UI_SCALE_KEY);
    if (raw != null) {
      const v = Number(raw);
      if (Number.isFinite(v) && v > 0) return SCALE_STEPS[nearestStep(v)];
    }
  } catch {
    /* storage blocked: fall through to the default */
  }
  return defaultScale(mobile);
}

export function saveUiScale(storage: Pick<Storage, "setItem"> | null, value: number): boolean {
  try {
    storage?.setItem(UI_SCALE_KEY, String(value));
    return storage != null;
  } catch {
    return false;
  }
}
