// TutorialUI.cs logic (no DOM). Shown from the Setup phase of Wave 1 until the Setup phase of Wave 2; pages change with the
// phase and are advanced with Next. While a page is open the simulation is frozen (Unity: Time.timeScale = 0).
import { GamePhase } from "./core";

// Page texts are TutorialUI.BuildPageContents verbatim, except the two spots marked [web] where Unity describes drag & drop
// (the browser version selects a card and clicks the map instead; see spec.md).
const SETUP_PAGES: readonly string[] = [
  "The top bar shows WAVE (current wave number), PHASE (current phase), and COST (points available for placing towers).\nThe bottom bar shows cards for placing towers, outposts, and more.",
  // [web] Unity: "Placing a Tower: Drag a card from the bottom bar and drop it on the map. You need enough COST to place it. ..."
  "Placing a Tower: Click a card in the bottom bar (or press 1-6), then left-click the map to place it. You need enough COST to place it. Placement is also rejected if the spot is out of outpost supply range or if it would block the enemy path — the reason appears at the top right of the screen.",
  "Removing a Tower: During the Setup phase, right-click a tower to remove it and refund its cost. Only towers placed in the current wave can be removed — Outposts are exempt from that rule.",
  "Left-click a tower to toggle its attack range circle on/off. The display resets whenever the phase changes. During the Defense phase, simply hover over a tower to see its range.",
  // [web] Unity: "... While dragging a card, the valid area is highlighted in green."
  "The Outpost is your supply hub. It costs nothing and never attacks, but you can only place 3 per wave.\nOnce you have an Outpost, every other tower must be placed inside a supply zone. While a card is selected, the valid area is highlighted in green.",
  "A tower connected to an Outpost relays supply to the next one, so the network can extend up to 2 towers away from an Outpost. Beyond that, no more relaying — you need a new Outpost.",
  "Outposts have HP and can be destroyed. Normal enemies target them only as a last resort, but the yellow BarricadeBuster (Wave 4+) attacks only Outposts, destroying any nearby one in a single shot.\nEvery tower recovers 50% of its max HP at the start of each Setup phase.",
  "If a tower is cut off from the supply network, it blinks for 3 seconds and then goes Offline — grayed out, it stops attacking and healing, but still stands as an obstacle and a target.\nPlace an Outpost nearby to reconnect it and bring it back online instantly.",
  "The Core on the right edge of the map is your base — if its HP reaches 0, it's game over. Enemies appear from the EnemySpawners on the left edge and march toward the Core.",
  "Once you're ready, press the button on screen to start the wave.",
];

const DEFENSE_PAGES: readonly string[] = [
  "The Defense phase has begun. Defeat all enemies (or wait until no more spawn and none remain) to clear the wave. Watch out — if the Core's life reaches 0, it's game over.",
  "Hover over a Tower or Enemy to see its HP displayed above it. Use this to track the battle.",
  "During the Defense phase only Outpost cards can be used — every other card is dimmed. Use them to repair a broken supply network on the spot, but you can't place one on a cell where an enemy is standing.",
];

const REWARD_PAGES: readonly string[] = [
  "After clearing a wave, choose 1 of 3 rewards. One option is always a Core repair. Tower upgrades can be picked multiple times, stacking their effect further. Acquired rewards are shown in the bottom-right of the screen with their count.",
];

const WAVE2_SETUP_PAGES: readonly string[] = [
  "Tower upgrades you acquired keep their effect for the rest of the game, while Core Shield lasts only for the next wave. Check the bottom-right indicators anytime to see which rewards you have and how many.",
];

export const TUTORIAL_PAGES = {
  setup: SETUP_PAGES,
  defense: DEFENSE_PAGES,
  reward: REWARD_PAGES,
  wave2Setup: WAVE2_SETUP_PAGES,
} as const;

function pagesForPhase(phase: GamePhase): readonly string[] | null {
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
  private pages: readonly string[] | null = null;
  pageIndex = 0;
  private isFinalPageSet = false;
  /** true = never show again (SkipTutorial, closed the last page, or Game Over) */
  finished = true;

  /** A panel is open (the game is frozen and input is blocked). */
  get active(): boolean {
    return this.pages !== null;
  }
  get text(): string {
    return this.pages ? this.pages[this.pageIndex] : "";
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
    return this.isFinalPageSet && last ? "Close" : "Next";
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

  private show(pages: readonly string[] | null): void {
    this.pages = pages && pages.length > 0 ? pages : null;
    this.pageIndex = 0;
  }
}
