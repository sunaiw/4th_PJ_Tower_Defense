// Presentation-side game session: owns the core state, game speed / pause and the fixed-step accumulator.
// The core is only changed through applyCommand / step; rendering and UI read `state`.
import {
  FIXED_DT,
  SPEED_STEPS,
  applyCommand,
  createGame,
  drainEvents,
  step,
  type Command,
  type CommandResult,
  type GameEvent,
  type GameState,
} from "./core";

/** Largest real frame gap that is simulated (a background tab / breakpoint must not cause a huge catch-up). */
export const MAX_FRAME_DT = 0.1;
/** Hard cap on step() calls per rendered frame. */
export const MAX_STEPS_PER_FRAME = 30;

/**
 * Fixed-step accumulator. Adds `realDt` (clamped) scaled by game speed, and returns how many FIXED_DT steps to run.
 * Pure so it can be unit-tested.
 */
export function advanceAccumulator(
  acc: number,
  realDt: number,
  speed: number,
  paused: boolean,
): { steps: number; acc: number } {
  if (paused || !(realDt > 0)) return { steps: 0, acc };
  let a = acc + Math.min(realDt, MAX_FRAME_DT) * speed;
  let steps = Math.floor(a / FIXED_DT + 1e-9);
  if (steps > MAX_STEPS_PER_FRAME) {
    steps = MAX_STEPS_PER_FRAME;
    a = steps * FIXED_DT; // drop the backlog
  }
  a -= steps * FIXED_DT;
  return { steps, acc: Math.max(a, 0) };
}

export type EventListener = (e: GameEvent) => void;

/** single = local game, host = CO-OP host (runs the core for both players), client = CO-OP client (mirror, never steps). */
export type SessionRole = "single" | "host" | "client";

export class Session {
  state: GameState;
  /** index into SPEED_STEPS (GameSpeedController.speedIndex) */
  speedIndex = 0;
  /** the PAUSE / PLAY button (GameSpeedController) */
  paused = false;
  /** a modal screen (title, pause menu, tutorial, game over) freezes the simulation without touching `paused` (Unity: timeScale 0 + saved value) */
  blocked = false;
  /** the local player's id: 0 (single player / host) or 1 (CO-OP client) */
  playerId = 0;
  role: SessionRole = "single";
  /** client role: Command requests go here instead of the core (the host decides) */
  sendCommand: ((cmd: Command) => void) | null = null;
  /** client role: per-frame mirror update (interpolation, visual bullets) instead of step() */
  mirrorTick: ((realDt: number) => void) | null = null;
  private acc = 0;
  private listeners: EventListener[] = [];

  constructor(seed: number = Date.now() >>> 0) {
    this.state = createGame({ seed });
    this.flushEvents(); // nobody listens yet: drops the initial Setup event (the owner starts games via restart / setState)
  }

  get speed(): number {
    return SPEED_STEPS[this.speedIndex];
  }

  onEvent(fn: EventListener): void {
    this.listeners.push(fn);
  }

  /** Starts a fresh single-player game. Buffered events (the first Setup) are delivered right away. */
  restart(seed: number = Date.now() >>> 0): void {
    this.setState(createGame({ seed }));
  }

  /** Replaces the game (new game or a restored save), resets speed / pause and delivers the buffered events. */
  setState(state: GameState): void {
    this.state = state;
    this.acc = 0;
    this.paused = false;
    this.speedIndex = 0;
    this.flushEvents();
  }

  cycleSpeed(): void {
    this.speedIndex = (this.speedIndex + 1) % SPEED_STEPS.length;
  }

  togglePause(): void {
    this.paused = !this.paused;
  }

  /** Input -> Command -> core. Buffered events are delivered right away so toasts appear with the result. */
  dispatch(cmd: Command): CommandResult {
    if (this.role === "client") {
      this.sendCommand?.(cmd);
      return { ok: true }; // the host's accept / reject comes back as a toast
    }
    const res = applyCommand(this.state, cmd, this.playerId);
    const shown: string[] = [];
    this.flushEvents((e) => {
      if (e.type === "toast") shown.push(e.message);
    });
    if (!res.ok && !shown.includes(res.reason)) {
      for (const l of this.listeners) l({ type: "toast", message: res.reason, ownerId: this.playerId });
    }
    return res;
  }

  /** Delivers events that did not come from the local core (client: relayed host events) to the listeners. */
  deliver(events: readonly GameEvent[]): void {
    for (const e of events) for (const l of this.listeners) l(e);
  }

  /**
   * Host only: applies a Command received from the partner. Toasts addressed to that player are returned (not shown on
   * the host); the host sends them back in the `res` message.
   */
  applyRemote(cmd: Command, playerId: number): { ok: boolean; msg?: string } {
    const res = applyCommand(this.state, cmd, playerId);
    let msg: string | undefined;
    const rest: GameEvent[] = [];
    for (const e of drainEvents(this.state)) {
      if (e.type === "toast" && e.ownerId === playerId) msg ??= e.message;
      else rest.push(e);
    }
    if (!res.ok) msg ??= res.reason;
    for (const e of rest) for (const l of this.listeners) l(e);
    return { ok: res.ok, msg };
  }

  /** Advances the simulation by `realDt` seconds of wall-clock time (scaled by the game speed). */
  update(realDt: number): void {
    if (this.role === "client") {
      this.mirrorTick?.(realDt);
      this.flushEvents();
      return;
    }
    const r = advanceAccumulator(this.acc, realDt, this.speed, this.paused || this.blocked);
    this.acc = r.acc;
    for (let i = 0; i < r.steps; i++) step(this.state, FIXED_DT);
    this.flushEvents();
  }

  private flushEvents(also?: EventListener): void {
    for (const e of drainEvents(this.state)) {
      also?.(e);
      for (const l of this.listeners) l(e);
    }
  }
}
