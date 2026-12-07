// CO-OP HUD additions (CoopHUD / OperatorAbilityManager OnGUI parts): player strip with Personal / Union / Transfer,
// ability bar, Union approval prompt and event banners. DOM only; reads GameState.
import { ABILITY_NAMES, GamePhase, getCooldownRemaining, getLoadout, type GameEvent, type GameState } from "../core";
import { isComboWindowOpenFor } from "../core/abilities";
import "./lobby.css";

const PLAYER_NAME = ["BLUE", "ORANGE"] as const;
const BANNER_MS = 5000;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  return e;
}

export class CoopHud {
  readonly root = el("div", "coop-hud", "coop-hud");
  private strip = el("div", "strip", "coop-strip");
  private abil = el("div", "abil", "coop-abilities");
  private union = el("div", "union", "coop-union");
  private banners = el("div", "banners", "coop-banners");
  private live: { el: HTMLElement; until: number; text: (left: number) => string }[] = [];

  constructor(parent: HTMLElement) {
    this.root.append(this.strip, this.abil, this.union, this.banners);
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  setLayout(u: number): void {
    this.root.style.setProperty("--u", String(u));
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }

  /** Banner for GameEvents (called for host and client alike). */
  onEvent(e: GameEvent, nowMs: number): void {
    switch (e.type) {
      case "comboTriggered":
        this.banner(`SYNC COMBO: ${e.name.toUpperCase()}`, "combo", 2500, nowMs);
        break;
      case "outpostDown": {
        const who = PLAYER_NAME[e.ownerId === 1 ? 1 : 0];
        this.banner((left) => `${who} OUTPOST DOWN - RESCUE IT! ${left}s`, `down p${e.ownerId}`, BANNER_MS, nowMs);
        break;
      }
      case "siegeInbound": {
        const who = PLAYER_NAME[e.ownerId === 1 ? 1 : 0];
        this.banner(`SIEGE INBOUND - ${who} OUTPOST #${e.outpostNumber}`, `siege p${e.ownerId}`, BANNER_MS, nowMs);
        break;
      }
      case "towersOffline": {
        const who = PLAYER_NAME[e.ownerId === 1 ? 1 : 0];
        this.banner(`${e.count} ${who} TOWER${e.count === 1 ? "" : "S"} OFFLINE`, `offline p${e.ownerId}`, 3000, nowMs);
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

  update(state: GameState, myId: number, nowMs: number): void {
    const me = myId === 1 ? 1 : 0;
    const c = state.coop;
    this.setText(
      this.strip,
      `YOU: PLAYER ${me + 1} (${PLAYER_NAME[me]})   PERSONAL ${Math.floor(c.personalCost[me] ?? 0)}   UNION ${Math.floor(c.unionPower)}/${c.unionCap}   ` +
        `PARTNER ${Math.floor(c.personalCost[1 - me] ?? 0)}   TRANSFER (T) ${c.transferRemaining} left`,
    );
    this.strip.className = `strip p${me}`;

    // ability bar (Defense / Setup; both loadout slots with cooldown) + Sync Combo cue
    const parts: string[] = [];
    for (let s = 0; s < 2; s++) {
      const cd = getCooldownRemaining(state, me, s);
      parts.push(`[${s + 1}] ${ABILITY_NAMES[getLoadout(state, me, s)].toUpperCase()} ${cd > 0 ? `${Math.ceil(cd)}s` : "READY"}`);
    }
    const combo = isComboWindowOpenFor(state, me);
    if (combo) parts.push("SYNC COMBO READY!");
    this.setText(this.abil, parts.join("    "));
    this.abil.classList.toggle("combo", combo);
    this.abil.hidden = state.phase === GamePhase.GameOver;
    this.banners.hidden = state.phase === GamePhase.Reward; // the reward screen has its own heading

    // Union approval prompt
    const u = c.unionPending;
    if (u && state.phase === GamePhase.Setup) {
      const left = Math.max(0, Math.ceil(u.remaining));
      const req = PLAYER_NAME[u.requesterId === 1 ? 1 : 0];
      this.union.hidden = false;
      this.setText(
        this.union,
        u.requesterId === me ? `WAITING FOR PARTNER TO APPROVE UNION TOWER... ${left}s` : `${req} REQUESTS A UNION TOWER - APPROVE (F) / DENY (G) - ${left}s`,
      );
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

