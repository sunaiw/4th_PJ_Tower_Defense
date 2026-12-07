// Entry point: title -> game (flow.ts decides which), HUD + canvas + screens (title / reward / tutorial / pause / game over).
import "./ui/theme.css";
import { GamePhase, type TowerType } from "./core";
import { initLang, t } from "./i18n";
import { runAutotest } from "./debug";
import { Flow } from "./flow";
import { InputController } from "./input/controller";
import { InputMode, applyInputModeClasses, initInputMode } from "./input/inputMode";
import { getPlacementPreview, type PlacementPreview } from "./input/preview";
import { Renderer } from "./render/renderer";
import { CoopManager } from "./net/coop";
import { Session } from "./session";
import { CoopHud } from "./ui/coopHud";
import { LobbyView } from "./ui/lobby";
import { Hud } from "./ui/hud";
import { SaveStore } from "./ui/saveStorage";
import { Screens } from "./ui/screens";
import { initTheme } from "./ui/theme";
import { FpsMeter } from "./ui/fpsMeter";
import { fullscreenSupported, isFullscreen, toggleFullscreen } from "./ui/fullscreen";
import { computeLayout, loadUiScale, saveUiScale, stepScale, type Layout } from "./ui/layout";
import { applyLayoutVars, readSafeInsets } from "./ui/layoutDom";
import { TouchControls } from "./ui/touchControls";

/** localStorage, or null when the browser blocks it */
function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** "Rotate your device" notice (a phone held in portrait). Built here because it also needs the Flow. */
function buildRotateOverlay(): { root: HTMLElement; sub: HTMLElement } {
  const root = document.createElement("div");
  root.id = "rotate-overlay";
  const icon = document.createElement("div");
  icon.className = "icon";
  icon.textContent = "↻";
  const big = document.createElement("div");
  big.className = "big";
  big.textContent = t("ui.rotate");
  const sub = document.createElement("div");
  sub.className = "sub";
  root.append(icon, big, sub);
  root.hidden = true;
  document.body.appendChild(root);
  return { root, sub };
}

