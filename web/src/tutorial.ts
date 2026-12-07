// TutorialUI.cs logic (no DOM). Shown from the Setup phase of Wave 1 until the Setup phase of Wave 2; pages change with the
// phase and are advanced with Next. While a page is open the simulation is frozen (Unity: Time.timeScale = 0).
import { GamePhase } from "./core";
import { EN, t, type Key } from "./i18n";

// Page texts are TutorialUI.BuildPageContents verbatim (English in src/i18n.ts, `tut.*`), except the two spots marked [web]
// where Unity describes drag & drop (the browser version selects a card and clicks the map instead; see spec.md).
const range = (prefix: string, n: number): readonly Key[] => Array.from({ length: n }, (_, i) => `${prefix}.${i}` as Key);
const SETUP_PAGES = range("tut.setup", 10);
const DEFENSE_PAGES = range("tut.defense", 3);
const REWARD_PAGES = range("tut.reward", 1);
const WAVE2_SETUP_PAGES = range("tut.wave2", 1);

/** The English page texts (tests / docs); the UI shows `Tutorial.text`, which follows the language. */
export const TUTORIAL_PAGES = {
  setup: SETUP_PAGES.map((k) => EN[k]),
  defense: DEFENSE_PAGES.map((k) => EN[k]),
  reward: REWARD_PAGES.map((k) => EN[k]),
  wave2Setup: WAVE2_SETUP_PAGES.map((k) => EN[k]),
} as const;

/** Pages that mention mouse-only actions (click / right-click / hover) have a touch wording (`<key>.touch`, P8). */
const TOUCH_VARIANTS: ReadonlySet<Key> = new Set<Key>(["tut.setup.1", "tut.setup.2", "tut.setup.3", "tut.defense.1"]);

/** Text of a page key: the touch wording on touch devices where one exists. */
export function tutorialPageText(key: Key, touch: boolean): string {
  return t(touch && TOUCH_VARIANTS.has(key) ? (`${key}.touch` as Key) : key);
}

function pagesForPhase(phase: GamePhase): readonly Key[] | null {
  switch (phase) {
    case GamePhase.Setup:
      return SETUP_PAGES;
    case GamePhase.Defense:
      return DEFENSE_PAGES;
    case GamePhase.Reward:
      return REWARD_PAGES;
    default:
      return null;
  }
}

export class Tutorial {
  private pages: readonly Key[] | null = null;
  pageIndex = 0;
  private isFinalPageSet = false;
  /** true = never show again (SkipTutorial, closed the last page, or Game Over) */
  finished = true;
  /** touch device (InputMode.mobileUi): show the touch wording for the placement / selling / range / HP pages */
  touch = false;

  /** A panel is open (the game is frozen and input is blocked). */
  get active(): boolean {
    return this.pages !== null;
  }
  get text(): string {
    return this.pages ? tutorialPageText(this.pages[this.pageIndex]!, this.touch) : "";
  }
  get pageCount(): number {
    return this.pages ? this.pages.length : 0;
  }
  /** "1 / 10" */
  get indicator(): string {
    return this.pages ? `${this.pageIndex + 1} / ${this.pages.length}` : "";
  }
  /** TutorialUI.RefreshPageText: the very last page of the final set says Close, every other page says Next. */
  get buttonLabel(): string {
    const last = this.pages !== null && this.pageIndex >= this.pages.length - 1;
    return this.isFinalPageSet && last ? t("ui.close") : t("ui.next");
  }

  /** TutorialUI.Start: skip = SkipTutorial (CONTINUE / RETRY). Shows the current phase's pages when the game is at Wave 1. */
  begin(state: { wave: number; phase: GamePhase }, skip: boolean): void {
    this.pages = null;
    this.pageIndex = 0;
    this.isFinalPageSet = false;
    this.finished = skip;
    if (!this.finished && state.wave === 1) this.show(pagesForPhase(state.phase));
  }

  /** TutorialUI.HandlePhaseChanged + HandleWaveNumberChanged (the core has no wave-number event; the wave-2 Setup event stands in). */
  onPhaseChanged(phase: GamePhase, wave: number): void {
    if (this.finished) return;
    if (phase === GamePhase.GameOver) {
      this.finished = true;
      this.pages = null;
      return;
    }
    if (wave === 2 && !this.isFinalPageSet) {
      this.isFinalPageSet = true;
      this.show(WAVE2_SETUP_PAGES);
      return;
    }
    if (this.isFinalPageSet || wave !== 1) return;
    this.show(pagesForPhase(phase));
  }

  /** TutorialUI.OnNextButtonClicked */
  next(): void {
    if (!this.pages) return;
    if (this.pageIndex < this.pages.length - 1) {
      this.pageIndex++;
      return;
    }
    if (this.isFinalPageSet) this.finished = true;
    this.pages = null;
  }

  private show(pages: readonly Key[] | null): void {
    this.pages = pages && pages.length > 0 ? pages : null;
    this.pageIndex = 0;
  }
}
