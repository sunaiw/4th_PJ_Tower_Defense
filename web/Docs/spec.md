# ブラウザ版 仕様（spec.md）

> 最終更新：2026-12-07（P0 完了時点）
> 対象：`web/`（TypeScript + Vite + Canvas 2D）。Unity 版（リポジトリルートの `Assets/`）の移植。

## 1. 目的

Unity 版タワーディフェンスをブラウザ（PC のみ・マウス操作）で遊べるようにする。ゲーム内の文字は英語。
ロジック（`src/core`）と描画・入力（`src/render` `src/ui` `src/input`）を分離し、将来の CO-OP（P6）でホストだけが core を動かせる形にする。

- 実装計画・決定表（方式、CO-OP 案A、公開方法、対象環境など）：[implementation-plan.md](./implementation-plan.md) の「0. 決定事項」を正とする。
- 現在の到達点：P0（雛形・アート・数値テーブル）まで完了。ゲームロジックと描画は未実装。

## 2. P0 で用意したもの

| 区分 | 場所 | 内容 |
|---|---|---|
| 雛形 | `package.json` `tsconfig.json` `vite.config.ts` `index.html` `src/main.ts` | `npm run dev / build / preview / typecheck / test`。`src/main.ts` は "Tower Defense - WIP" を描くだけ |
| アート | `public/art/{Towers,Enemies,Bullets,Structures,Terrain,UI}/` | `Assets/Art/**` と `Assets/Resources/Art/**` の PNG（計 35 枚）。敵スプライト（Boss / BarricadeBuster / SiegeMarker）は `Enemies/`、`Resources/Art/UI/*` は `UI/` |
| 型 | `src/core/types.ts` | `TowerType` `RewardType` `OperatorAbilityType` `ComboKind` `GamePhase` `EnemyKind` と各テーブルの型。数値は C# の enum 値と一致 |
| 数値テーブル | `src/core/data/*.ts` | `game.ts` `towers.ts` `enemies.ts` `waves.ts` `rewards.ts` `abilities.ts` `map.ts`（`index.ts` で再公開） |
| テスト | `tests/data.test.ts` `tests/fixtures/tilemap.json` | テーブルの整合確認と、シーンのタイルマップとの一致確認 |

CO-OP 専用の数値は、同じファイル内で `CO-OP ONLY` とコメントした定数（`COOP*` `COOP_*`、`abilities.ts` 全体、`SIEGE_MARKER` など）に分けてある。シングルプレイでは使わない。

### アートのうち未コピーのもの（Assets 直下）

`Assets/` 直下の `Circle.png` `Core.png` `EnemySpawner.png` はどのシーン・Prefab・アセットからも GUID 参照されていない（未使用）。
`GridTile.png` `GroundSprite.png` `WallSprite.png` `Gemini_Generated_Image_*.png` は `New Tile Palette.prefab`（エディタ用パレット）とそのタイルアセットからだけ参照され、実行時のシーンは `Assets/Art/Terrain/*RegionTile.asset` を使っている。以上はすべてコピーしていない。
`Core.prefab` / `EnemySpawner.prefab` が実際に使う絵は `Art/Structures/Core_Round.png` / `EnemySpawner_Round.png`（コピー済み）と推定される（Prefab の Sprite 参照は P2 で確認する）。

## 3. 数値の出典

数値の正は次の順で採用した（implementation-plan の方針 5 に従う）。

1. Prefab YAML（`Assets/*.prefab`）とシーン YAML（`Assets/Scenes/MainGame.unity`）にシリアライズされた値
2. `Assets/Scripts/*.cs` の定数・フィールド初期値・コード内のリテラル（YAML にないもの、または実行時に YAML を上書きするもの）
3. `ゲームバランス調整用仕様書.md`（YAML とコードで確認できなかった説明のみ。数値の採用元にはしていない）

各定数には、出典（例：`Tower.prefab`、`GameManager.cs const`、`MainGame.unity TowerManager.supplyRadius`）をコメントで付けた。

### 抽出の手順と対応表

