// DOM pointer / keyboard -> Command. Presentation never mutates core state: every action is a Command via Session.dispatch.
// Mouse: Pointer Events with pointerType "mouse" behave exactly like the old mouse events (hover, left click, right click).
// Touch (pointerType "touch", or the mouse with ?touch=1): per-frame TouchInput -> TouchWorld (release-to-place, tap-select,
// pinch / two-finger pan). See spec.md 10.
import { CORE_GRID_POS, GamePhase, isInsideField, type Cell, type GameState, type TowerType } from "../core";
import { screenToCell, screenToWorld, type Camera } from "../render/camera";
import type { Session } from "../session";
import { InputMode, applyInputModeClasses, setTouching } from "./inputMode";
import { cardTypeAt, isCardAvailable, pickAt, resolveKey, resolveLeftClick, resolveRightClick, resolveTap, sellOffer, type InputAction, type TouchSelection } from "./mapping";
import { TouchInput } from "./touchInput";
import { TouchWorld } from "./touchWorld";

/** CO-OP: the touch side keeps showing its last touch position as the cursor for this long after the finger lifts */
export const TOUCH_CURSOR_HOLD_MS = 1500;

export interface InputOptions {
  /** two-finger gesture result (renderer.pinch) */
  onPinch?: (prevCenter: { x: number; y: number }, center: { x: number; y: number }, zoomFactor: number) => void;
}

export class InputController {
  hoverCell: Cell | null = null;
  /** mouse position / last touch position in world units (CO-OP cursor sync + ability targeting); null while off the canvas */
  cursorWorld: { x: number; y: number } | null = null;
  /** CO-OP match active: F / G approve / deny Union, T transfers, 1-2 fire abilities in Defense (set by main each frame) */
  coop = false;
  selected: TowerType | null = null;
  /** towers whose range ring was toggled on by left click (Tower.isRangeVisible) */
  readonly rangeTowerIds = new Set<number>();
  /** touch: the tower / Core picked by a tap (shows range ring + HP; a tower gets a SELL button) */
  touchSel: TouchSelection = null;
  /** touch + CO-OP: ability slot waiting for a tap on the field (Cancel aborts) */
  targeting: number | null = null;

