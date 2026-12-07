// DOM views for the non-HUD screens: title (TitleScreenManager), reward cards (RewardUI), tutorial (TutorialUI),
// pause menu (PauseMenuUI) and game over (GameOverUI). They only read Flow / GameState and call Flow methods.
// Layout numbers are the Unity anchoredPosition / sizeDelta values (reference 1920x1080, centre origin, y up) times --u.
import { computeRewardChooser, GamePhase, type GameState } from "../core";
import type { Flow } from "../flow";
import { getLang, switchLang, t, tm } from "../i18n";
import "./screens.css";

/** PauseMenuUI.ShowStatus seconds */
export const STATUS_SECONDS = 1.5;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

/** Places `e` with its centre at (x, y) in Unity canvas units from the screen centre (y up). Omitted size = auto. */
function at(e: HTMLElement, x: number, y: number, w?: number, h?: number): void {
  e.style.left = `calc(50% + ${x}px * var(--u))`;
  e.style.top = `calc(50% - ${y}px * var(--u))`;
  if (w !== undefined) e.style.width = `calc(${w}px * var(--u))`;
  if (h !== undefined) e.style.height = `calc(${h}px * var(--u))`;
}

function button(label: string, x: number, y: number, w: number, h: number, font: number, onClick: () => void): HTMLButtonElement {
  const b = el("button", "ui-btn abs");
  b.textContent = label;
  at(b, x, y, w, h);
  b.style.fontSize = `calc(${font}px * var(--u))`;
  b.addEventListener("click", onClick);
  return b;
}

function text(cls: string, str: string, x: number, y: number, w: number, h: number, font: number): HTMLElement {
  const t = el("div", `abs txt ${cls}`);
  t.textContent = str;
  at(t, x, y, w, h);
  t.style.fontSize = `calc(${font}px * var(--u))`;
  return t;
}

/** P8: pause-menu extras (UI scale, fullscreen). */
export interface PauseExtras {
  uiScale(): number;
  stepUiScale(dir: 1 | -1): void;
  /** Fullscreen is offered only where the browser has it (not on iPhone Safari) */
  fullscreen?: { supported(): boolean; active(): boolean; toggle(): void };
}

export class Screens {
  readonly root = el("div");
  private flow: Flow;
  private getState: () => GameState;
  private onPickReward: (index: number) => void;
  private onHoverReward: (index: number) => void;
  private playerId: () => number;
  private rewardHead = el("div", "reward-head");
  private rewardContrib = el("div", "reward-contrib");
  private rewardCards: HTMLElement[] = [];
  private retryBtn: HTMLButtonElement;

  // title
  private title = el("div", "screen title");
  private continueBtn: HTMLButtonElement;
  private titleStatus: HTMLElement;
  private confirm = el("div", "screen overlay-dark confirm");
  // reward
  private reward = el("div", "screen reward");
  private rewardKey = "";
  // tutorial
  private tut = el("div", "screen tutorial");
  private tutBody = el("div", "txt tut-body");
  private tutIndicator = el("div", "tut-indicator");
  private tutNext: HTMLButtonElement;
  // pause
  private pause = el("div", "screen pause");
  private pauseSave: HTMLButtonElement;
  private pauseSaveTitle: HTMLButtonElement;
  private pauseHint: HTMLElement;
  private pauseStatus: HTMLElement;
  private scaleValue: HTMLElement;
  private fsBtn: HTMLButtonElement | null = null;
  private extras: PauseExtras | null;
  private statusSeen = -1;
  private statusUntil = 0;
  // game over
  private over = el("div", "screen gameover");
  private overSub: HTMLElement;

