// Screen flow: TitleScreenManager / PauseMenuUI / GameOverUI / TutorialUI.SkipTutorial / autosave, as a DOM-free state machine
// (the DOM views in src/ui/screens.ts only read it and call its methods). Unity changes scenes; here `screen` switches.
import {
  GamePhase,
  TOWER_TYPES,
  captureSave,
  isInsideField,
  restoreSave,
  type GameEvent,
  type GameSaveData,
  type GameState,
} from "./core";
import type { Session } from "./session";
import { Tutorial } from "./tutorial";
import type { SaveStore } from "./ui/saveStorage";

export type Screen = "title" | "game" | "lobby";

export interface FlowDeps {
  session: Session;
  store: SaveStore;
  /** SaveData.savedAtUtc source (the core never reads a clock) */
  now?: () => string;
  /** seed source for new games */
  newSeed?: () => number;
}

/** Extra structural check before restoreSave (parseSave only checks the top level). null = fine, otherwise the reason. */
export function validateSave(d: GameSaveData): string | null {
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!Number.isInteger(d.currentWave) || d.currentWave < 1) return "bad wave";
  if (d.life <= 0 || d.initialLife <= 0) return "bad life";
  for (const t of d.towers) {
    if (!t || !num(t.cellX) || !num(t.cellY) || !num(t.type) || !num(t.currentHp) || !num(t.placedWave) || !num(t.ownerId)) return "bad tower";
    if (!TOWER_TYPES.includes(t.type as never)) return "unknown tower type";
    if (!isInsideField(t.cellX, t.cellY)) return "tower outside the field";
  }
  for (const e of d.rewardCounts) if (!e || !num(e.type) || !num(e.count)) return "bad reward count";
  return null;
}

/** Restores a save into a new GameState, or null if the data is unusable (corrupt in a way parseSave cannot see). */
export function tryRestore(data: GameSaveData, seed: number): GameState | null {
  try {
    if (validateSave(data) !== null) return null;
    return restoreSave(data, { seed });
  } catch {
    return null;
  }
}

export class Flow {
  screen: Screen = "title";
  /** START pressed while a save exists: "overwrite?" confirm is open */
  confirmOverwrite = false;
  pauseOpen = false;
  /** CO-OP match in progress: no saves, no tutorial, the pause menu does not freeze the (shared) simulation */
  coop = false;
  /** P8: a phone is held in portrait: the "Rotate your device" notice is up. Single player freezes the simulation; CO-OP cannot (shared). */
  portrait = false;
  /** TutorialUI.SkipTutorial: set before entering a game, consumed by Tutorial.begin */
  skipTutorial = false;
  readonly tutorial = new Tutorial();
  /** last message for the title / pause screens (e.g. "SAVED"); `statusSeq` increments on every change so a view can time it out */
  status = "";
  statusSeq = 0;

  /** called whenever a game is entered (new / continue / retry), e.g. to clear the input selection */
  onEnterGame: (() => void) | null = null;
  /** called whenever the title is shown again (e.g. to leave a CO-OP room) */
  onToTitle: (() => void) | null = null;

  private session: Session;
  private store: SaveStore;
  private now: () => string;
  private newSeed: () => number;

  constructor(deps: FlowDeps) {
    this.session = deps.session;
    this.store = deps.store;
    this.now = deps.now ?? (() => new Date().toISOString());
    this.newSeed = deps.newSeed ?? (() => Date.now() >>> 0);
    this.session.onEvent((e) => this.onGameEvent(e));
    this.syncBlocked();
  }

  /** The simulation and the game input are frozen. */
  get blocking(): boolean {
    return this.screen !== "game" || this.pauseOpen || this.tutorial.active || this.portrait;
  }

  /** The simulation is frozen (CO-OP: the pause menu only blocks the local input; the partner keeps playing). */
  private get simBlocked(): boolean {
    return this.screen !== "game" || (this.pauseOpen && !this.coop) || this.tutorial.active || (this.portrait && !this.coop);
  }

  get isGameOver(): boolean {
    return this.session.state.phase === GamePhase.GameOver;
  }

  hasSave(): boolean {
    return this.store.hasSave();
  }

  /** PauseMenuUI.IsSaveAllowed (single player: Setup phase only) */
  canSave(): boolean {
    return !this.coop && this.screen === "game" && this.session.state.phase === GamePhase.Setup;
  }

  /** PauseMenuUI.CanOpen: not on the title, not at Game Over, not while the tutorial is up. */
  canOpenPause(): boolean {
    return this.screen === "game" && !this.isGameOver && !this.tutorial.active && !this.pauseOpen;
  }

  // ------------------------------------------------------------ events
  private onGameEvent(e: GameEvent): void {
    if (this.screen !== "game" || this.coop) return; // CO-OP: saves are disabled (as in Unity)
    if (e.type === "phaseChanged") {
      if (e.phase === GamePhase.Setup) this.store.save(captureSave(this.session.state, this.now())); // GameLoopCoroutine autosave
      this.tutorial.onPhaseChanged(e.phase, e.wave);
      this.syncBlocked();
    } else if (e.type === "gameOver") {
      this.store.delete(); // GameManager.TriggerGameOver
      this.tutorial.onPhaseChanged(GamePhase.GameOver, e.wave);
      this.syncBlocked();
    }
  }

  private syncBlocked(): void {
    this.session.blocked = this.simBlocked;
  }

  private setStatus(s: string): void {
    this.status = s;
    this.statusSeq++;
  }