async function main(): Promise<void> {
  initLang(); // before any DOM text is built
  const query = new URLSearchParams(window.location.search);
  initInputMode({ search: window.location.search, coarse: window.matchMedia("(pointer: coarse)").matches });
  applyInputModeClasses();
  // the browser must not zoom / open menus while playing with fingers
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  let uiScale = loadUiScale(safeStorage(), InputMode.mobileUi);
  let layout: Layout = computeLayout(window.innerWidth, window.innerHeight, uiScale, InputMode.mobileUi);
  const fps = query.has("fps") ? new FpsMeter(document.body) : null;
  const rotate = buildRotateOverlay();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const renderer = new Renderer(canvas);
  const session = new Session();
  const flow = new Flow({ session, store: new SaveStore() });
  let input: InputController;
  const coop = new CoopManager({ session, onMatchStart: (s) => flow.enterCoopGame(s) });
  flow.onToTitle = () => coop.leave();
  const lobby = new LobbyView(document.body, flow, coop);
  const coopHud = new CoopHud(document.body, {
    onApprove: () => session.dispatch({ type: "respondUnion", approve: true }),
    onReject: () => session.dispatch({ type: "respondUnion", approve: false }),
    onTransfer: () => session.dispatch({ type: "transferCost" }),
    onAbility: (slot) => input.beginTargeting(slot),
  });
  flow.tutorial.touch = InputMode.mobileUi;

  const hud = new Hud(document.body, {
    onSelectCard: (t: TowerType) => input.selectCard(t),
    onStartWave: () => session.dispatch({ type: "startWave" }),
    onCycleSpeed: () => session.cycleSpeed(),
    onTogglePause: () => session.togglePause(),
    onMenu: () => flow.openPause(),
  });
  const screens = new Screens(document.body, flow, () => session.state, {
    onPickReward: (i) => session.dispatch({ type: "pickReward", index: i }),
    onHoverReward: (i) => {
      if (flow.coop) session.dispatch({ type: "hoverReward", index: i });
    },
    playerId: () => session.playerId,
  }, {
    uiScale: () => uiScale,
    stepUiScale: (dir) => {
      uiScale = stepScale(uiScale, dir);
      saveUiScale(safeStorage(), uiScale);
      onResize();
    },
    fullscreen: { supported: fullscreenSupported, active: isFullscreen, toggle: () => void toggleFullscreen() },
  });
  input = new InputController(
    canvas,
    session,
    () => renderer.cam,
    (m) => hud.toast(m),
    () => flow.blocking,
    // Esc (PauseMenuUI): closes the menu; otherwise clears a card selection / range rings first (browser addition), then opens the menu
    () => {
      if (flow.pauseOpen) {
        flow.closePause();
        return true;
      }
      if (flow.blocking) return true;
      if (input.hasSelection) return false;
      flow.openPause();
      return true;
    },
    { onPinch: (prev, center, factor) => renderer.pinch(prev, center, factor) },
  );
  const touchControls = new TouchControls(document.body, input);
  flow.onEnterGame = () => input.reset();
  session.onEvent((e) => {
    if (e.type === "toast") {
      // CO-OP: a toast addressed to the partner is not mine to see
      if (e.ownerId === undefined || !flow.coop || e.ownerId === session.playerId) hud.toast(e.message);
    } else if (flow.coop) coopHud.onEvent(e, performance.now());
  });

  // One Layout (UI scale + safe-area insets) feeds the CSS variables of every UI root and the camera fit, so they never disagree.
  function onResize(): void {
    layout = computeLayout(window.innerWidth, window.innerHeight, uiScale, InputMode.mobileUi, readSafeInsets());
    applyLayoutVars(layout);
    renderer.resize(layout); // also resets zoom / pan to the fit
    const portrait = InputMode.mobileUi && window.innerHeight > window.innerWidth;
    flow.setPortrait(portrait);
    rotate.root.hidden = !portrait;
    rotate.sub.textContent = flow.coop ? t("ui.rotateSubCoop") : t("ui.rotateSub");
  }
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  // phone: app switch / tab hidden -> single player pauses (and saves during Setup); CO-OP cannot pause
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flow.onPageHidden();
  });
  onResize();
  await Promise.all([renderer.load(), initTheme()]);
  runAutotest(session, input, flow, { coop, renderer });

  let last = performance.now();
  let pvKey = "";
  let pv: PlacementPreview | null = null;
  const frame = (now: number): void => {
    const dt = (now - last) / 1000;
    last = now;
    const inGame = flow.screen === "game";
    hud.setVisible(inGame);
    input.coop = flow.coop;
    input.frame(now);
    session.update(dt);
    if (flow.coop && inGame) coop.tick(now, input.cursorWorld);
    input.sync();
    const state = session.state;

    // placement preview (cached per hover cell / state change)
    const sel = input.selected;
    const hc = input.hoverCell;
    if (inGame && sel !== null && hc && state.phase !== GamePhase.GameOver && !flow.blocking) {
      const key = `${sel}|${hc.x},${hc.y}|${state.tick}|${state.towers.length}|${state.cost}|${state.phase}`;
      if (key !== pvKey) {
        pvKey = key;
        pv = getPlacementPreview(state, sel, hc, session.playerId);
      }
    } else {
      pv = null;
      pvKey = "";
    }

    if (inGame) {
      const t0 = performance.now();
      renderer.draw(state, {
        hoverCell: flow.blocking ? null : hc ?? input.inspectCell,
        markCell: flow.blocking ? null : input.inspectCell,
        selected: sel,
        preview: pv,
        rangeTowerIds: input.rangeTowerIds,
        playerId: session.playerId,
        partnerCursor: flow.coop ? coop.peerCursor(now) : null,
        nowMs: now,
      });
      fps?.frame(now, performance.now() - t0);
      const co = flow.coop ? { playerId: session.playerId, isClient: session.role === "client" } : null;
      hud.update(state, sel, session.speed, session.paused, co);
      coopHud.setVisible(co !== null);
      if (co) coopHud.update(state, session.playerId, now, input.targeting);
    } else coopHud.setVisible(false);
    if (!rotate.root.hidden) rotate.sub.textContent = flow.coop ? t("ui.rotateSubCoop") : t("ui.rotateSub");
    touchControls.update(inGame && !flow.blocking && state.phase !== GamePhase.GameOver, state, renderer.cam, session.playerId);
    lobby.update();
    screens.update(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void main();
