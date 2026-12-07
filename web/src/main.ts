// Entry point: title -> game (flow.ts decides which), HUD + canvas + screens (title / reward / tutorial / pause / game over).
import "./ui/theme.css";
import { GamePhase, type TowerType } from "./core";
import { runAutotest } from "./debug";
import { Flow } from "./flow";
import { InputController } from "./input/controller";
import { getPlacementPreview, type PlacementPreview } from "./input/preview";
import { hudBarPx } from "./render/camera";
import { Renderer } from "./render/renderer";
import { CoopManager } from "./net/coop";
import { Session } from "./session";
import { CoopHud } from "./ui/coopHud";
import { LobbyView } from "./ui/lobby";
import { Hud } from "./ui/hud";
import { SaveStore } from "./ui/saveStorage";
import { Screens } from "./ui/screens";
import { initTheme } from "./ui/theme";

async function main(): Promise<void> {
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const renderer = new Renderer(canvas);
  const session = new Session();
  const flow = new Flow({ session, store: new SaveStore() });
  let input: InputController;
  const coop = new CoopManager({ session, onMatchStart: (s) => flow.enterCoopGame(s) });
  flow.onToTitle = () => coop.leave();
  const lobby = new LobbyView(document.body, flow, coop);
  const coopHud = new CoopHud(document.body);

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
      if (input.selected !== null || input.rangeTowerIds.size > 0) return false;
      flow.openPause();
      return true;
    },
  );
  flow.onEnterGame = () => input.reset();
  session.onEvent((e) => {
    if (e.type === "toast") {
      // CO-OP: a toast addressed to the partner is not mine to see
      if (e.ownerId === undefined || !flow.coop || e.ownerId === session.playerId) hud.toast(e.message);
    } else if (flow.coop) coopHud.onEvent(e, performance.now());
  });

  const onResize = (): void => {
    renderer.resize();
    hud.setLayout(window.innerWidth, window.innerHeight);
    screens.setLayout(window.innerWidth, window.innerHeight);
    const u = hudBarPx(window.innerWidth, window.innerHeight) / 54;
    lobby.setLayout(u);
    coopHud.setLayout(u);
  };
  window.addEventListener("resize", onResize);
  onResize();
  await Promise.all([renderer.load(), initTheme()]);
  runAutotest(session, input, flow, { coop });

  let last = performance.now();
  let pvKey = "";
  let pv: PlacementPreview | null = null;
  const frame = (now: number): void => {
    const dt = (now - last) / 1000;
    last = now;
    const inGame = flow.screen === "game";
    hud.setVisible(inGame);
    input.coop = flow.coop;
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
      renderer.draw(state, {
        hoverCell: flow.blocking ? null : hc,
        selected: sel,
        preview: pv,
        rangeTowerIds: input.rangeTowerIds,
        playerId: session.playerId,
        partnerCursor: flow.coop ? coop.peerCursor(now) : null,
        nowMs: now,
      });
      const co = flow.coop ? { playerId: session.playerId, isClient: session.role === "client" } : null;
      hud.update(state, sel, session.speed, session.paused, co);
      coopHud.setVisible(co !== null);
      if (co) coopHud.update(state, session.playerId, now);
    } else coopHud.setVisible(false);
    lobby.update();
    screens.update(now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void main();