  constructor(parent: HTMLElement, flow: Flow, getState: () => GameState, handlers: { onPickReward(index: number): void; onHoverReward(index: number): void; playerId(): number }, extras: PauseExtras | null = null) {
    this.flow = flow;
    this.extras = extras;
    this.getState = getState;
    this.onPickReward = handlers.onPickReward;
    this.onHoverReward = handlers.onHoverReward;
    this.playerId = handlers.playerId;
    this.root.id = "screens";
    parent.appendChild(this.root);

    // ---- title (TitleScreenManager.CreateTitleLayout; no mode select, no QUIT in the browser)
    const bg = el("img", "title-bg");
    bg.src = "art/UI/TitleBackground.png";
    bg.alt = "";
    bg.draggable = false;
    const logo = el("div", "abs logo");
    logo.textContent = t("ui.logo");
    logo.style.left = "50%";
    logo.style.top = "35%"; // anchor y 0.65
    const divider = el("img", "abs divider");
    divider.src = "art/UI/UI_Divider.png";
    divider.alt = "";
    divider.style.left = "50%";
    divider.style.top = "calc(35% + 52px * var(--u))";
    divider.style.width = "calc(900px * var(--u))";
    divider.style.height = "calc(40px * var(--u))";
    this.continueBtn = button(t("ui.continue"), 0, 60, 320, 90, 36, () => flow.clickContinue());
    this.continueBtn.id = "btn-continue";
    const start = button(t("ui.start"), 0, -80, 320, 90, 36, () => flow.clickStart());
    start.id = "btn-start";
    const coopBtn = button(t("ui.coop"), 0, -220, 320, 90, 36, () => flow.openLobby());
    coopBtn.id = "btn-coop";
    this.titleStatus = text("status warn", "", 0, -330, 900, 40, 24);
    // language switch (title only: no game or CO-OP room is in progress here, so the reload loses nothing)
    const lang = button(t("ui.langButton"), 760, 490, 300, 56, 24, () => switchLang(getLang() === "ja" ? "en" : "ja"));
    lang.id = "btn-lang";
    lang.title = t("ui.langButtonTitle");
    lang.classList.add("lang-btn");
    this.title.append(bg, logo, divider, this.continueBtn, start, coopBtn, this.titleStatus, lang);

    // overwrite confirm (TitleScreenManager.CreateConfirmOverlay)
    const msg = text("white", t("ui.confirmOverwrite"), 0, 80, 900, 160, 32);
    const yes = button(t("ui.startNewGame"), -170, -60, 320, 90, 32, () => flow.confirmOverwriteYes());
    yes.id = "btn-confirm-yes";
    const no = button(t("ui.cancel"), 170, -60, 320, 90, 32, () => flow.confirmOverwriteNo());
    no.id = "btn-confirm-no";
    this.confirm.append(msg, yes, no);
    this.title.appendChild(this.confirm);

    // ---- reward overlay (RewardPanel: full-screen dim; cards 320x320 at x = -600 / 0 / 600; single player has no heading)
    this.reward.hidden = true;

    // ---- tutorial (TutorialPanel 760x260 anchored bottom-centre, 90 above the bottom edge)
    const tutPanel = el("div", "ui-panel soft tut-panel");
    this.tutIndicator.style.fontSize = "calc(18px * var(--u))";
    this.tutBody.style.fontSize = "calc(24px * var(--u))";
    this.tutNext = el("button", "ui-btn tut-next");
    this.tutNext.addEventListener("click", () => flow.tutorialNext());
    tutPanel.append(this.tutBody, this.tutIndicator, this.tutNext);
    this.tut.appendChild(tutPanel);

    // ---- pause menu (PauseMenuUI.CreateLayout; QUIT GAME omitted)
    const dim = el("div", "dim");
    this.pauseStatus = text("status ok", "", 0, 160, 600, 50, 28);
    this.pauseSave = button(t("ui.save"), 0, 0, 280, 72, 30, () => flow.saveNow());
    this.pauseSave.id = "btn-save";
    this.pauseHint = text("hint", "", 0, -44, 500, 40, 18);
    this.pauseSaveTitle = button(t("ui.saveAndTitle"), 0, -100, 280, 72, 30, () => flow.saveAndTitle());
    this.pauseSaveTitle.id = "btn-save-title";
    const resume = button(t("ui.resume"), 0, 80, 280, 72, 30, () => flow.closePause());
    resume.id = "btn-resume";
    this.pause.append(dim, text("gold", t("ui.paused"), 0, 230, 600, 90, 64), this.pauseStatus, resume, this.pauseSave, this.pauseHint, this.pauseSaveTitle);
    // P8: UI scale (- 1.5x +) and Fullscreen on one row at the bottom (so they stay on screen even at UI scale 2)
    this.scaleValue = text("gold", "", -80, -205, 110, 72, 30);
    const minus = button("-", -170, -205, 80, 72, 36, () => this.extras?.stepUiScale(-1));
    minus.id = "btn-ui-minus";
    const plus = button("+", 10, -205, 80, 72, 36, () => this.extras?.stepUiScale(1));
    plus.id = "btn-ui-plus";
    this.scaleValue.id = "ui-scale-value";
    this.pause.append(text("white", t("ui.uiScale"), -330, -205, 230, 72, 24), minus, this.scaleValue, plus);
    if (extras?.fullscreen?.supported()) {
      this.fsBtn = button(t("ui.fullscreen"), 235, -205, 290, 72, 24, () => extras.fullscreen?.toggle());
      this.fsBtn.id = "btn-fullscreen";
      this.pause.appendChild(this.fsBtn);
    }

    // ---- game over (GameOverUI.CreateLayout)
    const dim2 = el("div", "dim over-dim");
    this.overSub = text("white", "", 0, -10, 800, 50, 28);
    const retry = button(t("ui.retry"), -180, -100, 280, 80, 32, () => flow.retry());
    retry.id = "btn-retry";
    this.retryBtn = retry;
    const toTitle = button(t("ui.title"), 180, -100, 280, 80, 32, () => flow.gameOverTitle());
    toTitle.id = "btn-over-title";
    this.over.append(dim2, text("red", t("ui.gameOver"), 0, 80, 1200, 160, 110), this.overSub, retry, toTitle);

    this.root.append(this.title, this.reward, this.tut, this.pause, this.over);
    // z-order: reward < tutorial < pause < game over (Canvas sortingOrder 0 / 100 / 250 / 300)
    this.reward.style.zIndex = "1";
    this.tut.style.zIndex = "2";
    this.pause.style.zIndex = "3";
    this.over.style.zIndex = "4";
    this.title.style.zIndex = "5";
  }