  private readonly touch = new TouchInput();
  private readonly world = new TouchWorld();
  private touchHover = false;
  private cursorFromTouch = false;
  private lastFingerAt = -Infinity;
  private lastTouchEventAt = -Infinity;
  /** the sticky "hover" for HP text: the tapped tower / Core cell */
  private touchCell: Cell | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private session: Session,
    private getCamera: () => Camera,
    private notify: (msg: string) => void,
    /** a modal screen (title / tutorial / pause menu / game over) is up: the game ignores mouse and keys */
    private isBlocked: () => boolean = () => false,
    /** Esc hook, called when the game is not blocked. Return true if it consumed the key (e.g. opened the pause menu). */
    private onEscape: () => boolean = () => false,
    private opts: InputOptions = {},
  ) {
    canvas.addEventListener("pointermove", (e) => this.onPointerMove(e));
    canvas.addEventListener("pointerleave", (e) => {
      if (this.isFinger(e)) return;
      this.hoverCell = null;
      this.cursorWorld = null;
    });
    canvas.addEventListener("pointerdown", (e) => this.onPointerDown(e));
    canvas.addEventListener("pointerup", (e) => {
      if (this.isFinger(e)) {
        const p = this.local(e);
        this.touch.up(e.pointerId, p.x, p.y);
      }
    });
    canvas.addEventListener("pointercancel", (e) => {
      if (this.isFinger(e)) this.touch.cancel(e.pointerId);
    });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      // a long press on a phone raises contextmenu: never sell with it (the plan forbids a long-press sell)
      if (InputMode.forceTouch || (e as PointerEvent).pointerType === "touch" || performance.now() - this.lastTouchEventAt < 1000) return;
      if (this.isBlocked()) return;
      this.updateHover(e);
      this.run(resolveRightClick(this.session.state, this.selected, this.hoverCell));
    });
    // a second finger landing on the HUD (a button) interrupts the finger that is placing
    window.addEventListener(
      "pointerdown",
      (e) => {
        if (e.pointerType === "touch" && e.target !== canvas) this.touch.interrupt();
      },
      true,
    );
    window.addEventListener("keydown", (e) => this.onKey(e));
  }

  /** a finger: a touch pointer, or the mouse in ?touch=1 */
  private isFinger(e: PointerEvent): boolean {
    return e.pointerType === "touch" || (InputMode.forceTouch && e.pointerType === "mouse");
  }

  private local(e: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.isFinger(e)) {
      if (e.pointerType === "touch") {
        this.lastTouchEventAt = performance.now();
        setTouching(true);
        applyInputModeClasses();
      }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (this.isBlocked()) return;
      const p = this.local(e);
      this.touch.down(e.pointerId, p.x, p.y);
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* the pointer is already gone */
      }
      return;
    }
    if (e.pointerType === "mouse" && InputMode.isTouch && !InputMode.forceTouch) {
      setTouching(false);
      applyInputModeClasses();
    }
    if (this.isBlocked()) return;
    this.updateHover(e);
    if (e.button === 0) this.run(resolveLeftClick(this.session.state, this.selected, this.hoverCell));
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.isFinger(e)) {
      const p = this.local(e);
      this.touch.move(e.pointerId, p.x, p.y);
      return;
    }
    this.updateHover(e);
  }

  private updateHover(e: MouseEvent): void {
    const p = this.local(e);
    const c = screenToCell(this.getCamera(), p.x, p.y);
    this.hoverCell = isInsideField(c.x, c.y) ? c : null;
    this.cursorWorld = screenToWorld(this.getCamera(), p.x, p.y);
    this.cursorFromTouch = false;
    this.touchHover = false;
  }

  /** is a screen point (canvas px) over something other than the canvas (HUD bar, button, panel)? */
  private isOverUi(x: number, y: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const el = document.elementFromPoint(x + rect.left, y + rect.top);
    return el !== null && el !== this.canvas;
  }

  /** Per frame (main loop, before the preview is computed): runs the touch state machine. `nowMs` is the wall clock. */
  frame(nowMs: number): void {
    if (this.isBlocked()) {
      this.touch.clear();
      this.touch.step(); // consume
      this.world.reset();
    } else {
      const state = this.session.state;
      const f = this.touch.step();
      const step = this.world.update(f, {
        camera: this.getCamera(),
        placing: this.selected !== null && this.targeting === null && state.phase !== GamePhase.GameOver,
        isOverUi: (x, y) => this.isOverUi(x, y),
        insideField: isInsideField,
      });
      if (step.pinch) this.opts.onPinch?.(step.pinch.prevCenter, step.pinch.center, step.pinch.zoomFactor);
      if (step.fingerWorld) {
        this.cursorWorld = step.fingerWorld;
        this.cursorFromTouch = true;
        this.lastFingerAt = nowMs;
      }
      const o = step.outcome;
      if (o.kind === "place" && this.selected !== null) {
        this.session.dispatch({ type: "placeTower", towerType: this.selected, cell: o.cell });
      } else if (o.kind === "tap") {
        if (this.targeting !== null) {
          this.session.dispatch({ type: "useAbility", slot: this.targeting, position: o.world });
          this.targeting = null;
        } else {
          this.setTouchSelection(resolveTap(this.touchSel, pickAt(state, o.world, o.radiusWorld)));
        }
      }
    }
    // the placement preview borrows hoverCell (so the preview code needs no change); the mouse hover is left alone otherwise
    const pc = this.world.previewing ? this.world.previewCell : null;
    if (pc) {
      this.hoverCell = pc;
      this.touchHover = true;
    } else if (this.touchHover) {
      this.hoverCell = null;
      this.touchHover = false;
    }
    if (this.cursorFromTouch && !this.touch.active && nowMs - this.lastFingerAt > TOUCH_CURSOR_HOLD_MS) {
      this.cursorWorld = null;
      this.cursorFromTouch = false;
    }
  }

  private setTouchSelection(sel: TouchSelection): void {
    this.touchSel = sel;
    this.rangeTowerIds.clear();
    this.touchCell = null;
    if (!sel) return;
    if (sel.kind === "tower") {
      this.rangeTowerIds.add(sel.towerId);
      const t = this.session.state.towers.find((x) => x.id === sel.towerId);
      if (t) this.touchCell = { x: t.cell.x, y: t.cell.y };
    } else this.touchCell = { x: CORE_GRID_POS.x, y: CORE_GRID_POS.y };
  }

  /** Cell whose HP / range text stays on after a tap (acts as a sticky hover); null when nothing is picked. */
  get inspectCell(): Cell | null {
    return this.touchCell;
  }

  /** SELL button data for the tapped tower (Setup, sellable, own tower): null when there is nothing to sell. */
  get sellTarget(): { towerId: number; refund: number; x: number; y: number } | null {
    const sel = this.touchSel;
    if (!sel || sel.kind !== "tower") return null;
    const o = sellOffer(this.session.state, sel.towerId, this.session.playerId);
    const t = this.session.state.towers.find((x) => x.id === sel.towerId && !x.dead);
    return o && t ? { towerId: t.id, refund: o.refund, x: t.pos.x, y: t.pos.y } : null;
  }

  /** The SELL button */
  sellSelected(): void {
    const s = this.sellTarget;
    if (!s || this.isBlocked()) return;
    this.session.dispatch({ type: "sellTower", towerId: s.towerId });
    this.setTouchSelection(null);
  }

  /** Something is selected / pending: the Cancel button has something to undo. */
  get hasSelection(): boolean {
    return this.selected !== null || this.touchSel !== null || this.targeting !== null || this.rangeTowerIds.size > 0;
  }

  /** Esc / the Cancel button: clears the card, the tapped tower, range rings and ability targeting. */
  cancelSelection(): void {
    this.selected = null;
    this.targeting = null;
    this.setTouchSelection(null);
    this.rangeTowerIds.clear();
  }

  /** CO-OP touch: tap on an ability slot starts targeting; the next tap on the field fires it there. */
  beginTargeting(slot: number): void {
    if (this.isBlocked()) return;
    if (this.session.state.phase !== GamePhase.Defense) {
      this.notify("Abilities can only be used during the Defense phase");
      return;
    }
    this.selected = null;
    this.setTouchSelection(null);
    this.targeting = this.targeting === slot ? null : slot;
  }

  /** Card click / number key. Clicking the selected card again deselects it. */
  selectCard(type: TowerType): void {
    const state = this.session.state;
    if (!isCardAvailable(state, type)) {
      this.notify(state.phase === GamePhase.Setup || state.phase === GamePhase.Defense ? "This item is not available now" : "Not available now");
      return;
    }
    this.selected = this.selected === type ? null : type;
    if (this.selected !== null) {
      this.targeting = null;
      if (this.touchSel) this.setTouchSelection(null);
    }
  }

  /** Drops a selection that is no longer valid (phase change, placement limit reached, game over). */
  sync(): void {
    const state = this.session.state;
    if (this.selected !== null && !isCardAvailable(state, this.selected)) this.selected = null;
    if (this.targeting !== null && state.phase !== GamePhase.Defense) this.targeting = null;
    if (this.touchSel?.kind === "tower") {
      const id = this.touchSel.towerId;
      if (!state.towers.some((t) => t.id === id && !t.dead)) this.setTouchSelection(null);
    }
    for (const id of this.rangeTowerIds) {
      if (!state.towers.some((t) => t.id === id && !t.dead)) this.rangeTowerIds.delete(id);
    }
  }

  reset(): void {
    this.selected = null;
    this.hoverCell = null;
    this.targeting = null;
    this.touchSel = null;
    this.touchCell = null;
    this.rangeTowerIds.clear();
    this.touch.clear();
    this.world.reset();
  }

  private run(a: InputAction): void {
    switch (a.kind) {
      case "command":
        this.session.dispatch(a.cmd);
        break;
      case "toggleRange":
        if (!this.rangeTowerIds.delete(a.towerId)) this.rangeTowerIds.add(a.towerId);
        break;
      case "select":
        this.selected = a.towerType;
        break;
      case "none":
        break;
    }
  }

  /** CO-OP keys (CoopInputHandler): returns true when the key was consumed. */
  private onCoopKey(e: KeyboardEvent, state: GameState): boolean {
    const key = e.key.toLowerCase();
    if (key === "f" || key === "g") {
      this.session.dispatch({ type: "respondUnion", approve: key === "f" });
      return true;
    }
    if (key === "t") {
      this.session.dispatch({ type: "transferCost" });
      return true;
    }
    if (state.phase === GamePhase.Defense && (key === "1" || key === "2")) {
      const pos = this.cursorWorld ?? { x: 0, y: 0 };
      this.session.dispatch({ type: "useAbility", slot: key === "1" ? 0 : 1, position: pos });
      return true;
    }
    // the speed / pause keys belong to the host only (the client mirrors the host's pace)
    if ((key === "p" || key === " " || key === "enter") && this.session.role === "client") return true;
    return false;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === "Escape") {
      // the pause menu is owned by the app: it closes itself / opens when nothing is selected (see main.ts)
      if (this.onEscape()) {
        e.preventDefault();
        return;
      }
    }
    if (this.isBlocked()) return;
    const state = this.session.state;
    if (this.coop && this.onCoopKey(e, state)) return;
    const k = resolveKey(e.key, state.phase);
    if (!k) return;
    switch (k.kind) {
      case "selectCard": {
        const type = cardTypeAt(state, k.index);
        if (type !== null) this.selectCard(type);
        break;
      }
      case "deselect":
        this.cancelSelection();
        break;
      case "startWave":
        e.preventDefault();
        this.session.dispatch({ type: "startWave" });
        break;
      case "togglePause":
        this.session.togglePause();
        break;
      case "cycleSpeed":
        this.session.cycleSpeed();
        break;
      case "pickReward":
        this.session.dispatch({ type: "pickReward", index: k.index });
        break;
    }
  }
}
