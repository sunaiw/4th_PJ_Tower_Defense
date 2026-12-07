// DOM HUD overlay. Content follows HUDManager.cs (top bar: WAVE / PHASE / COST, bottom bar: tower cards + reward chips,
// Wave Start button, toast) and GameSpeedController.cs (speed / pause buttons). Reads GameState only.
import {
  GamePhase,
  REWARD_SHORT_NAMES,
  RewardType,
  TOWER_DEFINITIONS,
  TOWER_STATS,
  canAffordPlacement,
  getMaxCostForWave,
  getPlacementCost,
  type GameState,
  type TowerType,
} from "../core";
import { InputMode } from "../input/inputMode";
import { isCardAvailable } from "../input/mapping";
import { t, tm } from "../i18n";
import "./hud.css";

/** HUDManager.ToastDuration */
export const TOAST_DURATION_MS = 1600;

/** HUDManager.RewardIndicatorDefs (reward chips shown once the count is >= 1) */
const REWARD_CHIPS: readonly RewardType[] = [
  RewardType.IncreaseTowerDamage,
  RewardType.IncreaseTowerFireRate,
  RewardType.IncreaseTowerRange,
  RewardType.IncreaseTowerMaxHP,
  RewardType.IncreaseTowerArmor,
  RewardType.FrostAction,
  RewardType.PiercingShot,
];

export interface HudHandlers {
  onSelectCard(type: TowerType): void;
  onStartWave(): void;
  onCycleSpeed(): void;
  onTogglePause(): void;
  onMenu(): void;
}

/** HUDManager.UpdateCardState label rules. Pure, unit-tested. */
export function cardLabel(state: Pick<GameState, "wave" | "placedCounts">, type: TowerType): string {
  const def = TOWER_DEFINITIONS.find((d) => d.type === type)!;
  const name = tm(def.displayName);
  if (state.wave < def.unlockWave) return t("hud.cardLocked", { name, n: def.unlockWave });
  if (def.maxPerSetup > 0) {
    const left = Math.max(0, def.maxPerSetup - (state.placedCounts[type] ?? 0));
    return left > 0 ? t("hud.cardLeft", { name, n: left }) : t("hud.cardMax", { name });
  }
  return t("hud.cardCost", { name, n: def.cost });
}

/** Phone label: just the number (cost / remaining count) or the unlock wave, next to the icon. */
export function cardLabelCompact(state: Pick<GameState, "wave" | "placedCounts">, type: TowerType): string {
  const def = TOWER_DEFINITIONS.find((d) => d.type === type)!;
  if (state.wave < def.unlockWave) return `W${def.unlockWave}`;
  if (def.maxPerSetup > 0) return String(Math.max(0, def.maxPerSetup - (state.placedCounts[type] ?? 0)));
  return String(def.cost);
}

export function formatSpeed(speed: number): string {
  return Number.isInteger(speed) ? String(speed) : String(Math.round(speed * 10) / 10);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  return e;
}

export class Hud {
  readonly root: HTMLElement;
  private waveText = el("span", "stat", "wave-text");
  private phaseText = el("span", "stat", "phase-text");
  private lifeText = el("span", "stat", "life-text");
  private costText = el("span", "stat", "cost-text");
  private startBtn = el("button", "btn", "wave-start");
  private speedBtn = el("button", "btn", "speed-btn");
  private pauseBtn = el("button", "btn", "pause-btn");
  private toastEl = el("div", undefined, "toast");
  private rewardInd = el("div", undefined, "reward-ind");
  private cards = new Map<TowerType, { root: HTMLElement; label: HTMLElement }>();
  private menuBtn = el("button", "btn", "menu-btn");
  private toastTimer = 0;

