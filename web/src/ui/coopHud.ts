// CO-OP HUD additions (CoopHUD / OperatorAbilityManager OnGUI parts): player strip with Personal / Union / Transfer,
// ability bar, Union approval prompt and event banners. DOM only; reads GameState.
import { ABILITY_NAMES, GamePhase, getCooldownRemaining, getLoadout, type GameEvent, type GameState } from "../core";
import { isComboWindowOpenFor } from "../core/abilities";
import { InputMode } from "../input/inputMode";
import { t, tm, upper } from "../i18n";
import "./lobby.css";

const playerName = (i: number): string => (i === 1 ? t("coop.orange") : t("coop.blue"));
const BANNER_MS = 5000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  return e;
}

/** Touch buttons of the CO-OP HUD (the keyboard has F / G / T / 1 / 2 for the same actions). */
export interface CoopHudHandlers {
  onApprove(): void;
  onReject(): void;
  onTransfer(): void;
  /** tap on an ability slot (touch): starts targeting */
  onAbility(slot: number): void;
}

export class CoopHud {
  readonly root = el("div", "coop-hud", "coop-hud");
  private stripRow = el("div", "strip-row");
  private strip = el("div", "strip", "coop-strip");
  private transferBtn = el("button", "tbtn touch-only", "coop-transfer");
  private abil = el("div", "abil", "coop-abilities");
  private slots = [el("button", "slot", "coop-slot-0"), el("button", "slot", "coop-slot-1")];
  private comboText = el("span", "combo-text");
  private union = el("div", "union", "coop-union");
  private unionText = el("span", "union-text");
  private approveBtn = el("button", "tbtn touch-only", "coop-approve");
  private rejectBtn = el("button", "tbtn no touch-only", "coop-reject");
  private banners = el("div", "banners", "coop-banners");
  private live: { el: HTMLElement; until: number; text: (left: number) => string }[] = [];

  constructor(parent: HTMLElement, handlers: CoopHudHandlers = { onApprove() {}, onReject() {}, onTransfer() {}, onAbility() {} }) {
    this.transferBtn.textContent = t("touch.transfer");
    this.transferBtn.addEventListener("click", () => handlers.onTransfer());
    this.stripRow.append(this.strip, this.transferBtn);
    this.approveBtn.textContent = t("touch.approve");
    this.approveBtn.addEventListener("click", () => handlers.onApprove());
    this.rejectBtn.textContent = t("touch.reject");
    this.rejectBtn.addEventListener("click", () => handlers.onReject());
    this.union.append(this.unionText, this.approveBtn, this.rejectBtn);
    this.slots.forEach((b, i) =>
      b.addEventListener("click", () => {
        if (InputMode.isTouch) handlers.onAbility(i); // with a mouse the keys 1 / 2 fire at the cursor
      }),
    );
    this.abil.append(this.slots[0]!, this.slots[1]!, this.comboText);
    this.root.append(this.stripRow, this.abil, this.union, this.banners);
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }

  /** Banner for GameEvents (called for host and client alike). */
  onEvent(e: GameEvent, nowMs: number): void {
    switch (e.type) {
      case "comboTriggered":
        this.banner(t("coop.comboBanner", { name: upper(tm(e.name)) }), "combo", 2500, nowMs);
        break;
      case "outpostDown": {
        const who = upper(playerName(e.ownerId));
        this.banner((left) => t("coop.outpostDown", { who, left }), `down p${e.ownerId}`, BANNER_MS, nowMs);
        break;
      }
      case "siegeInbound": {
        const who = upper(playerName(e.ownerId));
        this.banner(t("coop.siege", { who, n: e.outpostNumber }), `siege p${e.ownerId}`, BANNER_MS, nowMs);
        break;
      }
      case "towersOffline": {
        const who = upper(playerName(e.ownerId));
        this.banner(t(e.count === 1 ? "coop.offlineOne" : "coop.offlineMany", { who, n: e.count }), `offline p${e.ownerId}`, 3000, nowMs);
        break;
      }
      default:
        break;
    }
  }

  private banner(text: string | ((left: number) => string), cls: string, ms: number, nowMs: number): void {
    const e = el("div", `banner ${cls}`);
    const fn = typeof text === "string" ? () => text : text;
    e.textContent = fn(Math.ceil(ms / 1000));
    this.banners.appendChild(e);
    this.live.push({ el: e, until: nowMs + ms, text: fn });
    while (this.live.length > 4) this.live.shift()!.el.remove();
  }

  private setText(e: HTMLElement, s: string): void {
    if (e.textContent !== s) e.textContent = s;
  }

  update(state: GameState, myId: number, nowMs: number, targeting: number | null = null): void {
    const me = myId === 1 ? 1 : 0;
    const c = state.coop;
    const touch = InputMode.mobileUi || InputMode.isTouch;
    this.setText(
      this.strip,
      t(touch ? "coop.stripTouch" : "coop.strip", {
        n: me + 1,
        color: upper(playerName(me)),
        personal: Math.floor(c.personalCost[me] ?? 0),
        union: Math.floor(c.unionPower),
        cap: c.unionCap,
        partner: Math.floor(c.personalCost[1 - me] ?? 0),
        left: c.transferRemaining,
      }),
    );
    this.strip.className = `strip p${me}`;

    // ability bar (Defense / Setup; both loadout slots with cooldown) + Sync Combo cue
    for (let s = 0; s < 2; s++) {
      const cd = getCooldownRemaining(state, me, s);
      const name = upper(tm(ABILITY_NAMES[getLoadout(state, me, s)]));
      // phones / touch: no key hints ("[1]"); tapping the slot starts targeting
      const label =
        cd > 0
          ? t(touch ? "coop.abilityCdTouch" : "coop.abilityCd", { slot: s + 1, name, cd: Math.ceil(cd) })
          : t(touch ? "coop.abilityReadyTouch" : "coop.abilityReady", { slot: s + 1, name });
      this.setText(this.slots[s]!, label);
      this.slots[s]!.classList.toggle("target", targeting === s);
    }
    const combo = isComboWindowOpenFor(state, me);
    this.setText(this.comboText, combo ? t("coop.comboReady") : "");
    this.abil.classList.toggle("combo", combo);
    this.abil.hidden = state.phase === GamePhase.GameOver;
    this.banners.hidden = state.phase === GamePhase.Reward; // the reward screen has its own heading

    // Union approval prompt
    const u = c.unionPending;
    if (u && state.phase === GamePhase.Setup) {
      const left = Math.max(0, Math.ceil(u.remaining));
      const req = upper(playerName(u.requesterId));
      this.union.hidden = false;
      const mine = u.requesterId === me;
      this.setText(this.unionText, mine ? t("coop.unionWaiting", { n: left }) : t(touch ? "coop.unionRequestTouch" : "coop.unionRequest", { who: req, n: left }));
      // APPROVE / REJECT: only the partner of the requester answers (touch; the keys F / G do the same)
      this.approveBtn.hidden = this.rejectBtn.hidden = mine;
    } else this.union.hidden = true;

    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i]!;
      const left = b.until - nowMs;
      if (left <= 0) {
        b.el.remove();
        this.live.splice(i, 1);
      } else this.setText(b.el, b.text(Math.ceil(left / 1000)));
    }
  }
}

