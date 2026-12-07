// OperatorAbilityManager.cs port: 4 abilities, cooldowns, loadout and the Sync Combo (2 players, CO-OP).
// Unity gates all of this behind IsCoop. The browser port mirrors that: state.config.abilitiesEnabled defaults to false
// (single player) and createGame({coop:true}) turns it on.
import { ABILITY_COOLDOWN_SECONDS, ABILITY_EFFECTS, ABILITY_NAMES, COMBO, COMBO_NAMES } from "./data";
import { applyEnemySlow, applyTaunt, damageEnemy, standardEnemyHpForWave } from "./enemies";
import { applyOvercharge, applyReinforce, healTowerFull, healTowerUncapped, resetOfflineGraceTimer, type CommandResult } from "./towers";
import { dist, emit, type AbilityActivation, type GameState, type Vec } from "./state";
import { ComboKind, GamePhase, OperatorAbilityType, TowerType } from "./types";

const fail = (reason: string): CommandResult => ({ ok: false, reason });

/** OperatorAbilityManager.GetLoadout */
export function getLoadout(state: GameState, ownerId: number, slot: number): OperatorAbilityType {
  return state.abilities.loadouts[ownerId === 1 ? 1 : 0][slot === 1 ? 1 : 0];
}

/** OperatorAbilityManager.SetLoadout (chosen before the match; Setup phase only here). */
export function setLoadout(state: GameState, ownerId: number, slot1: OperatorAbilityType, slot2: OperatorAbilityType): CommandResult {
  if (state.phase !== GamePhase.Setup) return fail("Loadout can only be changed during the Setup phase");
  const p = ownerId === 1 ? 1 : 0;
  state.abilities.loadouts[p] = [slot1, slot2];
  return { ok: true };
}

/** OperatorAbilityManager.GetCooldownRemaining */
export function getCooldownRemaining(state: GameState, ownerId: number, slot: number): number {
  return state.abilities.cooldowns[ownerId === 1 ? 1 : 0][slot === 1 ? 1 : 0];
}

/** OperatorAbilityManager.Update (cooldown part): ticks in every phase. */
export function updateAbilities(state: GameState, dt: number): void {
  if (!state.config.abilitiesEnabled) return;
  for (const row of state.abilities.cooldowns) {
    for (let s = 0; s < row.length; s++) if (row[s] > 0) row[s] = Math.max(0, row[s] - dt);
  }
}