  constructor(parent: HTMLElement, handlers: HudHandlers) {
    this.root = el("div", undefined, "hud");
    parent.appendChild(this.root);

    const top = el("div", "bar top");
    const grow = el("span", "grow");
    top.append(this.waveText, this.phaseText, grow, this.lifeText, this.costText);

    this.startBtn.textContent = t("hud.waveStart");
    this.startBtn.addEventListener("click", () => handlers.onStartWave());

    const bottom = el("div", "bar bottom");
    TOWER_DEFINITIONS.forEach((def, i) => {
      const card = el("div", "card");
      const key = el("span", "key");
      key.textContent = String(i + 1);
      const img = el("img");
      img.src = `art/${TOWER_STATS[def.type].sprite}`;
      img.alt = "";
      const label = el("span", "label");
      card.append(key, img, label);
      card.addEventListener("click", () => handlers.onSelectCard(def.type));
      bottom.appendChild(card);
      this.cards.set(def.type, { root: card, label });
    });
    const grow2 = el("span", "grow");
    const speedBox = el("div", undefined, "speed-box");
    this.speedBtn.addEventListener("click", () => handlers.onCycleSpeed());
    this.pauseBtn.addEventListener("click", () => handlers.onTogglePause());
    this.menuBtn.textContent = t("hud.menu");
    this.menuBtn.title = t("hud.menuTitle");
    this.menuBtn.addEventListener("click", () => handlers.onMenu());
    speedBox.append(this.speedBtn, this.pauseBtn, this.menuBtn);
    bottom.append(grow2, speedBox);

    this.toastEl.hidden = true;
    this.root.append(top, this.startBtn, this.toastEl, this.rewardInd, bottom);
    this.speedBtn.title = t("hud.speedTitle");
    this.pauseBtn.title = t("hud.pauseTitle");
  }

  toast(message: string): void {
    this.toastEl.textContent = tm(message);
    this.toastEl.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), TOAST_DURATION_MS);
  }

  private setText(e: HTMLElement, s: string): void {
    if (e.textContent !== s) e.textContent = s;
  }

  /** CO-OP: the Personal / Union strip replaces COST; the client has no Wave Start / speed / pause (host-only). */
  update(state: GameState, selected: TowerType | null, speed: number, paused: boolean, coop: { playerId: number; isClient: boolean } | null = null): void {
    this.setText(this.waveText, t("hud.wave", { n: state.wave }));
    this.setText(this.lifeText, t("hud.life", { a: state.life, b: state.initialLife }));
    this.costText.hidden = coop !== null;
    if (!coop) this.setText(this.costText, t("hud.cost", { a: state.cost, b: getMaxCostForWave(state.wave) }));

    const phase = state.phase;
    const phaseName = [t("hud.phase.setup"), t("hud.phase.defense"), t("hud.phase.reward"), ""][phase];
    this.setText(this.phaseText, phase === GamePhase.GameOver ? "" : t("hud.phase", { name: phaseName }));
    this.phaseText.classList.toggle("defense", phase === GamePhase.Defense);
    this.phaseText.classList.toggle("reward", phase === GamePhase.Reward);

    this.startBtn.hidden = phase !== GamePhase.Setup || !!coop?.isClient;
    this.speedBtn.hidden = this.pauseBtn.hidden = !!coop?.isClient;

    for (const [type, c] of this.cards) {
      const full = cardLabel(state, type);
      this.setText(c.label, InputMode.mobileUi ? cardLabelCompact(state, type) : full.replace(" (", "\n("));
      c.root.title = full;
      c.root.classList.toggle("locked", !isCardAvailable(state, type));
      c.root.classList.toggle("selected", selected === type);
      const poor = coop !== null && isCardAvailable(state, type) && !canAffordPlacement(state, type, coop.playerId, getPlacementCost(type));
      c.root.classList.toggle("poor", poor);
    }

    this.setText(this.speedBtn, `x${formatSpeed(speed)}`);
    this.setText(this.pauseBtn, paused ? t("hud.play") : t("hud.pause"));
    this.pauseBtn.classList.toggle("active", paused);
    const over = phase === GamePhase.GameOver;
    this.speedBtn.disabled = over;
    this.pauseBtn.disabled = over;

    // reward chips: only rewards with count >= 1, in definition order
    const chips = REWARD_CHIPS.filter((r) => (state.rewardCounts[r] ?? 0) > 0)
      .map((r) => t("hud.chip", { name: tm(REWARD_SHORT_NAMES[r]), n: state.rewardCounts[r] ?? 0 }))
      .join("|");
    if (this.rewardInd.dataset.k !== chips) {
      this.rewardInd.dataset.k = chips;
      this.rewardInd.replaceChildren(
        ...(chips ? chips.split("|") : []).map((t) => {
          const c = el("div", "chip");
          c.textContent = t;
          return c;
        }),
      );
    }
  }

  /** The whole HUD is hidden on the title screen. */
  setVisible(v: boolean): void {
    this.root.hidden = !v;
  }
}
