// Sprite lookup tables (art paths are relative to public/art/).
import { BARRICADE_BUSTER, BOSS, ENEMY_STATS, SIEGE_MARKER, EnemyKind } from "../core";

export const ENEMY_SPRITES: Readonly<Record<EnemyKind, string>> = {
  [EnemyKind.Normal]: ENEMY_STATS.Normal.sprite,
  [EnemyKind.Fast]: ENEMY_STATS.Fast.sprite,
  [EnemyKind.Heavy]: ENEMY_STATS.Heavy.sprite,
  [EnemyKind.Bomber]: ENEMY_STATS.Bomber.sprite,
  [EnemyKind.Disruptor]: ENEMY_STATS.Disruptor.sprite,
  [EnemyKind.Boss]: BOSS.sprite,
  [EnemyKind.BarricadeBuster]: BARRICADE_BUSTER.sprite,
  [EnemyKind.SiegeMarker]: SIEGE_MARKER.sprite,
};

/** Enemy.SetupBoss: transform.localScale *= 1.8 */
export const BOSS_VISUAL_SCALE = 1.8;
