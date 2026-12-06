// Core game-flow numbers. Data only.
// Sources: GameManager.cs, GameSpeedController.cs, CombatUtils.cs, MainGame.unity (GameManager component).

/** GameManager.cs: [SerializeField] initialLife = 10; MainGame.unity GameManager.initialLife: 10 */
export const INITIAL_LIFE = 10;

// ---- Cost (single player) ----
/** GameManager.cs const BASE_COST */
export const BASE_COST = 6;
/** GameManager.cs const MAX_COST_CAP */
export const MAX_COST_CAP = 10;
/** GameManager.cs GetMaxCostForWave: bonus = min(wave / WAVE_DIVISOR (integer div), MAX_WAVE_BONUS) */
export const COST_WAVE_DIVISOR = 3;
/** GameManager.cs GetMaxCostForWave: literal 4 in Mathf.Min(wave / 3, 4) */
export const COST_MAX_WAVE_BONUS = 4;
/** GameManager.cs GameLoopCoroutine: killBonus = min(KillCount / 10, 3); applied on top of the cap */
export const KILL_BONUS_DIVISOR = 10;
/** GameManager.cs GameLoopCoroutine: literal 3 in Mathf.Min(KillCount / 10, 3) */
export const KILL_BONUS_MAX = 3;

// ---- Setup / combat shared ----
/** Tower.cs HandlePhaseChanged: HealPartial(0.5f) at Setup start (applies to every tower incl. Barricade) */
export const SETUP_HEAL_RATIO = 0.5;
/** CombatUtils.cs const MaxArmor */
export const MAX_ARMOR = 90;
/** CombatUtils.cs const DistanceTieEpsilon (equal-distance targets are tied; one is picked at random) */
export const DISTANCE_TIE_EPSILON = 0.01;
/** Tower.cs / Enemy.cs: target re-search interval (targetSearchCooldown = 0.2f) */
export const TARGET_SEARCH_INTERVAL = 0.2;
/** Bullet.prefab / EnemyBullet.prefab: Bullet.speed (Bullet.cs default 5.0 is overridden by the prefab) */
export const BULLET_SPEED = 10;
/** Bullet.prefab / EnemyBullet.prefab: m_LocalScale (visual only) */
export const BULLET_VISUAL_SCALE = 0.4;
/** Bullet.cs ApplyPiercingDamage: local piercingRange = 1.5f (cells) */
export const PIERCING_RANGE = 1.5;
/** AStarPathfinding.cs: maxIterations = 2000 (search cap; failure falls back to MapManager.GetInitialPath) */
export const ASTAR_MAX_ITERATIONS = 2000;
/** AStarPathfinding.cs: base step cost per cell (currentNode.GCost + 10 + threatCost) */
export const ASTAR_STEP_COST = 10;
/** MainGame.unity AStarPathfinding.dpsThreatCostMultiplier: 6 (also C# default 6f) */
export const ASTAR_DPS_THREAT_MULTIPLIER = 6;
/** Enemy.cs: Boss lock-on requires at least this many non-Barricade towers within attackRange */
export const BOSS_LOCK_MIN_TOWERS = 3;

/** GameSpeedController.cs SpeedSteps */
export const SPEED_STEPS: readonly number[] = [1, 1.2, 1.5, 2, 3];

/**
 * MainGame.unity GameManager.forceCoopMode: 1.
 * This is only the editor-direct-play fallback (used when LaunchCoopMode is null). NOT a game default:
 * the browser port defaults isCoop to false.
 */
export const SCENE_FORCE_COOP_MODE_FALLBACK = true;

// ---- Presentation constants that affect layout (not balance) ----
/** CameraFitter.cs: [SerializeField] margin = 1.02f */
export const CAMERA_MARGIN = 1.02;
/** HUDManager.cs: public const float BarHeight = 54f (HUD bar height in 1920x1080 reference px) */
export const HUD_BAR_HEIGHT = 54;
/** Prefab m_LocalScale of Core.prefab / EnemySpawner.prefab (2x2 cells) */
export const CORE_AND_SPAWNER_VISUAL_SCALE = 2;

// =====================================================================
// CO-OP ONLY (applied when isCoop == true; same classes branch on GameManager.IsCoop)
// =====================================================================
export const COOP = {
  /** GameManager.cs: personal cap = ceil(GetMaxCostForWave / 2); + min(ownKills/10, 3) */
  personalCostDivisor: 2,
  /** GameManager.cs GetMaxUnionPowerForWave: wave <= 2 -> 0 */
  unionPowerZeroUntilWave: 2,
  /** GameManager.cs GetMaxUnionPowerForWave: 3 + min(wave / 3, 4) */
  unionPowerBase: 3,
  unionPowerWaveDivisor: 3,
  unionPowerMaxWaveBonus: 4,
  /** GameManager.cs const TransferMaxPerWave */
  transferMaxPerWave: 3,
  /** GameManager.cs TryTransferCost: transfers 1 Personal Cost per use */
  transferAmount: 1,
  /** RewardManager.cs ComputeChooser: odd wave -> player 0, even wave -> player 1 */
  rewardChooserOddWaveOwner: 0,
  rewardChooserEvenWaveOwner: 1,
} as const;
