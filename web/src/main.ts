// Boots straight into a new single-player game (title screen = P3).
import { GamePhase, type TowerType } from "./core";
import { runAutotest } from "./debug";
import { InputController } from "./input/controller";
import { getPlacementPreview, type PlacementPreview } from "./input/preview";
import { Renderer } from "./render/renderer";
import { Session } from "./session";
import { Hud } from "./ui/hud";

async function main(): Promise<void> {
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const renderer = new Renderer(canvas);
  const session = new Session();
  let input: InputController;

  const hud = new Hud(document.body, {
    onSelectCard: (t: TowerType) => input.selectCard(t),
    onStartWave: () => session.dispatch({ type: "startWave" }),
    onCycleSpeed: () => session.cycleSpeed(),
    onTogglePause: () => session.togglePause(),
    onPickReward: (i) => session.dispatch({ type: "pickReward", index: i }),
    onRestart: () => {
      session.restart();
      input.reset();
    },
  });
  input = new InputController(canvas, session, () => renderer.cam, (m) => hud.toast(m));
  session.onEvent((e) => {
    if (e.type === "toast") hud.toast(e.message);
  });

  const onResize = (): void => {
    renderer.resize();
    hud.setLayout(window.innerWidth, window.innerHeight);
  };
  window.addEventListener("resize", onResize);
  onResize();
  await renderer.load();
  runAutotest(session, input);

  let last = performance.now();
  let pvKey = "";
  let pv: PlacementPreview | null = null;
  const frame = (now: number): void => {
    const dt = (now - last) / 1000;
    last = now;
    session.update(dt);
    input.sync();
    const state = session.state;

    // placement preview (cached per hover cell / state change)
    const sel = input.selected;
    const hc = input.hoverCell;
    if (sel !== null && hc && state.phase !== GamePhase.GameOver) {
      const key = `${sel}|${hc.x},${hc.y}|${state.tick}|${state.towers.length}|${state.cost}|${state.phase}`;
      if (key !== pvKey) {
        pvKey = key;
        pv = getPlacementPreview(state, sel, hc, session.playerId);
      }
    } else {
      pv = null;
      pvKey = "";
    }

    renderer.draw(state, { hoverCell: hc, selected: sel, preview: pv, rangeTowerIds: input.rangeTowerIds });
    hud.update(state, sel, session.speed, session.paused);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void main();
