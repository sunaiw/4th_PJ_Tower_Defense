// RewardManager.cs port: offer draw (1 guaranteed HealCore + 2 weighted buffs, shuffled), selection and effects.
import { COOP, HEAL_CORE, MAX_ARMOR, MAX_OFFERS, REWARD_DESCRIPTIONS, REWARD_POOL, REWARD_SHORT_NAMES } from "./data";
import { rngInt, rngRange } from "./rng";
import { activateCoreShield, emit, healLife, increaseMaxLife, type GameState, type RewardOffer } from "./state";
import { recomputeAllTowerStats, type CommandResult } from "./towers";
import { RewardType } from "./types";

/** RewardManager.BuildOfferText */
export function buildOffer(type: RewardType, value: number): RewardOffer {
  if (type === RewardType.HealCore) {
    if (value === -1) {
      return { type, value, title: HEAL_CORE.titles.fortify, description: HEAL_CORE.descriptions.fortify };
    }
    if (value === HEAL_CORE.emergencyHeal) {
      return { type, value, title: HEAL_CORE.titles.emergency, description: HEAL_CORE.descriptions.emergency };
    }
    return { type, value, title: HEAL_CORE.titles.default, description: HEAL_CORE.descriptions.default };
  }
  const description =
    type === RewardType.IncreaseTowerArmor
      ? `All Tower Armor +5% per stack (max ${MAX_ARMOR.toFixed(0)}%)`
      : REWARD_DESCRIPTIONS[type];
  return { type, value, title: REWARD_SHORT_NAMES[type], description };
}

/** RewardManager.CreateOffer: HealCore value = 2, 3 when life <= 5, -1 (max life +1) when life is full. */
function createHealCoreOffer(state: GameState): RewardOffer {
  let value: number = HEAL_CORE.defaultHeal;
  if (state.life >= state.initialLife) value = -1; // special value: max life up
  else if (state.life <= HEAL_CORE.emergencyLifeThreshold) value = HEAL_CORE.emergencyHeal;
  return buildOffer(RewardType.HealCore, value);
}

/**
 * RewardManager.ShowRewardSelection. RNG order: 2 weighted draws (Random.Range(0, total), `randValue <= cumulative`),
 * each removing the chosen entry, then a Fisher-Yates shuffle (n from last to 1, k = Range(0, n+1)).
 */
export function showRewardSelection(state: GameState): void {
  const offers: RewardOffer[] = [createHealCoreOffer(state)];
  const types = REWARD_POOL.map((r) => r.type);
  const weights = REWARD_POOL.map((r) => r.weight);
  for (let step = 0; step < MAX_OFFERS - 1; step++) {
    if (types.length === 0) break;
    const total = weights.reduce((a, b) => a + b, 0);
    const rv = rngRange(state, 0, total);
    let sum = 0;
    let idx = 0;
    for (let i = 0; i < weights.length; i++) {
      sum += weights[i];
      if (rv <= sum) {
        idx = i;
        break;
      }
    }
    offers.push(buildOffer(types[idx], 0));
    types.splice(idx, 1);
    weights.splice(idx, 1);
  }
  for (let n = offers.length - 1; n > 0; n--) {
    const k = rngInt(state, n + 1);
    [offers[k], offers[n]] = [offers[n], offers[k]];
  }
  state.rewardOffer = { offers, wave: state.wave };
  state.coop.rewardHover = -1;
  emit(state, { type: "rewardOffered", wave: state.wave });
}

/** RewardManager.ApplyRewardEffect */
function applyRewardEffect(state: GameState, offer: RewardOffer): void {
  if (offer.type === RewardType.HealCore) {
    if (offer.value === -1) increaseMaxLife(state, HEAL_CORE.fortifyMaxLifeIncrease);
    else healLife(state, offer.value);
  } else if (offer.type === RewardType.CoreShield) {
    activateCoreShield(state);
  }
}

/** RewardManager.ComputeChooser (CO-OP): the cleared wave's owner. Odd wave -> player 0, even wave -> player 1. */
export function computeRewardChooser(wave: number): number {
  return wave % 2 === 1 ? COOP.rewardChooserOddWaveOwner : COOP.rewardChooserEvenWaveOwner;
}

/** RewardManager.TrySetHoverAsOwner: only the chooser's hover is shared (-1 = none). */
export function setRewardHover(state: GameState, playerId: number, index: number): CommandResult {
  const ro = state.rewardOffer;
  if (!state.isCoop || !ro) return { ok: false, reason: "No reward is being offered" };
  if (playerId !== computeRewardChooser(ro.wave)) return { ok: false, reason: "It's not your turn to pick" };
  if (!Number.isInteger(index) || index < -1 || index >= ro.offers.length) return { ok: false, reason: "Invalid reward index" };
  state.coop.rewardHover = index;
  return { ok: true };
}

/**
 * RewardManager.ExecuteSelect (single player / host). Returns the picked offer; the caller (step.ts) advances the wave.
 * CO-OP: only the chooser (alternating by wave) may pick; others get "It's not your turn to pick".
 */
export function selectReward(state: GameState, index: number, playerId = 0): CommandResult & { offer?: RewardOffer } {
  const ro = state.rewardOffer;
  if (!ro) return { ok: false, reason: "No reward is being offered" };
  if (state.isCoop && playerId !== computeRewardChooser(ro.wave)) {
    emit(state, { type: "toast", message: "It's not your turn to pick", ownerId: playerId });
    return { ok: false, reason: "It's not your turn to pick" };
  }
  if (index < 0 || index >= ro.offers.length) return { ok: false, reason: "Invalid reward index" };
  const offer = ro.offers[index];
  state.rewardOffer = null;
  state.coop.rewardHover = -1;
  applyRewardEffect(state, offer);
  state.rewardCounts[offer.type]++;
  recomputeAllTowerStats(state); // OnRewardsUpdated
  emit(state, { type: "rewardPicked", rewardType: offer.type, wave: ro.wave });
  return { ok: true, offer };
}
