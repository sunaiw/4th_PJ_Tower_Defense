// Fullscreen for the pause menu. Only offered where the browser has it (iPhone Safari does not); landscape is locked when possible.
type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };

export function fullscreenSupported(): boolean {
  return typeof document !== "undefined" && document.fullscreenEnabled === true && typeof document.documentElement.requestFullscreen === "function";
}

export function isFullscreen(): boolean {
  return document.fullscreenElement !== null;
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) {
      (screen.orientation as LockableOrientation | undefined)?.unlock?.();
      await document.exitFullscreen();
      return;
    }
    await document.documentElement.requestFullscreen();
    try {
      await (screen.orientation as LockableOrientation | undefined)?.lock?.("landscape"); // refused on desktop / iOS: ignore
    } catch {
      /* not supported here */
    }
  } catch {
    /* the browser refused (no user gesture, policy): nothing to do */
  }
}