| テーブル | 主な出典 |
|---|---|
| `towers.ts` `TOWER_STATS` | `Tower.prefab` `Healer.prefab` `Barricade.prefab` `TankTower.prefab` `SplashTower.prefab` `FrostTower.prefab` の `Tower` コンポーネント。`towerType` の数値と GUID（`.prefab.meta`）の対応を照合した |
| `towers.ts` `TOWER_DEFINITIONS` | `MainGame.unity` の `TowerManager.towerDefinitions`（リストは空でないため、これが使われる。`CreateDefaultDefinitions()` の値は同一） |
| `towers.ts` 供給・Offline | `TowerManager.supplyRadius=2.5` `maxSupplyHops=2` `unionApprovalTimeout=10`（シーン）、Tower の `offlineGraceDuration=3` `coopOfflineGraceDuration=5` `maxHealPercentPerSecond=0.15`（Prefab）、Interlink ×1.2・Relay +1 ホップ（C# リテラル） |
| `enemies.ts` | `Enemy.prefab`〜`Enemy5.prefab`（シーンの `EnemySpawner` の GUID と照合）。ボス・BarricadeBuster・Siege Marker は `Enemy.cs` の `SetupBoss` `SetupBarricadeBuster` `SetupSiegeMarker` のリテラル |
| `waves.ts` | `MainGame.unity` の `EnemySpawner`（`spawnInterval` `barricadeBuster*` `coop*` `siegeMarker*`）、`EnemySpawner.cs`（`5 * wave`、ボス周期、`SelectRegularEnemyPrefab` のバンド表） |
| `rewards.ts` | `RewardManager.cs`（重み・カード文言・HealCore の閾値）、`Tower.cs ApplyRewardStats`（効果量）、`GameManager.cs`（Core Shield） |
| `abilities.ts` | `OperatorAbilityManager.cs` の const 群（Prefab・シーンには存在しない。実行時に AddComponent される） |
| `game.ts` | `GameManager.cs`（`initialLife`、`BASE_COST` `MAX_COST_CAP`、撃破ボーナス、CO-OP コスト）、`GameSpeedController.cs`、`CombatUtils.cs`、`Bullet.prefab` `EnemyBullet.prefab`、`AStarPathfinding` |
| `map.ts` | 下記「マップデータ」 |

### 例外：MapManager は YAML よりコードを採用

`MainGame.unity` の `MapManager` には古い値（`coreGridPos = (-1,-1)`、スポナー 4 つで中央 `(-18,-1)` が無い、`neighborWallPositions` も 4 つで中央 `(-16,0)` が無い）が残っているが、`MapManager.OnSingletonAwake()` が毎回スポナー 5 つ・隣接壁 5 つ・コア `(16,-1)`・フィールド境界を上書きする。
そのため **`map.ts` のスポナー・コア・隣接壁・フィールド境界はコードの値**を採用した（方針 5 の例外）。タイルの位置だけはシーンの Tilemap から取った。

### マップデータ

- `GroundTilemap`（836 タイル）：`x -19..18` × `y -11..10` の長方形すべてに床がある。
- `WallTilemap`（760 タイル）：床のあるセルのうち `y = -1, 0` の 2 行以外すべてに壁（森）がある。2 行が左スポナーからコアへの初期通路。
- 論理フィールドは `x -18..17` × `y -9..8`（36×18）。外側は床があっても通行・設置不可。
- 上記 2 点は `tests/fixtures/tilemap.json`（シーンの `m_Tiles` をパースしたもの）との一致を `tests/data.test.ts` で検証している。
- スポナー 5 つ（`x=-18`、`y=7,3,-1,-5,-9`）とコア `(16,-1)` は 2×2 の占有を持つ。占有は壁の登録後に上書きされるため、壁行内のスポナー・コアのセルは「壁ではなくなる」（A* では通行可、設置は不可）。P1 で注意する。
- スポナー有効化：隣接壁セルに壁がなくなったスポナーが有効。中央の `(-16,0)` は初期から壁がないため、中央が最初から有効。全部閉じている場合は中央を使う。
- 壁の削除：シングルは `minY = -(N/2+1)`、`maxY = (N+1)/2`（整数除算、N=クリアしたWave、N>16 は何もしない）。CO-OP は明示テーブル（12 行、13 以降は最終行）。

## 4. Unity版仕様書との差分

`ゲームバランス調整用仕様書.md`（以下「仕様書」）と、YAML・コードから確認した値が異なる箇所。「採用値」をデータに入れた。Unity 版仕様書自体は変更していない。

