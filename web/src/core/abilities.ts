// OperatorAbilityManager.cs port: 4 abilities, cooldowns, loadout. Sync Combo (2 players) = P6.
// Unity gates all of this behind IsCoop. The browser port mirrors that: state.config.abilitiesEnabled defaults to false (single player) and will be set true for CO-OP (P6).
import { ABILITY_COOLDOWN_SECONDS, ABILITY_EFFECTS, ABILITY_NAMES } from "./data";
import { applyEnemySlow, applyTaunt } from "./enemies";
import { applyOvercharge, healTowerUncapped, type CommandResult } from "./towers";
import { dist, emit, type GameState, type Vec } from "./state";
import { GamePhase, OperatorAbilityType, TowerType } from "./types";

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

/** OperatorAbilityManager.TryActivateAbility (single-caster path: no combo). */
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

  // TODO(P6): CO-OP Sync Combo (2nd player within ComboWindow/Radius -> ResolveComboKind/ExecuteCombo, CD -20%)
  executeAbilityEffect(state, type, castPosition, 1);
  state.abilities.cooldowns[p][s] = ABILITY_COOLDOWN_SECONDS[type];
  emit(state, { type: "abilityUsed", ownerId: p, slot: s, ability: type, position: { x: castPosition.x, y: castPosition.y } });
  return { ok: true };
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