  /** Per-frame sync. `nowSec` is wall-clock seconds (status messages time out in real time, like Time.unscaledDeltaTime). */
  update(nowSec: number): void {
    const f = this.flow;
    const state = this.getState();
    const onTitle = f.screen === "title";
    this.title.hidden = !onTitle;
    this.confirm.hidden = !onTitle || !f.confirmOverwrite;
    if (onTitle) {
      const has = f.hasSave();
      this.continueBtn.disabled = !has;
      this.titleStatus.textContent = tm(f.status);
    }

    const inGame = f.screen === "game";
    const over = inGame && state.phase === GamePhase.GameOver;
    this.over.hidden = !over;
    if (over) this.overSub.textContent = t("ui.reachedWave", { n: state.wave });

    this.retryBtn.hidden = f.coop;
    this.pause.hidden = !(inGame && f.pauseOpen && !over);
    if (!this.pause.hidden) {
      this.updatePause(nowSec);
      if (this.extras) this.scaleValue.textContent = `${this.extras.uiScale()}x`;
      if (this.fsBtn) this.fsBtn.textContent = this.extras?.fullscreen?.active() ? t("ui.exitFullscreen") : t("ui.fullscreen");
    }

    this.tut.hidden = !(inGame && f.tutorial.active);
    if (!this.tut.hidden) {
      this.tutBody.textContent = f.tutorial.text;
      this.tutIndicator.textContent = f.tutorial.indicator;
      this.tutNext.textContent = f.tutorial.buttonLabel;
    }

    this.updateReward(state, inGame);
  }