| # | 項目 | 仕様書の記載 | 採用値（出典） |
|---|---|---|---|
| 1 | Enemy4（Bomber）・Enemy5（Disruptor）の脅威回避（avoidThreats） | 3 章の表で「なし」。「通常 Enemy のみが迂回する」 | **あり（true）**。`Enemy.cs` の既定値は true で、`Awake()`（ignoreTowers 時）と `ScaleStats()`（lockTargetAndStopMoving 時）でしか false にならない。Enemy4/5 はどちらのフラグも持たないため迂回する（`enemies.ts` の `avoidThreats`） |
| 2 | 敵の成長率フィールド | 「`hpGrowthRatePerWave` などは Prefab に保存されていない」 | 5 つの敵 Prefab すべてに保存済み（値は同じ：HP 0.13、攻撃 0.10）。値の差はなし。出典の記述だけが古い |
| 3 | Outpost のコスト | 「Inspector 上は `barricadeCost = 1` で、`OnSingletonAwake()` が 0 に強制上書き」 | コード・シーンに `barricadeCost` は存在しない。シーンの `towerDefinitions` で `cost: 0`。採用値は 0（差なし） |
| 4 | Wave 1 クリアで解放される中央壁 `(-16,0)` | 6 章の表で「中央壁 `(-16,0)` が解放」 | 初期タイルマップに `(-16,0)` の壁は存在しない（`y=-1,0` の行は最初から通路）。中央スポナーは最初から有効。Wave 1 の削除範囲 `-1..1` で実際に消えるのは `y=1` の行だけ |
| 5 | シーン上の MapManager の値 | コア `(16,-1)`、スポナー 5 つ（仕様書はコード値） | シーン YAML は古い値（コア `(-1,-1)`、スポナー 4 つ）。コードが上書きするため仕様書・コードと同じ値を採用（上の「例外」参照） |

数値そのもの（タワー・敵のステータス、コスト、解禁 Wave、出現率、報酬の重み、アビリティの数値、マップ拡張テーブル）は、確認した範囲で仕様書と一致した。

その他の注記（差分ではない）：

- シーンの `GameManager.forceCoopMode = 1` は、タイトルを経由せず MainGame を直接再生したときだけ使われるエディタ用のフォールバック。ブラウザ版の既定は `isCoop = false`（`game.ts` の `SCENE_FORCE_COOP_MODE_FALLBACK` に記録のみ）。
- 弾の速度は `Bullet.cs` の既定値が 5.0 だが、`Bullet.prefab` / `EnemyBullet.prefab` が 10 を持つ。10 を採用（仕様書も 10）。
- BarricadeBuster は攻撃力 9999 にウェーブの攻撃力成長を掛けない（HP のみ成長）。ボスは HP・攻撃力とも成長を掛ける（`SetupBoss`）。
- Unity の `OnTriggerEnter2D` による「接触したタワーをロック」（ボス）は、プレハブにコライダーがなく実行時に 1×1 のトリガーが付く。ブラウザ版では円同士の距離判定に置き換える（P1 で扱いを決める）。

## 5. 確認できなかった・まだ抽出していないもの

- 実際にブラウザで動かした確認は P0 では行っていない（`npm run build` と `vitest` のみ）。
- 描画用の数値（スプライトの PPU・ピボット、UITheme の色、HUD の配置座標、トーストの表示時間 1.6 秒、Offline 通知の集計窓 0.5 秒、Outpost 破壊警告の 5 秒カウントなど）は P2〜P4 で `HUDManager.cs` `UITheme.cs` から抽出する。`game.ts` には画面フィットに必要な `CAMERA_MARGIN` `HUD_BAR_HEIGHT` だけ入れた。
- 敵・タワーの移動・攻撃の細かいしきい値（経路追従の到達判定 0.05、軸揃え判定 0.005 など）は、ロジック実装（P1）の際に `Enemy.cs` から直接移す。データ表には入れていない。
- `Core.prefab` / `EnemySpawner.prefab` が参照するスプライトの確認（上記の推定を P2 で確定する）。
- タワーの Offline スプライト・所有者シルエット（`TowerOwnerSilhouette.png`）の使い方は CO-OP（P6）で確認する。

## 6. core API（P1：`src/core/`）

ロジックのみ（DOM・Canvas・`window`・`performance`・`Math.random` 不使用）。Unity の各関数に対応するコメントを関数ごとに付けてある。

### 6.1 使い方

```ts
const state = createGame({ seed: 1234 });          // Setup フェーズ・Wave 1 から開始
applyCommand(state, { type: "placeTower", towerType: TowerType.Normal, cell: { x: 0, y: 0 } }, 0);
applyCommand(state, { type: "startWave" }, 0);
step(state, FIXED_DT);                              // 固定 1/60 秒。倍速 = 1 フレームに複数回呼ぶ
const events = drainEvents(state);                  // 表示側が毎フレーム取り出す
```

