// DOM mouse / keyboard -> Command. Presentation never mutates core state: every action is a Command via Session.dispatch.
import { GamePhase, isInsideField, type Cell, type GameState, type TowerType } from "../core";
import { screenToCell, screenToWorld, type Camera } from "../render/camera";
import type { Session } from "../session";
import { cardTypeAt, isCardAvailable, resolveKey, resolveLeftClick, resolveRightClick, type InputAction } from "./mapping";

export class InputController {
  hoverCell: Cell | null = null;
  /** mouse position in world units (CO-OP cursor sync + ability targeting); null while off the canvas */
  cursorWorld: { x: number; y: number } | null = null;
  /** CO-OP match active: F / G approve / deny Union, T transfers, 1-2 fire abilities in Defense (set by main each frame) */
  coop = false;
  selected: TowerType | null = null;
  /** towers whose range ring was toggled on by left click (Tower.isRangeVisible) */
  readonly rangeTowerIds = new Set<number>();

  constructor(
    private canvas: HTMLCanvasElement,
    private session: Session,
    private getCamera: () => Camera,
    private notify: (msg: string) => void,
    /** a modal screen (title / tutorial / pause menu / game over) is up: the game ignores mouse and keys */
    private isBlocked: () => boolean = () => false,
    /** Esc hook, called when the game is not blocked. Return true if it consumed the key (e.g. opened the pause menu). */
    private onEscape: () => boolean = () => false,
  ) {
    canvas.addEventListener("mousemove", (e) => this.updateHover(e));
    canvas.addEventListener("mouseleave", () => {
      this.hoverCell = null;
      this.cursorWorld = null;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (this.isBlocked()) return;
      this.updateHover(e);
      if (e.button === 0) this.run(resolveLeftClick(this.session.state, this.selected, this.hoverCell));
    });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (this.isBlocked()) return;
      this.updateHover(e);
      this.run(resolveRightClick(this.session.state, this.selected, this.hoverCell));
    });
    window.addEventListener("keydown", (e) => this.onKey(e));
  }

  private updateHover(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const c = screenToCell(this.getCamera(), e.clientX - rect.left, e.clientY - rect.top);
    this.hoverCell = isInsideField(c.x, c.y) ? c : null;
    this.cursorWorld = screenToWorld(this.getCamera(), e.clientX - rect.left, e.clientY - rect.top);
  }

  /** Card click / number key. Clicking the selected card again deselects it. */
  selectCard(type: TowerType): void {
    const state = this.session.state;
    if (!isCardAvailable(state, type)) {
      this.notify(state.phase === GamePhase.Setup || state.phase === GamePhase.Defense ? "This item is not available now" : "Not available now");
      return;
    }
    this.selected = this.selected === type ? null : type;
  }

  /** Drops a selection that is no longer valid (phase change, placement limit reached, game over). */
  sync(): void {
    const state = this.session.state;
    if (this.selected !== null && !isCardAvailable(state, this.selected)) this.selected = null;
    for (const id of this.rangeTowerIds) {
      if (!state.towers.some((t) => t.id === id && !t.dead)) this.rangeTowerIds.delete(id);
    }
  }

  reset(): void {
    this.selected = null;
    this.hoverCell = null;
    this.rangeTowerIds.clear();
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
        this.selected = null;
        this.rangeTowerIds.clear();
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