/** OperatorAbilityManager.FindTowerAtPoint: nearest tower within OverchargeTargetPickTolerance. */
function findTowerAtPoint(state: GameState, point: Vec) {
  let best = null as GameState["towers"][number] | null;
  let bestDist: number = ABILITY_EFFECTS.overchargePickTolerance;
  for (const t of state.towers) {
    if (t.dead) continue;
    const d = dist(t.pos, point);
    if (d <= bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

/** OperatorAbilityManager.IsComboWindowOpenFor: the partner cast within the last ComboWindowSeconds (HUD "SYNC COMBO READY!") */
export function isComboWindowOpenFor(state: GameState, ownerId: number): boolean {
  const a = state.coop.lastActivation;
  if (!a || !state.isCoop) return false;
  if (a.ownerId === (ownerId === 1 ? 1 : 0)) return false;
  return state.time - a.time <= COMBO.windowSeconds;
}

/** OperatorAbilityManager.ResolveComboKind. Priority: same type > Shatter > Focus Fire > Reinforce. */
export function resolveComboKind(a: OperatorAbilityType, b: OperatorAbilityType): ComboKind {
  if (a === b) {
    if (a === OperatorAbilityType.Overcharge) return ComboKind.FullBurst;
    if (a === OperatorAbilityType.FreezeZone) return ComboKind.DeepFreeze;
    if (a === OperatorAbilityType.FieldRepair) return ComboKind.FullRestore;
    return ComboKind.FocusFire; // Taunt x Taunt: no dedicated combo, treated as "Taunt x any"
  }
  const has = (t: OperatorAbilityType): boolean => a === t || b === t;
  if (has(OperatorAbilityType.Overcharge) && has(OperatorAbilityType.FreezeZone)) return ComboKind.Shatter;
  if (has(OperatorAbilityType.TauntBeacon)) return ComboKind.FocusFire;
  return ComboKind.Reinforce; // Field Repair x (Overcharge | Freeze Zone)
}

/** OperatorAbilityManager.TryActivateAbility. */
export function tryActivateAbility(state: GameState, ownerId: number, slot: number, castPosition: Vec): CommandResult {
  if (!state.config.abilitiesEnabled) return fail("Operator abilities are disabled");
  if (state.phase !== GamePhase.Defense) return fail("Abilities can only be used during the Defense phase");
  const p = ownerId === 1 ? 1 : 0;
  const s = slot === 1 ? 1 : 0;
  const type = getLoadout(state, p, s);
  const cd = state.abilities.cooldowns[p][s];
  if (cd > 0) {
    const msg = `${ABILITY_NAMES[type].toUpperCase()} is on cooldown (${Math.ceil(cd)}s)`;
    emit(state, { type: "toast", message: msg, ownerId: p });
    return fail(msg);
  }
  if (type === OperatorAbilityType.Overcharge && findTowerAtPoint(state, castPosition) === null) {
    const msg = "Overcharge: no tower under cursor";
    emit(state, { type: "toast", message: msg, ownerId: p });
    return fail(msg);
  }

  const pos: Vec = { x: castPosition.x, y: castPosition.y };
  const curr: AbilityActivation = { ownerId: p, slot: s, type, pos, time: state.time };

  // ===== Sync Combo: a different player within COMBO.windowSeconds and COMBO.radius =====
  const prev = state.coop.lastActivation;
  if (state.isCoop && prev && prev.ownerId !== p && state.time - prev.time <= COMBO.windowSeconds && dist(prev.pos, pos) <= COMBO.radius) {
    const kind = resolveComboKind(prev.type, type);
    // Full addition: the caster's own single effect first, then the combo extra (the first caster's effect already ran)
    executeAbilityEffect(state, type, pos, 1);
    executeCombo(state, kind, prev, curr);
    state.abilities.cooldowns[p][s] = ABILITY_COOLDOWN_SECONDS[type] * (1 - COMBO.cooldownReductionRatio);
    const pc = state.abilities.cooldowns[prev.ownerId];
    pc[prev.slot] = Math.max(0, pc[prev.slot] * (1 - COMBO.cooldownReductionRatio));
    emit(state, { type: "comboTriggered", name: COMBO_NAMES[kind], position: pos });
    emit(state, { type: "abilityUsed", ownerId: p, slot: s, ability: type, position: pos });
    state.coop.lastActivation = null; // consumed: no chains in a 2-player game
    return { ok: true };
  }

  executeAbilityEffect(state, type, pos, 1);
  state.abilities.cooldowns[p][s] = ABILITY_COOLDOWN_SECONDS[type];
  if (state.isCoop) state.coop.lastActivation = curr;
  emit(state, { type: "abilityUsed", ownerId: p, slot: s, ability: type, position: { x: pos.x, y: pos.y } });
  return { ok: true };
}

/** OperatorAbilityManager.ExecuteCombo */
function executeCombo(state: GameState, kind: ComboKind, prev: AbilityActivation, curr: AbilityActivation): void {
  switch (kind) {
    case ComboKind.FullBurst:
      for (const t of towersWithin(state, curr.pos, COMBO.radius)) applyOvercharge(state, t, ABILITY_EFFECTS.overchargeDurationSeconds);
      break;
    case ComboKind.DeepFreeze:
      for (const e of state.enemies) {
        if (!e.dead && dist(e.pos, curr.pos) <= COMBO.radius) applyEnemySlow(e, COMBO.deepFreezeSlowPercent, COMBO.deepFreezeSlowDurationSeconds);
      }
      break;
    case ComboKind.FullRestore:
      for (const t of towersWithin(state, curr.pos, COMBO.radius)) {
        healTowerFull(t);
        resetOfflineGraceTimer(t);
      }
      break;
    case ComboKind.Shatter: {
      // centred on the Freeze Zone side so the damaged set equals the slowed set
      const center = prev.type === OperatorAbilityType.FreezeZone ? prev.pos : curr.pos;
      const bonus = standardEnemyHpForWave(state.wave) * COMBO.shatterDamagePercentOfBaselineHp;
      for (const e of [...state.enemies]) {
        if (e.dead || !(e.slowTimer > 0) || dist(e.pos, center) > COMBO.radius) continue;
        e.lastDamageOwnerId = curr.ownerId; // credited to the player who completed the combo
        damageEnemy(state, e, bonus);
      }
      break;
    }
    case ComboKind.FocusFire: {
      // the "other" effect (not Taunt Beacon; for Taunt x Taunt the caster's own) again at x1.5 range, at its own position
      const prevIsTaunt = prev.type === OperatorAbilityType.TauntBeacon;
      const other = prevIsTaunt ? curr : prev;
      executeAbilityEffect(state, other.type, other.pos, COMBO.focusFireRangeMultiplier);
      break;
    }
    case ComboKind.Reinforce: {
      const center = prev.type === OperatorAbilityType.FieldRepair ? prev.pos : curr.pos;
      for (const t of towersWithin(state, center, COMBO.radius)) {
        healTowerUncapped(t, t.maxHp * ABILITY_EFFECTS.fieldRepairHealPercent);
        applyReinforce(state, t, COMBO.reinforceDurationSeconds);
      }
      break;
    }
  }
}

function towersWithin(state: GameState, center: Vec, radius: number) {
  return state.towers.filter((t) => !t.dead && t.type !== TowerType.Barricade && dist(t.pos, center) <= radius);
}

/** OperatorAbilityManager.ExecuteAbilityEffect */
function executeAbilityEffect(state: GameState, type: OperatorAbilityType, pos: Vec, radiusMultiplier: number): void {
  const fx = ABILITY_EFFECTS;
  switch (type) {
    case OperatorAbilityType.Overcharge: {
      const t = findTowerAtPoint(state, pos);
      if (t) applyOvercharge(state, t, fx.overchargeDurationSeconds);
      break;
    }
    case OperatorAbilityType.FieldRepair: {
      // AreaHealTowers: 30% max HP, ignores the heal cap, Outposts excluded
      const r = fx.fieldRepairRadius * radiusMultiplier;
      for (const t of state.towers) {
        if (t.dead || t.type === TowerType.Barricade) continue;
        if (dist(t.pos, pos) <= r) healTowerUncapped(t, t.maxHp * fx.fieldRepairHealPercent);
      }
      break;
    }
    case OperatorAbilityType.FreezeZone: {
      const r = fx.freezeZoneRadius * radiusMultiplier;
      for (const e of state.enemies) {
        if (!e.dead && dist(e.pos, pos) <= r) applyEnemySlow(e, fx.freezeZoneSlowPercent, fx.freezeZoneSlowDurationSeconds);
      }
      break;
    }
    case OperatorAbilityType.TauntBeacon: {
      const r = fx.tauntBeaconRadius * radiusMultiplier;
      for (const e of state.enemies) {
        if (!e.dead && dist(e.pos, pos) <= r) applyTaunt(e, pos, fx.tauntBeaconDurationSeconds);
      }
      break;
    }
  }
}
