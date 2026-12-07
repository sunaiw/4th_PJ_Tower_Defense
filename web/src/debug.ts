// Debug / verification hook (only active with ?autotest in the URL). Skips the title, issues a few Commands through the normal
// path so a headless browser screenshot can show towers, a running wave, the placement preview and each screen.
//   ?autotest=place            Outpost + 3 towers (cost 6: Normal 2 + Tank 3 leaves the last Normal rejected -> toast), Setup phase
//   ?autotest=wave&ff=30       the above, Wave Start, then 30 s of simulation before the first frame
//   ?autotest=reward           place + Wave Start, then simulate until the Reward phase
//   ?autotest=gameover         Wave Start with no defence, simulate until Game Over
//   ?autotest=title            nothing (stay on the title); useful with &click=
//   &tutorial=1                keep the tutorial (default: skipped so the older screenshots stay clean)
//   &pause=1                   open the pause menu
//   &life=1                    set the core life (e.g. to reach Game Over quickly)
//   &save=1                    manual save (as the pause menu's SAVE) after setup
//   &continue=1                click CONTINUE (needs an existing save in localStorage)
//   &click=<element id>        click a DOM element after setup, e.g. btn-start
//   &hover=10,0&select=1       fake a hover cell and a selected card (1-based HUD order)
//   &speed=3                   set game speed index
import { TOWER_DEFINITIONS, TowerType, FIXED_DT, GamePhase, step } from "./core";
import type { Flow } from "./flow";
import type { InputController } from "./input/controller";
import type { Session } from "./session";

export function runAutotest(session: Session, input: InputController, flow: Flow, extra: Record<string, unknown> = {}): void {
  const q = new URLSearchParams(window.location.search);
  const mode = q.get("autotest");
  if (mode === null) return;
  (window as unknown as { __td: unknown }).__td = { session, input, flow, ...extra };
  if (mode === "coop") return; // ?autotest=coop: only exposes window.__td (coop, session, flow) for a CDP driver
  if (mode !== "title" && q.get("continue") !== "1") {
    flow.debugStart(q.get("tutorial") !== "1");
    const place = (towerType: TowerType, x: number, y: number): void => {
      session.dispatch({ type: "placeTower", towerType, cell: { x, y } });
    };
    const life = Number(q.get("life") ?? 0);
    if (life > 0) session.state.life = life;
    if (mode !== "gameover") {
      place(TowerType.Barricade, 10, 0);
      // columns are spaced so that every column keeps one open row (placement must not block the path)
      place(TowerType.Normal, 12, -1);
      place(TowerType.Tank, 8, 0);
      place(TowerType.Normal, 6, -1);
    }
    const run = (seconds: number, until?: GamePhase): void => {
      for (let i = 0; i < seconds / FIXED_DT; i++) {
        step(session.state, FIXED_DT);
        if (until !== undefined && session.state.phase === until) break;
      }
    };
    if (mode === "wave") {
      session.dispatch({ type: "startWave" });
      run(Number(q.get("ff") ?? 0));
    } else if (mode === "reward") {
      session.dispatch({ type: "startWave" });
      run(600, GamePhase.Reward);
    } else if (mode === "gameover") {
      session.dispatch({ type: "startWave" });
      run(900, GamePhase.GameOver);
    }
  }
  if (q.get("continue") === "1") flow.clickContinue();
  if (q.get("save") === "1") flow.saveNow();
  if (q.get("pause") === "1") flow.openPause();
  const hover = q.get("hover");
  if (hover) {
    const [x, y] = hover.split(",").map(Number);
    input.hoverCell = { x, y };
  }
  const sel = Number(q.get("select") ?? 0);
  if (sel > 0) input.selectCard(TOWER_DEFINITIONS[sel - 1].type);
  const speed = Number(q.get("speed") ?? 0);
  if (speed > 0) session.speedIndex = Math.min(speed, 4);
  const click = q.get("click");
  if (click) document.getElementById(click)?.click();
}
