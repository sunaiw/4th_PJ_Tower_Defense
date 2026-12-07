// Touch buttons over the field: Cancel (bottom right, only while something is selected), the SELL button next to a tapped tower,
// and the "tap the field" hint while a CO-OP ability waits for its target. DOM only; the logic lives in InputController.
import { ABILITY_NAMES, getLoadout, type GameState } from "../core";
import { InputMode } from "../input/inputMode";
import type { InputController } from "../input/controller";
import { worldToScreen, type Camera } from "../render/camera";
import { t, tm, upper } from "../i18n";
import "./hud.css";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  return e;
}

/** Where the SELL button goes: above the tower (below it when there is no room), clamped into the usable area. Pure. */
export function sellButtonPos(
  tower: { x: number; y: number },
  usable: { x0: number; y0: number; x1: number; y1: number },
  cellPx: number,
  size: { w: number; h: number } = { w: 96, h: 44 },
): { x: number; y: number } {
  const gap = 6;
  let y = tower.y - cellPx * 0.5 - gap - size.h;
  if (y < usable.y0) y = tower.y + cellPx * 0.5 + gap;
  y = Math.min(Math.max(y, usable.y0), usable.y1 - size.h);
  const x = Math.min(Math.max(tower.x, usable.x0 + size.w / 2), usable.x1 - size.w / 2);
  return { x, y };
}

export class TouchControls {
  readonly root = el("div", undefined, "touch-controls");
  private cancel = el("button", "btn", "touch-cancel");
  private sell = el("button", "btn", "touch-sell");
  private hint = el("div", undefined, "touch-hint");

  constructor(parent: HTMLElement, private input: InputController) {
    this.cancel.textContent = t("ui.cancel");
    this.cancel.addEventListener("click", () => this.input.cancelSelection());
    this.sell.addEventListener("click", () => this.input.sellSelected());
    this.cancel.hidden = this.sell.hidden = this.hint.hidden = true;
    this.root.append(this.hint, this.sell, this.cancel);
    this.root.classList.add("touch-only");
    parent.appendChild(this.root);
  }

  /** Per frame. `visible` = in game and not blocked by a modal screen. */
  update(visible: boolean, state: GameState, cam: Camera, playerId: number): void {
    const show = visible && InputMode.isTouch;
    this.root.hidden = !show;
    if (!show) return;
    const inp = this.input;
    this.cancel.hidden = !inp.hasSelection;

    const target = inp.sellTarget;
    this.sell.hidden = !target || inp.selected !== null;
    if (target && !this.sell.hidden) {
      const label = t("touch.sell", { n: target.refund });
      if (this.sell.textContent !== label) this.sell.textContent = label;
      const p = worldToScreen(cam, target.x, target.y);
      const pos = sellButtonPos(p, cam.usable, cam.scale, { w: this.sell.offsetWidth || 96, h: this.sell.offsetHeight || 44 });
      this.sell.style.left = `${pos.x}px`;
      this.sell.style.top = `${pos.y}px`;
    }

    const slot = inp.targeting;
    this.hint.hidden = slot === null;
    if (slot !== null) {
      const me = playerId === 1 ? 1 : 0;
      const name = upper(tm(ABILITY_NAMES[getLoadout(state, me, slot)]));
      const text = t("touch.targetHint", { name });
      if (this.hint.textContent !== text) this.hint.textContent = text;
    }
  }
}