- 時間は `step(state, dt)` の引数だけ。`state.time` が `Time.time` の代わり。`GameOver` 後の `step` は何もしない。
- 乱数は `state.rng`（mulberry32 の uint32 1 個）。同じシード＋同じ Command 列なら結果は完全に同じ（テストで確認）。
- `state` は JSON にできる素のデータ（`Map`/`Set`/クラスなし）。供給キャッシュ `state.supply` は `Record<towerId, hops>`。

### 6.2 state の形（`GameState`）

| フィールド | 内容 |
|---|---|
| `phase`, `wave`, `life`, `initialLife`, `cost`, `coreShieldActive`, `killCounts[owner]`, `mapExpandedWave` | `GameManager` の状態 |
| `isCoop`（常に false）, `players[]`（`[{id:0}]`）, `config.abilitiesEnabled`（既定 false。CO-OP で true にする） | CO-OP 用の枠は残してある |
| `map.walls[]`（森タイルの有無）, `map.occ[]`（`CellType`。コア・スポナーの 2×2 は壁タイルの上に上書き） | フィールド 36×18、`cellIndex(x,y)` |
| `towers[]`（`ownerId`・`placedWave`・`requiresSupply`・`isOffline`・`offlineGraceTimer`・各バフのタイマーなど）, `enemies[]`, `bullets[]` | エンティティ（死んだものは即リストから除く） |
| `placedCounts[TowerType]`, `nextOutpostNumber[owner]`, `supply`, `spawner`, `rewardCounts[RewardType]`, `rewardOffer`, `abilities`（loadouts／cooldowns） | 各マネージャの状態 |
| `events[]` | `drainEvents` で取り出す（上限 4000 件、超えたら古いものから捨てる） |

座標：セル `(cx, cy)` の中心がワールド `(cx+0.5, cy+0.5)`（Unity の `GetCellCenterWorld`、cellSize 1）。

### 6.3 Command（`applyCommand(state, cmd, playerId) → {ok:true} | {ok:false, reason}`）

| type | 内容 | Unity 対応 |
|---|---|---|
| `placeTower {towerType, cell}` | 配置。理由文は `GetPlacementRejectionReason` と同じ英語（下記） | `TowerManager.TryPlaceTower`（解禁 Wave の判定は Unity では `StartDragPlacement` にあるが、権威を core に置くためここで行う） |
| `sellTower {towerId}` | 売却（Setup のみ。今 Wave に置いたタワーと全 Outpost だけ全額返金） | `Tower.TrySell` |
| `startWave` | Setup → Defense、スポーン開始 | `GameManager.StartDefensePhase` |
| `pickReward {index}` | 報酬を選び、Wave+1 で次の Setup へ | `RewardManager.SelectReward` |
| `useAbility {slot, position}` | Operator Ability 発動（Defense のみ） | `OperatorAbilityManager.TryActivateAbility` |
| `setLoadout {slot1, slot2}` | アビリティ装備（Setup のみ） | `SetLoadout` |

拒否理由（`reason`）：`Cannot place here` / `An enemy is standing here` / `Out of outpost supply range` / `This would block the path to the core`（この 4 つは `toast` イベントも出す）、`Not enough cost to place this item!`、`Placement limit (N) reached for <Type> in this setup phase!`、`Cannot place <Type> before Wave N!`、`Cannot place <Type> during <Phase> phase.`（Unity ではログのみの文言）、`Cannot refund tower placed in previous waves.` など。

### 6.4 イベント（`GameEvent`）

`toast` / `phaseChanged` / `waveStarted` / `waveCleared` / `mapExpanded` / `enemySpawned` / `enemyKilled` / `enemyReachedCore` / `bulletFired` / `towerPlaced` / `towerSold` / `towerDestroyed` / `towerOffline` / `towerOnline` / `coreDamaged`（`shielded` 付き）/ `coreHealed` / `rewardOffered` / `rewardPicked` / `abilityUsed` / `gameOver`。
オートセーブは `phaseChanged`（phase = Setup）、セーブ削除は `gameOver` を契機に表示側が行う（core は保存先に触れない）。

### 6.5 1 ステップの順序（`step`）

