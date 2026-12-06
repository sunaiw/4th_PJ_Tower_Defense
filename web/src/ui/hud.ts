// DOM HUD overlay. Content follows HUDManager.cs (top bar: WAVE / PHASE / COST, bottom bar: tower cards + reward chips,
// Wave Start button, toast) and GameSpeedController.cs (speed / pause buttons). Reads GameState only.
import {
  GamePhase,
  REWARD_SHORT_NAMES,
  RewardType,
  TOWER_DEFINITIONS,
  TOWER_STATS,
  getMaxCostForWave,
  type GameState,
  type TowerType,
} from "../core";
import { hudBarPx } from "../render/camera";
import { isCardAvailable } from "../input/mapping";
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
  onPickReward(index: number): void;
  onRestart(): void;
}

/** HUDManager.UpdateCardState label rules. Pure, unit-tested. */
export function cardLabel(state: Pick<GameState, "wave" | "placedCounts">, type: TowerType): string {
  const def = TOWER_DEFINITIONS.find((d) => d.type === type)!;
  if (state.wave < def.unlockWave) return `${def.displayName} (W${def.unlockWave})`;
  if (def.maxPerSetup > 0) {
    const left = Math.max(0, def.maxPerSetup - (state.placedCounts[type] ?? 0));
    return left > 0 ? `${def.displayName} (${left} Left)` : `${def.displayName} (Max)`;
  }
  return `${def.displayName} (Cost: ${def.cost})`;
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
  private overlay = el("div", "overlay");
  private overlayKey = "";
  private toastTimer = 0;

  constructor(parent: HTMLElement, private handlers: HudHandlers) {
    this.root = el("div", undefined, "hud");
    parent.appendChild(this.root);

    const top = el("div", "bar top");
    const grow = el("span", "grow");
    top.append(this.waveText, this.phaseText, grow, this.lifeText, this.costText);

    this.startBtn.textContent = "Wave Start";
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
    speedBox.append(this.speedBtn, this.pauseBtn);
    bottom.append(grow2, speedBox);

    this.toastEl.hidden = true;
    this.overlay.hidden = true;
    this.root.append(top, this.startBtn, this.toastEl, this.rewardInd, bottom, this.overlay);
    this.speedBtn.title = "Game speed (F)";
    this.pauseBtn.title = "Pause (P)";
    this.setLayout(window.innerWidth, window.innerHeight);
  }

  /** CanvasScaler emulation: --u scale factor and the bar height shared with the camera fit. */
  setLayout(width: number, height: number): void {
    const bar = hudBarPx(width, height);
    this.root.style.setProperty("--bar-h", `${bar}px`);
    this.root.style.setProperty("--u", String(bar / 54));
  }

  toast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), TOAST_DURATION_MS);
  }

  private setText(e: HTMLElement, s: string): void {
    if (e.textContent !== s) e.textContent = s;
  }

  update(state: GameState, selected: TowerType | null, speed: number, paused: boolean): void {
    this.setText(this.waveText, `WAVE: ${state.wave}`);
    this.setText(this.lifeText, `LIFE: ${state.life}/${state.initialLife}`);
    this.setText(this.costText, `COST: ${state.cost}/${getMaxCostForWave(state.wave)}`);

    const phase = state.phase;
    const phaseName = ["SETUP", "DEFENSE", "REWARD", ""][phase];
    this.setText(this.phaseText, phase === GamePhase.GameOver ? "" : `PHASE: ${phaseName}`);
    this.phaseText.classList.toggle("defense", phase === GamePhase.Defense);
    this.phaseText.classList.toggle("reward", phase === GamePhase.Reward);

    this.startBtn.hidden = phase !== GamePhase.Setup;

    for (const [type, c] of this.cards) {
      this.setText(c.label, cardLabel(state, type));
      c.root.classList.toggle("locked", !isCardAvailable(state, type));
      c.root.classList.toggle("selected", selected === type);
    }

    this.setText(this.speedBtn, `x${formatSpeed(speed)}`);
    this.setText(this.pauseBtn, paused ? "PLAY" : "PAUSE");
    this.pauseBtn.classList.toggle("active", paused);
    const over = phase === GamePhase.GameOver;
    this.speedBtn.disabled = over;
    this.pauseBtn.disabled = over;

    // reward chips: only rewards with count >= 1, in definition order
    const chips = REWARD_CHIPS.filter((r) => (state.rewardCounts[r] ?? 0) > 0)
      .map((r) => `${REWARD_SHORT_NAMES[r]}: ${state.rewardCounts[r]}`)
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

    this.updateOverlay(state);
  }

  /** Temporary Reward-phase list (P3 replaces it with the real reward UI) and the Game Over panel. */
  private updateOverlay(state: GameState): void {
    let key = "";
    if (state.phase === GamePhase.Reward && state.rewardOffer) key = `reward:${state.rewardOffer.wave}:${state.rewardOffer.offers.length}`;
    else if (state.phase === GamePhase.GameOver) key = `over:${state.wave}`;
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    this.overlay.replaceChildren();
    this.overlay.hidden = key === "";
    if (state.phase === GamePhase.Reward && state.rewardOffer) {
      const h = el("h1");
      h.textContent = "Choose a Reward";
      const row = el("div", "row");
      state.rewardOffer.offers.forEach((o, i) => {
        const b = el("button", "reward-card");
        const t = el("span", "t");
        t.textContent = o.title;
        const d = el("span", "d");
        d.textContent = o.description;
        const k = el("span", "k");
        k.textContent = `[${i + 1}]`;
        b.append(t, d, k);
        b.addEventListener("click", () => this.handlers.onPickReward(i));
        row.appendChild(b);
      });
      this.overlay.append(h, row);
    } else if (state.phase === GamePhase.GameOver) {
      const h = el("h1");
      h.textContent = "GAME OVER";
      const s = el("h2");
      s.textContent = `Reached Wave ${state.wave}`;
      const b = el("button", "btn");
      b.textContent = "Restart";
      b.addEventListener("click", () => this.handlers.onRestart());
      this.overlay.append(h, s, b);
    }
  }
}