  private updatePause(nowSec: number): void {
    const f = this.flow;
    const allowed = f.canSave();
    const coop = f.coop;
    this.pauseSave.hidden = coop; // CO-OP: saves are disabled
    this.pauseSave.disabled = !allowed;
    this.pauseSaveTitle.textContent = coop ? t("ui.leaveMatch") : allowed ? t("ui.saveAndTitle") : t("ui.title");
    this.pauseHint.textContent = coop ? t("ui.hintCoopPause") : allowed ? "" : t("ui.hintSaveSetup");
    if (f.statusSeq !== this.statusSeen) {
      this.statusSeen = f.statusSeq;
      this.statusUntil = nowSec + STATUS_SECONDS;
    }
    const showStatus = f.status !== "" && nowSec < this.statusUntil;
    this.pauseStatus.textContent = showStatus ? tm(f.status) : "";
    this.pauseStatus.classList.toggle("fail", f.status === "SAVE FAILED");
  }

  private updateReward(state: GameState, inGame: boolean): void {
    const show = inGame && state.phase === GamePhase.Reward && state.rewardOffer !== null;
    const key = show ? `${state.rewardOffer!.wave}:${state.rewardOffer!.offers.map((o) => o.type).join(",")}` : "";
    this.reward.hidden = !show;
    if (key !== this.rewardKey) {
      this.rewardKey = key;
      this.reward.replaceChildren();
      this.rewardCards = [];
      if (!show) return;
      const pick = this.onPickReward;
      const xs = [-600, 0, 600];
      this.reward.append(this.rewardHead, this.rewardContrib);
      state.rewardOffer!.offers.forEach((o, i) => {
        const b = el("button", "reward-card abs");
        at(b, xs[i] ?? 0, 0, 320, 320);
        // narrow screens (a phone at 844 px): the outer cards move in so that all three fit (--reward-x, layout.ts)
        b.style.left = `calc(50% + var(--reward-x) * ${i - 1} * 1px * var(--u))`;
        const t = el("span", "t");
        t.textContent = tm(o.title);
        const d = el("span", "d");
        d.textContent = tm(o.description);
        const k = el("span", "k");
        k.textContent = `[${i + 1}]`;
        b.append(t, d, k);
        b.addEventListener("click", () => pick(i));
        b.addEventListener("mouseenter", () => this.onHoverReward(i));
        b.addEventListener("mouseleave", () => this.onHoverReward(-1));
        this.reward.appendChild(b);
        this.rewardCards.push(b);
      });
    }
    if (!show) return;
    const coop = state.isCoop;
    this.rewardHead.hidden = !coop;
    this.rewardContrib.hidden = !coop;
    if (!coop) return;
    const chooser = computeRewardChooser(state.rewardOffer!.wave);
    const mine = chooser === this.playerId();
    const name = chooser === 0 ? t("ui.player1") : t("ui.player2");
    this.rewardHead.textContent = mine ? t("ui.yourPick") : t("ui.isChoosing", { name });
    this.rewardHead.classList.toggle("mine", mine);
    const hover = state.coop.rewardHover;
    this.rewardCards.forEach((b, i) => {
      (b as HTMLButtonElement).disabled = !mine;
      b.classList.toggle("hover", i === hover);
    });
    const c = state.coop;
    const row = (p: number): string => `P${p + 1}  ${t("ui.kills")} ${state.killCounts[p] ?? 0}  ${t("ui.damage")} ${Math.round(c.damageDealt[p] ?? 0)}  ${t("ui.rescues")} ${c.rescues[p] ?? 0}`;
    this.rewardContrib.textContent = `${t("ui.contribution", { n: state.rewardOffer!.wave })}   ${row(0)}   |   ${row(1)}`;
  }
}
