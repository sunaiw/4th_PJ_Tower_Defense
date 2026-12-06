// Debug / verification hook (only active with ?autotest in the URL). Issues a few Commands through the normal path so
// a headless browser screenshot can show towers, a running wave and the placement preview.
//   ?autotest=place            Outpost + 3 towers (cost 6: Normal 2 + Tank 3 leaves the last Normal rejected -> toast), Setup phase
//   ?autotest=wave&ff=30       the above, Wave Start, then 30 s of simulation before the first frame
//   &hover=10,0&select=1       fake a hover cell and a selected card (1-based HUD order)
//   &speed=3                   set game speed index
import { TOWER_DEFINITIONS, TowerType, FIXED_DT, step } from "./core";
import type { InputController } from "./input/controller";
import type { Session } from "./session";

export function runAutotest(session: Session, input: InputController): void {
  const q = new URLSearchParams(window.location.search);
  const mode = q.get("autotest");
  if (mode === null) return;
  const place = (towerType: TowerType, x: number, y: number): void => {
    session.dispatch({ type: "placeTower", towerType, cell: { x, y } });
  };
  place(TowerType.Barricade, 10, 0);
  // columns are spaced so that every column keeps one open row (placement must not block the path)
  place(TowerType.Normal, 12, -1);
  place(TowerType.Tank, 8, 0);
  place(TowerType.Normal, 6, -1);
  if (mode === "wave") {
    session.dispatch({ type: "startWave" });
    const ff = Number(q.get("ff") ?? 0);
    for (let i = 0; i < ff / FIXED_DT; i++) step(session.state, FIXED_DT);
  }
  const hover = q.get("hover");
  if (hover) {
    const [x, y] = hover.split(",").map(Number);
    input.hoverCell = { x, y };
  }
  const sel = Number(q.get("select") ?? 0);
  if (sel > 0) input.selectCard(TOWER_DEFINITIONS[sel - 1].type);
  const speed = Number(q.get("speed") ?? 0);
  if (speed > 0) session.speedIndex = Math.min(speed, 4);
  (window as unknown as { __td: unknown }).__td = { session, input };
}