アビリティのクールダウン → スポナー → タワー（供給状態・デバフ・攻撃/回復）→ 敵（移動・ターゲット・射撃）→ 弾（移動・着弾）→ Wave 終了判定。Unity は `Update` の実行順が不定なので、この順序を採用した。
Wave 終了＝スポーン完了（最後の 1 体の後も `spawnInterval` 1 秒待つ）かつ敵 0 体。終了時に `ExpandMap(wave)` → Reward フェーズ → 3 枚提示。

### 6.6 判断したこと・Unity との差

1. **円距離判定**：`Enemy.OnTriggerEnter2D/Stay2D`（ボスが触れたタワーをロック）は、ボスの 1×1 コライダー ×1.8 とタワーの 1×1 トリガーの重なりを「中心間距離 ≤ 0.9 + 0.5 = 1.4」で置き換えた（`BOSS_CONTACT_RADIUS`）。Unity は箱同士なので斜め方向はやや広く判定される。それ以外の物理判定は元から距離計算。
2. **Operator Ability はシングルでは無効**（Unity と同じ。Unity は `IsCoop` が false だと即 return）。`config.abilitiesEnabled` の既定は false で、P6 の CO-OP で true にする。テストでは明示的に true にしている。Sync Combo は 2 人必要なので未実装（`// TODO(P6)`）。クールダウンはフェーズ問わず進む。
3. **Unity の癖をそのまま移したもの**：
   - 敵（Enemy1/2/4/5）は一度ターゲットを掴むと、倒れるまで射程外でも撃ち続ける（`targetSearchCooldown` をリセットした直後に `<= 0` を判定するため、キャッシュが空のときしか再検索しない）。タワー側は 0.2 秒ごとに射程外を検知して捨てる。
   - `AddCost`（売却返金）は撃破ボーナスで増えたコストも「その Wave の上限」まで切り詰める。
   - `Tower.fireCooldown` は Setup 中も減り続け、Defense 開始直後に即射撃する。
   - 脅威コストの A* 加算は `Mathf.RoundToInt`（偶数丸め）。
   - Core Shield は「次 Wave だけ」と説明されるが実際は被弾するまで持続する。
4. **Unity と変えたもの**：
   - `HasValidPath`（配置可否の経路チェック）は脅威コストを付けずに探索する。Unity は付けるが、探索ノード数は最大 648 で上限 2000 に届かないため到達可否は同じ。
   - 同一フレームに複数の弾が同じ敵を倒しても二重に撃破を数えない（死亡フラグ）。
   - セーブからのロードでは、Setup 開始時の「全タワー 50% 回復」を再実行しない（Unity はロード後の最初の Setup イベントでもう一度回復してしまう。往復で状態が変わらないほうを優先。タワーの並び順（Outpost が先頭になる）と内部 ID は変わる）。
   - ゲームオーバーになった `step` 以降はその時点で全処理を止める（Unity は GameOver 後も敵が移動し続ける）。
   - セーブ JSON は Unity の項目に加え、`rng`（乱数状態）と `loadouts`（アビリティ装備）を任意項目として持つ。`savedAtUtc` は呼び出し側が渡す（core は時計を読まない）。敵・タワーの内部 ID は保存しない（ロード後に振り直す）。
5. **Siege Marker・CO-OP 専用ルール**は `TODO(P6)` コメントで残した：個人コスト／Union Power／Transfer、Union 承認、Relay Extension／Interlink（供給 BFS の `usedAllyRelay` 状態は移植済みだが `isCoop=false` では発火しない）、報酬の交互選択、Siege Marker、Sync Combo、Offline 猶予 5 秒、Rescue 集計。
6. **敵 ID／タワー ID**はそれぞれ 1 から連番（`ushort` の再利用ロジックは不要なので入れていない）。P6 でネットワーク ID が必要になったらそのまま使える。

### 6.7 テスト

`tests/data.test.ts`（P0、12 件）に加え、`placement.test.ts`（18：RNG・配置可否・供給 BFS・Offline カスケード・A*・脅威回避）、`combat.test.ts`（15：アーマー・回復上限・スプラッシュ・フロスト・貫通・敵弾・コア被弾・スポナー）、`flow.test.ts`（26：出現テーブルの分布・壁解放とスポナー・Wave 進行・報酬・アビリティ・セーブ往復・固定シード最大 8 Wave のスモーク（seed 2026 は Wave 5 のボスを越え、Wave 6 でゲームオーバー））。合計 71 件。
