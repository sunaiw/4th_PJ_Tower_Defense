// DOM side of the layout: writes the Layout numbers into CSS variables on <html> (every UI root inherits them) and reads the
// safe-area insets. The CSS never calls env() itself: the camera fit uses the same numbers, so HUD and field stay aligned.
import { parseSafeOverride, type EdgeInsets, type Layout, NO_INSETS } from "./layout";

/** env(safe-area-inset-*) in CSS px (0 on devices without a notch). `?safe=l,t,r,b` overrides it for tests. */
export function readSafeInsets(search: string = window.location.search): EdgeInsets {
  const forced = parseSafeOverride(new URLSearchParams(search).get("safe"));
  if (forced) return forced;
  if (typeof document === "undefined" || !document.body) return NO_INSETS;
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const px = (v: string): number => (Number.isFinite(parseFloat(v)) ? Math.max(0, parseFloat(v)) : 0);
  const insets = { top: px(cs.paddingTop), right: px(cs.paddingRight), bottom: px(cs.paddingBottom), left: px(cs.paddingLeft) };
  probe.remove();
  return insets;
}

export function applyLayoutVars(l: Layout, root: HTMLElement = document.documentElement): void {
  const s = root.style;
  const px = (n: number): string => `${Math.round(n * 100) / 100}px`;
  s.setProperty("--u", String(l.u));
  s.setProperty("--bar-h", px(l.topBar));
  s.setProperty("--bot-h", px(l.bottomBar));
  s.setProperty("--sat", px(l.insets.top));
  s.setProperty("--sab", px(l.insets.bottom));
  s.setProperty("--sal", px(l.insets.left));
  s.setProperty("--sar", px(l.insets.right));
  s.setProperty("--top-total", px(l.topBar + l.insets.top));
  s.setProperty("--bot-total", px(l.bottomBar + l.insets.bottom));
  s.setProperty("--reward-x", String(Math.round(l.rewardX)));
  // the pause menu is ~620 canvas units tall: shrink it on short screens so the whole menu (and its UI scale buttons) stays visible
  s.setProperty("--u-pause", String(Math.min(l.u, l.height / 640)));
  s.setProperty("--u-lobby", String(l.mobile ? Math.min(l.u, l.height / 820) : l.u));
}
