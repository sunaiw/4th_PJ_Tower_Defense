// Which kind of device / pointer is in use. Two flags like the 10th Factory Line port:
//   mobileUi  - a coarse-pointer device (phone / tablet) or ?touch=1 / ?mobile=1: key hints are dropped, UI scale defaults larger,
//               the portrait "Rotate your device" notice applies, compact card labels.
//   isTouch   - the last pointer was a finger (or ?touch=1): the touch buttons (Cancel / SELL / APPROVE ...) are shown.
// The mouse and fingers are always both accepted.
export const InputMode = {
  mobileUi: false,
  isTouch: false,
  /** ?touch=1: the mouse acts as one finger (no hover, press-move-release) so touch play can be tried on a PC */
  forceTouch: false,
};

export interface InputModeProbe {
  search: string;
  coarse: boolean;
}

/** Reads the URL / media query once at start-up. */
export function initInputMode(p: InputModeProbe): void {
  const q = new URLSearchParams(p.search);
  InputMode.forceTouch = q.get("touch") === "1";
  InputMode.mobileUi = p.coarse || InputMode.forceTouch || q.get("mobile") === "1";
  InputMode.isTouch = InputMode.mobileUi;
}

export function setTouching(v: boolean): void {
  InputMode.isTouch = v || InputMode.forceTouch;
}

/** Mirrors the flags into <html> classes so CSS can hide key hints / show touch buttons. */
export function applyInputModeClasses(root: HTMLElement = document.documentElement): void {
  root.classList.toggle("mobile-ui", InputMode.mobileUi);
  root.classList.toggle("touching", InputMode.isTouch);
}
