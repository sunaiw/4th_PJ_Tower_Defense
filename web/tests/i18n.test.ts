import { afterEach, describe, expect, it } from "vitest";
import { ABILITY_NAMES, COMBO_NAMES, HEAL_CORE, REWARD_DESCRIPTIONS, REWARD_SHORT_NAMES, TOWER_DEFINITIONS } from "../src/core";
import { PLACEMENT_MESSAGES, TOWER_ENUM_NAMES } from "../src/core/towers";
import { EN, JA, detectLang, getLang, setLang, t, tm, type Key } from "../src/i18n";

const keys = Object.keys(EN) as Key[];
/** Entries that are intentionally identical in both languages (proper nouns / symbols). */
const SAME_ALLOWED = new Set<Key>(["ui.langButton", "hud.chip", "hud.cardLocked"]);
const placeholders = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();

afterEach(() => setLang("en"));

describe("i18n dictionaries", () => {
  it("ja has no empty strings and no untranslated copies of en", () => {
    for (const k of keys) {
      expect(JA[k].trim(), k).not.toBe("");
      if (!SAME_ALLOWED.has(k)) expect(JA[k], `${k} is not translated`).not.toBe(EN[k]);
    }
  });

  it("ja uses the same {placeholders} as en", () => {
    for (const k of keys) expect(placeholders(JA[k]), k).toEqual(placeholders(EN[k]));
  });

  it("every tutorial page exists", () => {
    for (const [prefix, n] of [["tut.setup", 10], ["tut.defense", 3], ["tut.reward", 1], ["tut.wave2", 1]] as const) {
      for (let i = 0; i < n; i++) expect(keys).toContain(`${prefix}.${i}`);
    }
  });
});

describe("language selection", () => {
  it("stored choice wins, then navigator.language, else English", () => {
    expect(detectLang("en", "ja-JP")).toBe("en");
    expect(detectLang("ja", "en-US")).toBe("ja");
    expect(detectLang(null, "ja-JP")).toBe("ja");
    expect(detectLang(null, "JA")).toBe("ja");
    expect(detectLang(null, "en-US")).toBe("en");
    expect(detectLang("fr", "de")).toBe("en");
    expect(detectLang(undefined, undefined)).toBe("en");
  });

  it("defaults to English in tests", () => {
    expect(getLang()).toBe("en");
  });
});

describe("tm(): game messages", () => {
  it("every English message / name the game produces has a translation", () => {
    const texts: string[] = [
      ...Object.values(PLACEMENT_MESSAGES),
      ...Object.values(REWARD_SHORT_NAMES),
      ...Object.values(REWARD_DESCRIPTIONS),
      ...Object.values(HEAL_CORE.titles),
      ...Object.values(HEAL_CORE.descriptions),
      ...Object.values(ABILITY_NAMES),
      ...Object.values(COMBO_NAMES),
      ...Object.values(TOWER_ENUM_NAMES),
      ...TOWER_DEFINITIONS.map((d) => d.displayName),
      "Not your tower",
      "Not enough cost to place this item!",
      "Placement limit (3) reached for Barricade in this setup phase!",
      "Cannot place Healer before Wave 3!",
      "Cannot place Normal during Defense phase.",
      "OVERCHARGE is on cooldown (25s)",
      "All Tower Armor +5% per stack (max 90%)",
      "Union request sent. Waiting for approval...",
      "It's not your turn to pick",
    ];
    setLang("ja");
    for (const s of texts) expect(tm(s), s).not.toBe(s);
  });

  it("captures parameters and translates names inside them", () => {
    setLang("ja");
    expect(tm("Cannot place Healer before Wave 3!")).toBe("ヒーラーはウェーブ3から配置できます！");
    expect(tm("OVERCHARGE is on cooldown (25s)")).toBe("オーバーチャージはクールダウン中です（25秒）");
    expect(tm("Placement limit (3) reached for Barricade in this setup phase!")).toContain("アウトポスト");
  });

  it("returns unknown text unchanged and everything unchanged in English", () => {
    setLang("ja");
    expect(tm("something unknown")).toBe("something unknown");
    setLang("en");
    expect(tm("Cannot place here")).toBe("Cannot place here");
    expect(t("ui.reachedWave", { n: 4 })).toBe("Reached Wave 4");
  });
});