  // ------------------------------------------------------------ title
  /** START. With an existing save the overwrite confirm opens first (there is no mode select: single player only). */
  clickStart(): void {
    if (this.screen !== "title") return;
    if (this.hasSave()) {
      this.confirmOverwrite = true;
      return;
    }
    this.startNewGame();
  }

  /** "START NEW GAME" in the confirm */
  confirmOverwriteYes(): void {
    if (this.confirmOverwrite) this.startNewGame();
  }

  /** CANCEL: closes the confirm (Unity goes back to the mode select, which does not exist here). */
  confirmOverwriteNo(): void {
    this.confirmOverwrite = false;
  }

  /** TitleScreenManager.StartNewGame: delete the old save first so a crash right after cannot leave CONTINUE pointing at an old board. */
  private startNewGame(): void {
    this.store.delete();
    this.enterGame(null);
  }

  /** CONTINUE. Returns false (and sets `status`) when there is no usable save. */
  clickContinue(): boolean {
    if (this.screen !== "title") return false;
    const data = this.store.load();
    const state = data ? tryRestore(data, this.newSeed()) : null;
    if (!state) {
      this.setStatus(data ? "The save data is damaged and could not be loaded." : "No saved game found.");
      return false;
    }
    this.skipTutorial = true; // TitleScreenManager.OnContinueClicked
    this.enterGame(state);
    return true;
  }

  private enterGame(state: GameState | null): void {
    this.coop = false;
    this.session.role = "single";
    this.session.playerId = 0;
    this.session.sendCommand = null;
    this.session.mirrorTick = null;
    this.confirmOverwrite = false;
    this.pauseOpen = false;
    this.screen = "game";
    this.status = "";
    if (state) this.session.setState(state);
    else this.session.restart(this.newSeed());
    // the first Setup event was delivered inside setState (autosave); now start the tutorial for the current state
    this.tutorial.begin(this.session.state, this.skipTutorial);
    this.skipTutorial = false;
    this.syncBlocked();
    this.onEnterGame?.();
  }

  /** TitleScreen CO-OP button: opens the lobby (the connection itself is CoopManager's). */
  openLobby(): void {
    if (this.screen !== "title") return;
    this.confirmOverwrite = false;
    this.status = "";
    this.screen = "lobby";
    this.syncBlocked();
  }

  /** Lobby BACK / match end: back to the title. */
  closeLobby(): void {
    this.toTitle();
  }

  /** The CO-OP match starts (the role / playerId were set by CoopManager): no tutorial, no saves, the existing save is untouched. */
  enterCoopGame(state: GameState): void {
    this.coop = true;
    this.confirmOverwrite = false;
    this.pauseOpen = false;
    this.screen = "game";
    this.status = "";
    this.session.setState(state);
    this.tutorial.begin(this.session.state, true);
    this.syncBlocked();
    this.onEnterGame?.();
  }

  /** Debug hook (?autotest): enter a new game directly, keeping any existing save. */
  debugStart(skipTutorial: boolean): void {
    this.skipTutorial = skipTutorial;
    this.enterGame(null);
  }

  // ------------------------------------------------------------ phone (P8)
  /** Portrait on a phone (main.ts, from the window size): blocks input; single player also stops the simulation. */
  setPortrait(v: boolean): void {
    if (this.portrait === v) return;
    this.portrait = v;
    this.syncBlocked();
  }

  /**
   * The page went to the background (visibilitychange: hidden). Single player: pause (the PAUSE button state, so the player
   * sees PLAY when coming back) and, in Setup, save (the autosave only happens at the start of a Setup phase).
   * CO-OP: nothing (the shared match cannot pause; a dropped socket ends it, see spec.md).
   */
  onPageHidden(): void {
    if (this.screen !== "game" || this.coop || this.isGameOver) return;
    if (this.canSave()) this.store.save(captureSave(this.session.state, this.now()));
    this.session.paused = true;
  }

  // ------------------------------------------------------------ pause menu
  openPause(): boolean {
    if (!this.canOpenPause()) return false;
    this.pauseOpen = true;
    this.status = "";
    this.syncBlocked();
    return true;
  }

  closePause(): void {
    this.pauseOpen = false;
    this.syncBlocked();
  }

  /** PauseMenuUI.OnSaveClicked: "SAVED" / "SAVE FAILED" */
  saveNow(): boolean {
    if (!this.canSave()) return false;
    const ok = this.store.save(captureSave(this.session.state, this.now()));
    this.setStatus(ok ? "SAVED" : "SAVE FAILED");
    return ok;
  }

  /** PauseMenuUI.OnSaveAndTitleClicked: saves when allowed (otherwise just leaves), then back to the title with the tutorial re-armed. */
  saveAndTitle(): void {
    if (this.canSave()) this.store.save(captureSave(this.session.state, this.now()));
    this.toTitle();
  }

  // ------------------------------------------------------------ game over
  /** GameOverUI.OnRetryClicked: new game, no tutorial. The save was deleted at Game Over; the new Setup autosaves. */
  retry(): void {
    if (!this.isGameOver || this.coop) return;
    this.skipTutorial = true;
    this.enterGame(null);
  }

  /** GameOverUI.OnTitleClicked */
  gameOverTitle(): void {
    if (!this.isGameOver) return;
    this.toTitle();
  }

  private toTitle(): void {
    this.coop = false;
    this.onToTitle?.();
    this.skipTutorial = false; // starting again from the title shows the tutorial
    this.pauseOpen = false;
    this.confirmOverwrite = false;
    this.screen = "title";
    this.status = "";
    this.syncBlocked();
  }

  // ------------------------------------------------------------ tutorial
  tutorialNext(): void {
    this.tutorial.next();
    this.syncBlocked();
  }
}
