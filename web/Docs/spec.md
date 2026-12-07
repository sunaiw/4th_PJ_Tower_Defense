# ブラウザ版 仕様（spec.md）

> 最終更新：2026-12-08（P8 スマホ対応の実装時点。P3・P4・P5〜P7 は完了済み）
> 対象：`web/`（TypeScript + Vite + Canvas 2D）。Unity 版（リポジトリルートの `Assets/`）の移植。

## 1. 目的

Unity 版タワーディフェンスをブラウザ（PC：マウス＋キーボード／スマホ：タッチ・横画面）で遊べるようにする。ゲーム内の文字は英語と日本語（タイトル画面で切り替え。8.10）。スマホ対応は 2026-12-08 に対象へ追加し、P8 で実装した（第 10 章。実機の iOS Safari・Android Chrome では未確認）。
ロジック（`src/core`）と描画・入力（`src/render` `src/ui` `src/input`）を分離し、将来の CO-OP（P6）でホストだけが core を動かせる形にする。

- 実装計画・決定表（方式、CO-OP 案A、公開方法、対象環境など）：[implementation-plan.md](./implementation-plan.md) の「0. 決定事項」を正とする。
- 現在の到達点：P4 まで完了（タイトル・セーブ/ロード・ポーズ・ゲームオーバー・報酬カード UI・チュートリアル・森の縁・UI スプライト）。次は P5（公開）。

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

## 7. 描画・入力・HUD（P2：`src/render` `src/input` `src/ui` `src/session.ts` `src/main.ts`）

core には触れず、すべて「入力 → Command → `applyCommand`」「描画は state を読むだけ」で動く。

### 7.1 構成

| ファイル | 役割 |
|---|---|
| `session.ts` | state・倍速・一時停止・固定ステップ蓄積器。`dispatch(cmd)` が `applyCommand` を呼び、拒否理由をトーストにする（core が同じ文言の toast イベントを出していれば二重表示しない）。`advanceAccumulator` は純関数（実フレーム差を 0.1 秒で頭打ち、1 フレーム最大 30 ステップ） |
| `render/camera.ts` | `CameraFitter` の移植（純関数）。`fitCamera` / `worldToScreen` / `screenToWorld` / `screenToCell` / `hudBarPx` |
| `render/renderer.ts` | Canvas 2D 描画。画像補間オフ、devicePixelRatio 対応 |
| `render/sprites.ts` | 敵種別 → スプライト表、ボス表示倍率 1.8 |
| `input/mapping.ts` | マウス・キー → 意図の純関数（`resolveLeftClick` / `resolveRightClick` / `resolveKey` / `isCardAvailable`） |
| `input/preview.ts` | 配置プレビュー（`getPlacementPreview`：core の `getPlacementRejectionReason` + コスト判定 + 射程リング） |
| `input/controller.ts` | DOM イベントの受け口。選択中カード・ホバーセル・射程トグルを持つ |
| `ui/hud.ts` `ui/hud.css` | DOM の HUD。色は UITheme.cs の値を CSS 変数にした |
| `debug.ts` | `?autotest` フック（下記） |

core への追加は `index.ts` の再公開のみ（`getDefinition` `canPlaceMoreInCurrentSetup` `isPlacementAllowedInCurrentPhase`）。ロジックは変えていない。

### 7.2 カメラ（CameraFitter）

- 画面中心 = フィールド中心（ワールド (0,0)）。`orthoSize = max(幅条件, 高さ条件) × 1.02`。幅条件 = `フィールド幅/2/アスペクト`、高さ条件 = `フィールド高/2 / (1 − 2×バー比)`。
- HUD バー高さは `54 × sqrt((W/1920)×(H/1080))` px（Unity の CanvasScaler 基準 1920×1080・match 0.5 と同じ）。DOM の HUD は同じ値を CSS 変数 `--bar-h` / `--u`（スケール係数）で使うので、カメラと HUD のずれがない。
- リサイズで再フィット。キャンバスの内部解像度は CSS サイズ × devicePixelRatio。

### 7.3 描画内容

地形（床 / 森。`RegionTile` と同じく 1024px テクスチャを 16×16 に分割しセル座標 mod 16 で選ぶ。簡易の森の縁＝森に接する床セルを暗くするだけ。本来の ForestEdge は P4）、スポナー（有効なものだけ。Unity の `SetActive(isUnlocked)`）、コア（2×2、Core Shield 中は水色の輪）、タワー（供給切れ Offline は専用スプライト。Setup 中に過去 Wave 配置のものは暗く 75% 透明＝`ComputePhaseBaseColor`）、Outpost の `#n`（青）、敵（スロー中は水色に着色、ボスは 1.8 倍）、弾（`Bullet.png` / `EnemyBullet.png`、0.4 倍）、HP バー（減っているタワー・敵だけ）、射程リング、供給ゾーン、配置プレビュー、コア HP テキスト（コアにホバー）、タワー HP（ホバー）。

- 射程リング：ホバー中のタワー（カード未選択時）とクリックでトグルしたタワーに青（0.2,0.5,1.0,0.35）。
- 供給ゾーン：Outpost 以外のカードを選択中、`canRelaySupply` なタワーを中心に半径 2.5 の緑リング（Unity の `UpdateSupplyZoneOverlay`。自分の Outpost がまだ無いときは出さない）。
- 配置プレビュー：射程リング（有効＝緑、無効またはコスト不足＝赤）と半透明ゴースト（無効は赤み）。Outpost のリング半径は 0.5、他は基本射程 × (1 + Range UP 回数 × 0.1)。
- 操作は空間的に「プレイヤー 0」固定（CO-OP の所有者色・シルエット・Union は P6）。

### 7.4 操作

| 操作 | 動作 | Unity との差 |
|---|---|---|
| HUD カードをクリック | そのタワーを選択（もう一度クリックで解除）。選択中は Setup なら全種、Defense なら Outpost だけ | Unity はカードをフィールドへドラッグ＆ドロップ。ブラウザ版は「選択 → 左クリックで配置」に変更。選択は配置後も維持（連続配置のため） |
| 左クリック（カード選択中） | `placeTower` Command | 同じ |
| 左クリック（未選択でタワー上・Setup） | 射程リングのトグル | 同じ（`Tower.OnMouseOver`） |
| 右クリック（タワー上） | `sellTower`。Setup のみ、今 Wave に置いたタワーと Outpost は全額返金 | 同じ。Defense 中に押すと core が拒否し、その理由をトースト表示 |
| 右クリック（空き地・カード選択中） | 選択解除 | 追加 |
| `1`〜`6` | カードを選択（カードの並び順：Tower, Tank, Healer, Splash, Frost, Outpost） | Unity にない追加 |
| `Esc` | 8.2 を参照（ポーズメニューの開閉。選択中は先に選択解除） | Unity は ESC でポーズメニュー |
| `Space` / `Enter` | Setup で Wave Start | 追加 |
| `P` | 一時停止 / 再開 | 追加（Unity はボタンのみ） |
| `F` | 倍速を切り替え（×1 → ×1.2 → ×1.5 → ×2 → ×3 → ×1） | 追加（Unity はボタンのみ） |
| Reward フェーズ中の `1`〜`3` | 報酬を選ぶ | 追加 |

拒否理由は `applyCommand` の返り値（または core の toast イベント）をそのままトースト（右上、1.6 秒、`HUDManager.ToastDuration`）に出す。

### 7.5 HUD（HUDManager / GameSpeedController に対応）

- 上バー：`WAVE: n`（水色）、`PHASE: SETUP|DEFENSE|REWARD`（Setup 水色 / Defense 赤 / Reward 金。GameOver 中は空）、右に `LIFE: x/y`、`COST: a/b`（b＝`getMaxCostForWave`）。`LIFE` は Unity では HUD になくコアのホバー表示だけだが、見やすさのため上バーにも出した（追加）。
- Wave Start ボタン：Setup 中のみ、画面上部中央。
- 下バー：タワーカード 6 枚（アイコン + `Tower (Cost: 2)` / 未解禁 `Healer (W3)` / Outpost は `Outpost (3 Left)` → `Outpost (Max)`。使えないカードは 40% 透明で操作不可）、右端に倍速 `x1` ボタンと `PAUSE`/`PLAY` ボタン。
- 下バーのすぐ上の右側に、獲得した報酬のチップ（`Damage UP: 2` など、1 以上のものだけ）。
- UI スプライトは P4 で 9-slice 化した（8.6）。

### 7.6 Reward / GameOver UI

P2 の暫定 UI は P3 で本実装に置き換えた（8 章）。

### 7.7 ゲームループ

`requestAnimationFrame` ごとに `session.update(実経過秒)`：`min(実経過, 0.1) × 倍速` を蓄積し、1/60 秒ずつ `step`。一時停止中は蓄積しない。GameOver 後は core 側が `step` を無視する。

### 7.8 検証用フック（`?autotest`）

URL パラメータ付きのときだけ有効（通常起動では何もしない）。`debug.ts`。
`?autotest=place`：Outpost(10,0)・Tower(12,-1)・Tank(8,0)・Tower(6,-1) を Command で配置（コスト 6 のため最後の Tower は「Not enough cost」で拒否される）。`?autotest=wave&ff=秒`：加えて Wave Start し、描画前にその秒数だけ `step` を進める。`&hover=x,y&select=n`（n は 1 始まりのカード番号）でホバーセルとカード選択を偽装、`&speed=n` で倍速インデックス。`window.__td = {session, input}` を公開。ヘッドレス Edge のスクリーンショット確認に使った（ホバー・クリックの実操作はヘッドレスでは行っていない）。

### 7.9 判断・未対応

- ゴースト・リングは Unity と同じ値（緑 0,1,0,0.35 / 赤 1,0,0,0.35、ゴースト 0.5 透明）だが、リングの塗りは「内側 0.12、縁取りくっきり」を Canvas の fill + stroke で近似しただけ（Unity は 256px の円スプライト）。
- タワーの向き回転・被弾/撃破/弾のエフェクト・Offline 通知バナー・Outpost 破壊警告：P4 で Unity を調べた結果、シングルプレイにはどれも存在しない（8.7）。
- 敵の HP は Unity ではテキストでホバー表示だが、ブラウザ版は減ったときに常時バー表示（指示による）。タワー・コアの HP テキストはホバー時にも出す。
- P2 のテスト：`tests/render-camera.test.ts`（8）、`tests/input-mapping.test.ts`（13）、`tests/session.test.ts`（8）。

## 8. タイトル・セーブ・ポーズ・報酬・チュートリアル・テーマ（P3・P4）

### 8.1 構成

| ファイル | 役割 |
|---|---|
| `src/flow.ts` | 画面遷移の状態機械（DOM なし）。`screen: "title" \| "game"`、上書き確認、ポーズ、`skipTutorial`、オートセーブ／セーブ削除、`blocking`。Unity のシーン遷移（TitleScene ⇄ MainGame）の代わり。`tryRestore` / `validateSave` はセーブ復元の保護 |
| `src/tutorial.ts` | `TutorialUI` のロジック（DOM なし）とページ文言 |
| `src/ui/saveStorage.ts` | `SaveSystem` の保存先を localStorage にしたラッパー（`Storage` を注入できる）。キー `tower-defense.savegame` |
| `src/ui/screens.ts` `screens.css` | タイトル・報酬カード・チュートリアル・ポーズ・ゲームオーバーの DOM。座標は Unity の anchoredPosition / sizeDelta（基準 1920×1080、中心原点）に `--u` を掛けた値 |
| `src/ui/theme.ts` `theme.css` | UITheme の 9-slice スプライト（8.6） |
| `src/render/forest.ts` | ForestEdge シェーダーの CPU 移植（8.5） |
| `src/session.ts` | `blocked`（モーダル画面でシミュレーションを止める）、`setState`（ロード／新規）を追加 |

### 8.2 画面遷移と操作

- 起動時はタイトル。`?autotest` 付きの検証用 URL だけが直接ゲームに入る。
- **タイトル**：背景 `TitleBackground`、ロゴ `TOWER DEFENSE`（金の縁取り）、区切り線、`CONTINUE`（セーブが無い・読めないときは無効）、`START`。
  - `START`：セーブがあれば「Starting a new game will overwrite your saved game. Continue?」＋ `START NEW GAME` / `CANCEL`。セーブが無ければそのまま開始。新規開始時は先にセーブを削除する（`StartNewGame`）。
  - `CONTINUE`：セーブを復元（`SkipTutorial = true`）。壊れていて復元できなければタイトルに留まり赤系の注意文を出す（セーブデータは消さない）。
  - **QUIT は無い**（ブラウザではタブを閉じるだけで、`Application.Quit` に相当する操作がない）。モード選択・CO-OP ボタンも無い（シングル専用）。
- **ポーズメニュー**（`PauseMenuUI`）：`Esc` または HUD 右下の `MENU` ボタン。`PAUSED` / `RESUME` / `SAVE`（Setup 中のみ有効、無効時は「Save is available during the Setup phase.」）/ `SAVE & TITLE`（Setup 以外では `TITLE` 表記になり保存せずに戻る）。`SAVE` 成功で「SAVED」、失敗で「SAVE FAILED」を 1.5 秒表示。**QUIT GAME は無い**。タイトルに戻ると次の START ではチュートリアルが出る。
  - `Esc` の優先順位：ポーズ中なら閉じる → カード選択中／射程リング表示中ならそれを解除 → それ以外ならポーズを開く（P2 の「Esc＝選択解除」と Unity の「Esc＝ポーズ」を両立させるための折衷。Unity は常にポーズを開く）。タイトル・チュートリアル表示中・ゲームオーバー中は開かない。
  - ポーズ中・チュートリアル中・タイトル・ゲームオーバー中はシミュレーションを止め、ゲームへのマウス・キー入力（`1`〜`6` `Space` `P` `F` など。`Esc` だけはメニューの開閉に使う）を無視する。`session.blocked` で止めるので、`PAUSE` ボタン（`session.paused`）の状態はメニューを閉じても保たれる（Unity の `savedTimeScale` 相当）。Unity は `PAUSE` ボタンで止まっている間は `Esc` が開かないが、ブラウザ版は開く。
- **ゲームオーバー**（`GameOverUI`）：`GAME OVER`（赤・大）、`RETRY`（新規ゲーム・チュートリアルなし）、`TITLE`（次の START でチュートリアルあり）。`Reached Wave n` の 1 行は P2 から引き継いだ追加（Unity にはない）。ゲームオーバーになった時点でセーブを削除する。
- **報酬**（`RewardUI`）：全画面の暗転 0.8、カード 320×320 を x = -600 / 0 / 600 に 3 枚（`UI_Button` スプライト、ホバーで明るくなる）。タイトルは金色、説明は薄い灰青。見出し・貢献ストリップ・ホバー共有は CO-OP 専用なので無し。カードのクリックまたは `1`〜`3` で選ぶ。カード内のフォントサイズは Unity のシーンから取れなかったので近い値（36 / 26）にした。
- 重なり順（Unity の sortingOrder と同じ）：HUD < 報酬 < チュートリアル < ポーズ < ゲームオーバー（< タイトル）。

### 8.3 セーブ／ロード（localStorage）

- 保存先は 1 枠、キー `tower-defense.savegame`、中身は `serializeSave` の JSON（`savedAtUtc` は呼び出し側が `new Date().toISOString()` を渡す）。
- **オートセーブ**：`phaseChanged(Setup)` を受けるたびに保存（新規開始直後の Wave 1 も保存する。Unity と同じ）。**削除**：`gameOver` イベントと、タイトルの START（新規開始）。手動 `SAVE` は Setup 中のみ。Defense / Reward 中は保存しない（`captureSave` が null を返す）。
- **壊れたデータ**：`SaveStore.load` は JSON 不正・バージョン違い・必須項目欠落を「セーブなし」として扱い、例外を出さず、保存されている文字列も消さない。`parseSave` を通ってもタワーのセルが null／フィールド外・不明なタワー種別・Wave が 1 未満や小数・ライフ 0 以下などは `validateSave` で弾き、`restoreSave` の例外も `tryRestore` で捕まえる。localStorage が使えない（SecurityError・容量超過）場合も例外を外に出さず、`hasSave=false` / `save=false` を返す。
- ロード時はタワーを全回復し直さない（6.6 の 4 と同じ。Unity との差）。ロードの直後に Setup イベントでもう一度オートセーブする（Unity と同じ）。乱数状態もセーブに含める（`rng`）ので、同じ盤面から同じ展開になる。
- 画面を閉じる・リロードするとシミュレーションは Setup 開始時点（または手動セーブ時点）に戻る。Defense 中に閉じた場合は、直前の Wave 開始前のオートセーブから再開する。

### 8.4 チュートリアル

`TutorialUI` のページ文言をそのまま英語で移植（`src/tutorial.ts`）。Wave 1 の Setup（10 ページ）→ Defense（3）→ Reward（1）、Wave 2 の Setup 開始時に最終ページ（`Close`）。ページ表示中はゲームが止まり入力も無視される。`CONTINUE` と `RETRY` では出さない。Game Over で終了。コアは「Wave 番号変更」イベントを持たないので、Wave 2 の `phaseChanged(Setup)` で代用する。

文言の変更は 2 か所だけ（操作がドラッグ＆ドロップではなくなったため）：
- ページ 2：`Drag a card from the bottom bar and drop it on the map.` → `Click a card in the bottom bar (or press 1-6), then left-click the map to place it.`
- ページ 5：`While dragging a card, the valid area is highlighted in green.` → `While a card is selected, the valid area is highlighted in green.`

### 8.5 森の縁（ForestEdgeRenderer + ForestEdge.shader）

`src/render/forest.ts` に、マスク生成（壁または地面なしのセル＝1、1 セル 4 テクセル、外側マージン 6 セル、3×3 ボックスブラー 2 回）とシェーダーの `frag`（`ForestNoise.png` の 3 オクターブで縁を揺らす → 葉の領域 `smoothstep(0.47,0.53)`、縁の暗化、土／苔の帯、林冠の接触影、`ForestEdge.mat` の値）を CPU で移植した。壁が変わったとき（Wave 進行・ロード）にだけ、1 セル 32px の小さなレイヤー（葉の被覆・暗化・土/苔）として計算し、地面 → 土/苔の帯 → 暗化した森テクスチャ（被覆でマスク）の順に 1 枚の地形キャンバス（1 セル 48px）へ合成する。地形はフィールド外 3 セルまで森で覆う（Unity のクアッドが画面全体を覆うのと同じ）。シェーダーそのものではなく近似：レイヤーを低解像度で計算して拡大している、ブレンドは「地面 → 帯 → 森」の順の通常合成。`tests/forest.test.ts`（マスク形状・端のクランプ・葉の被覆・ノイズ補間）。

### 8.6 UI テーマ（UITheme）

- スプライト（`UI_Panel` `UI_Button` `UI_Bar` と各 `Frame`）は明るい無彩色で、Unity は `Image.color` を掛ける。CSS の `border-image` は着色できないので、`theme.ts` が起動時に色を掛けた PNG（data URL）を CSS 変数 `--img-*` にして `<html>` に入れる（スプライトが読めなければ `html.sprites` が付かず、従来の単色 CSS のままになる）。
- 9-slice の幅は `spriteBorder / PPU(200) × 基準 PPU(100)` ＝ スプライト境界の半分（パネル 22、ボタン 16×14、キャンバス単位 × `--u`）。スライス値は L,B,R,T → CSS の T,R,B,L に直して指定。金の枠線は別レイヤー（`::after`）で重ねる。
- 色は UITheme.cs の値。ボタンは Unity では `Image.color × ColorBlock` で最終色が決まるため、通常 ButtonBg／ホバー ButtonHover／押下 ButtonPressed／無効 ButtonBg×α0.49 を最終色として直接使う。報酬カードは ButtonHover × 0.7（通常）／1（ホバー）／0.5（押下）。
- 適用先：ボタン（Wave Start・倍速・PAUSE・MENU・各画面）、カード、パネル（チュートリアル・トースト）、上下バー（枠なしパネル）、報酬チップ。
- HUD のカードラベル折り返し（P2 の既知問題）：カード幅を 148 にし、ラベルを `名前\n(Cost: 2)` の固定 2 行にして最小 10px で表示。1280×720 でも 1 語が途中で折れない（スクリーンショットで確認）。

### 8.7 視覚フィードバック（Unity にあるものだけ移植）

Unity の `Tower.cs` / `Enemy.cs` / `Bullet.cs` / `HUDManager.cs` を調べた結果：
- **タワーの向き（回転）**：無い（スプライトは回転しない）。**被弾・撃破・弾のエフェクト**：無い（パーティクルもフラッシュもない）。
- **Offline 通知バナー・Outpost 破壊警告**：`HUDManager` で `IsCoop` のときだけ動く（`ShowOutpostDownWarning` は非 CO-OP で即 return）。P6 で移植する。
- シングルプレイにある唯一の演出は `Tower.ComputeSupplyTintedColor` の **Offline 猶予中の点滅**（`sin(Time.time*10)`、警告色 (1,0.25,0.2) へ最大 70% 寄せる）。`renderer.drawTower` に移植した。Offline 本体の見た目（専用スプライト）と過去 Wave のタワーの暗転は P2 から。

### 8.8 検証用フック（`?autotest`、P3 で拡張）

`debug.ts`。タイトルを飛ばしてゲームに入る（チュートリアルは既定で省略、`&tutorial=1` で表示）。モード：`place` / `wave&ff=秒` / `reward`（Wave 1 を最後まで進めて報酬画面）/ `gameover`（`&life=1` と併用）/ `title`（タイトルのまま）。追加パラメータ：`&pause=1` `&save=1` `&continue=1` `&click=<要素 ID>` `&life=n`。`window.__td = {session, input, flow}`。

### 8.9 判断・未対応

- Unity の `PauseMenuUI` は Esc のみ。ブラウザ版はマウスだけでも開けるよう `MENU` ボタンを追加した。
- 倍速・PAUSE ボタンは Unity では `Time.timeScale` を使う。ブラウザ版は `session.paused` とモーダル用の `session.blocked` を分けている。
- 報酬の暗転・カードの位置は Unity のシーン値、文字サイズは近似。タイトルロゴの金縁取りは CSS の `-webkit-text-stroke` による近似（Unity は TMP のアウトライン／アンダーレイ）。
- P3・P4 のテスト 45 件：`tests/save-storage.test.ts`（9：ストレージ往復・壊れたデータ・例外を投げるストレージ・構造的に壊れたセーブの拒否）、`tests/screen-flow.test.ts`（20：タイトル → ゲーム、上書き確認、CONTINUE、セーブ往復、ポーズ、ゲームオーバー、`skipTutorial`、ブロック）、`tests/tutorial.test.ts`（8）、`tests/forest.test.ts`（8）。合計 145 件。

### 8.10 言語切替（English / 日本語）

- 実装：`src/i18n.ts`。`en` 辞書と `ja` 辞書（`ja` は `Record<keyof typeof en, string>` なので訳し漏れは `tsc` で落ちる）、`t(key, params?)`（`{n}` 形式の置換）、`getLang()` / `setLang()` / `switchLang()`。
- **保存キー**：`localStorage` の `td.lang`（値は `en` または `ja`）。セーブデータ（`tower-defense.savegame`）とは別で、セーブには表示文字列を入れない。
- **判定順**：① `td.lang` が `en` / `ja` ならそれ → ② 無ければ `navigator.language` が `ja` で始まれば日本語 → ③ それ以外は英語。`initLang()` は `main.ts` の先頭で 1 回だけ呼ぶ。`<html lang>` も合わせて更新する。vitest では `initLang()` を呼ばないので英語のまま（既存テストの英語文言を壊さない）。
- **切替場所**：タイトル画面の右上の `English / 日本語` ボタン（`#btn-lang`）。押すと `td.lang` を保存して `location.reload()`。CO-OP のロビー・ルーム中とゲーム進行中にはボタンを出さない（リロードで進行や接続を失わないため。タイトルに戻れば CO-OP のルームは既に閉じている）。
- **ゲームロジックの文字列は英語のまま**：core の却下理由・トースト（`towers.ts` `coop.ts` `rewards.ts` `abilities.ts` `commands.ts`）、報酬カードの題名と説明、アビリティ名・コンボ名、タワーの `displayName`、`flow.status`（`SAVED` など）、CO-OP の通信（`toast` / `res.msg` / `bye.reason`）とサーバのエラー文は、プロトコルと既存テストのために英語のまま運ぶ。UI が表示するときに `tm(english)` で訳す。`tm` は辞書の `msg.*` を雛形（`{tower}` `{n}` などの穴あき）として照合し、`{tower}` `{ability}` `{phase}` の中身も名前として訳す。見つからなければ英語のまま表示する。→ **CO-OP でホストとクライアントの言語が違っていても、それぞれ自分の言語で表示される**。プロトコル（`PROTOCOL_VERSION`）は変更なし。
- **訳の方針**：`ja` の語は仕様書に合わせる（ヒーラー・タンク・スプラッシュ・フロスト・アウトポスト・コア・ユニオン）。ボタンの幅に収まる短さにする。チュートリアルは `tut.*` キー（`tutorial.ts` は文言ではなくキーを持ち、`Tutorial.text` が現在の言語で返す。`TUTORIAL_PAGES` は英語の文言を返す）。
- **フォント**：`hud.css` `lobby.css` `screens.css` と `renderer.ts` の `font-family` に `"Yu Gothic UI", "Meiryo", "Hiragino Sans", "Noto Sans JP"` を英字フォントの後に追加。
- **テスト**：`tests/i18n.test.ts`。`ja` に空文字・`en` と同一の未訳がないこと（意図的に同一のキーは許可リスト）、`{placeholder}` が両言語で一致すること、判定順、core が出す英語メッセージがすべて訳せること。
- **未対応・注意**：デバッグ用の `?autotest`（`src/debug.ts`）の出力と Canvas 上の `HP: x/y` `#n` は数値・記号のみで翻訳しない。スマホ向けの HUD の縮小・カードの短縮表示は P8 で対応した（第 10 章）。

## 9. CO-OP（P6：`worker/` `src/shared/` `src/net/` `src/core/coop.ts`）

Unity の CO-OP（Step 4-x、`Docs/CO-OP仕様書`）を、**案A（ホスト権威）**で移植した。Durable Object（DO）は 2 席のあいだでメッセージを中継するだけで、ゲームの中身は持たない。ホストのブラウザが core を動かし、クライアントは受け取った状態を描画する。ルームコードで入室する（マッチメイキングなし）。PC・スマホ（タッチ）どちらでも遊べる（スマホの操作は第 10 章）。

### 9.1 構成

| 場所 | 内容 |
|---|---|
| `worker/room.ts` | ルームの状態機械（席 2・入室・退室・中継先・期限切れ）。Cloudflare 非依存で単体テストする |
| `worker/gameRoom.ts` | DO（WebSocket Hibernation）。席は `serializeAttachment` に持つ。フレームは中身を見ずに相手席へ転送する。ストレージへの書き込みは入室・退室・アラームのみ（フレームごとには書かない） |
| `worker/index.ts` | `POST /api/room` でコードを予約、`/api/room/:code` の WebSocket を DO へ、それ以外は静的アセット（`run_worker_first = ["/api/*"]`） |
| `src/shared/protocol.ts` | ブラウザと Worker が共有するメッセージ型・検証（`PROTOCOL_VERSION = 1`） |
| `src/net/` | `snapshot.ts`（全状態のスナップショットの作成と適用）、`host.ts`、`client.ts`（補間・見た目だけの弾）、`connection.ts`（WebSocket・心拍）、`coop.ts`（ロビーから対戦までの進行 `CoopManager`） |
| `src/core/coop.ts` | CO-OP 専用ルール（二層コスト・Union Power・Transfer・承認・Offline 集約） |
| `src/ui/lobby.ts` `coopHud.ts` | ロビー画面、CO-OP の HUD |

### 9.2 プロトコル（`src/shared/protocol.ts`）

- DO → 席：`seat`（席番号・相手の有無・バージョン）、`peer`（相手の接続/切断）、`error`（`room_full` など）。
- 席 ↔ 席（DO は中身を見ずに転送）：`lobby`（ロードアウトと ready）、`start`（シード・両者のロードアウト）、`cmd`（クライアント → ホストの Command、`id` 付き）、`res`（承認/拒否とメッセージ）、`snap`（10Hz の全状態 + 発砲イベント + 一回限りのイベント）、`cur`（クライアントのカーソル）、`bye`。
- Command は `isValidCommand` で形を検証する。1 フレームの上限は 128 KiB（超過は拒否）。心拍は文字列 `ping` / `pong`（DO を起こさずに自動応答）。
- ホストのカーソルはスナップショットに載せる。クライアントのカーソルは動いたときだけ 10Hz 以下で送り、動かなくても 0.5 秒おきに送る。
- 報酬のホバー共有は `hoverReward` Command（選ぶ側だけが有効）。

### 9.3 ホストとクライアント

- ホスト：`Session` の role が `host`。クライアントの `cmd` を `applyRemote(cmd, 1)` で適用し、結果を `res` で返す。`startWave` / `setLoadout` はホストのみ。100ms ごとにスナップショットを送る。
- クライアント：role が `client`。core を**一度も進めない**。Command は `sendCommand` でホストへ送り、結果は `res` で返ってくる。スナップショットを適用し、敵は「前の位置 → 新しい位置」を 1 スナップショット間隔で線形補間する。弾は発砲イベントから見た目だけを生成する（ダメージなし。タワー → 敵の弾のみ）。供給ネットワークと `expandMap` はクライアント側で再計算する。
- 切断：どちらが切れても対戦は終了し、相手に English のメッセージを出す（途中再接続はしない。Unity と同じ）。ホストが抜けるとルームは閉じ、クライアントが抜けると席 1 が空く（ロビー中のみ意味がある）。
- 3 人目は `room_full` で拒否。

### 9.4 移植した CO-OP ルール（`tests/coop.test.ts` 37 件）

ownerId と Last Hit（撃破者に kills が付く）／売却は自分のタワーのみ・返金は持ち主のプールへ／Dual Supply（持ち主ごとの BFS、Relay Extension でホップ上限 2 → 3、Interlink は射撃間隔 ×1.2 を Overcharge より前に適用、Rescue）／二層コスト（Personal は Normal・Tank・Outpost、Union Power は Healer・Splash・Frost。Wave ごとの上限と撃破ボーナスの補充）／Union の承認（相手が F で承認・G で拒否、10 秒で失効、Setup 終了で取消）／Transfer（T、Wave ごとの回数制限）／Operator Ability 4 種とロードアウト／Sync Combo（2 秒窓・半径 3・同種 > Shatter > Focus Fire > Reinforce、両者のクールダウン −20%）／CO-OP のスポナー確率と壁テーブル／Siege Marker（Wave 6 以降、Buster 抽選に外れたあとに 6%）／Offline の猶予 5 秒と通知の集約（0.5 秒窓）／報酬の交互選択（奇数 Wave はプレイヤー 1、偶数はプレイヤー 2）とホバー共有／貢献表示（Kills・Damage・Rescues）。

### 9.5 UI

- タイトルに CO-OP ボタン → ロビー（CREATE ROOM でコードを表示、JOIN ROOM でコード入力、席と相手の状態、能力 2 つを選ぶロードアウト、クライアントは READY、ホストは START）。
- CO-OP の HUD：自分の色・Personal・Union・相手の Personal・Transfer 残り、能力バー（`[1] NAME cd` / `SYNC COMBO READY!`）、Union 承認のバナー、イベントバナー（OUTPOST DOWN・SIEGE INBOUND・TOWERS OFFLINE・SYNC COMBO）。タワーは持ち主の色（Blue / Orange）の枠、Interlink は脈動リング、相手のカーソルを矢印で表示。クライアントには Wave Start・速度・PAUSE を出さない。
- 操作：F 承認、G 拒否、T Transfer、Defense 中の 1 / 2 で能力（カーソル位置が対象）、報酬は 1〜3 または クリック。CO-OP 中は F の速度切替を無効にする（ボタンのみ）。
- 報酬画面：「YOUR PICK」または「PLAYER n (COLOR) IS CHOOSING...」、選ぶ側以外のカードは無効、ホバーを相手にも表示、Wave の貢献表示。
- ポーズ：SAVE を出さず「LEAVE MATCH」。CO-OP ではシミュレーションを止めない。ゲームオーバーは RETRY なし。セーブ・チュートリアルは無効。

### 9.6 Unity との差・判断

- IP 接続 → ルームコード。
- コマンドの結果は個別のトーストイベントではなく `res` に載せる。
- Union の承認時に配置を再検証する（承認までの間にセルが埋まった場合の扱いが Unity は曖昧）。
- Rescue の判定は次フレームではなく同期的に行う。
- 切断で必ず終了するので、報酬の選択者のフォールバックは不要。
- ホストが PAUSE / 倍速を押すと両者が止まる／変わる。ポーズメニューを開いてもシミュレーションは止まらない。
- 弾の見た目はタワー → 敵のみ同期する。
- DO のアイドル期限：ソケットが無いまま 10 分で閉鎖、最大寿命 3 時間。

### 9.7 通信量と DO のリクエスト数の見積もり

- スナップショット 1 件：Wave 16 相当（タワー 45・敵 60）で **3,386 バイト**、発砲 20 件を足して 3,725 バイト（`tests/net.test.ts` で計測、128 KiB の上限の 3%）。10Hz で約 34 KB/s。
- DO のリクエスト：受信した WebSocket メッセージ 20 通が 1 リクエストと数えられる。ホスト 10 通/秒 + クライアント最大 10 通/秒 → 1 ルーム 1 時間で約 1,800〜3,600 リクエスト。無料枠（1 日 10 万）で 1 日あたり約 28〜55 ルーム時間。DO の稼働時間（GB 秒）は実測していない。

### 9.8 検証

- 自動テスト：`tests/coop.test.ts`（ルール）、`tests/room.test.ts`（ルーム状態機械）、`tests/net.test.ts`（プロトコル検証・スナップショット往復とサイズ・偽ソケットの 2 者ループバック：入室、READY、START、クライアントの配置がホストに反映され戻る、クライアントは core を進めない、ホスト専用 Command の拒否、切断、3 人目の拒否）。
- 実機：ローカルの `wrangler dev`（ログイン不要）を、別プロファイルのヘッドレス Edge 2 つで操作した。結果は `implementation-plan.md` の P6 に記載。
- 未確認：本番の Cloudflare 上の動作、Chrome / Firefox、実際の遅延のある回線、長時間プレイ、DO の課金実測。

## 10. スマホ（タッチ）対応（P8：`src/input/touch*.ts` `src/ui/layout*.ts` ほか）

PC の操作は変えず、同じゲームを指でも遊べるようにした。マウスと指はどちらも常に受け付ける。

### 10.1 構成
- `src/ui/layout.ts`：`computeLayout(w, h, uiScale, mobile, insets)` が単一の Layout（u・上下バー・安全域・フィールド可動域・報酬カード X）を返す。CSS 変数（`ui/layoutDom.ts` の `applyLayoutVars`）とカメラ（`fitCamera`）が同じ値を使うので、HUD とフィールドが食い違わない。
- `src/render/camera.ts`：フィット倍率 × ズーム（1〜3 倍）、アンカーはフィールド可動域の中心、フィールド端でクランプ。`pinchCamera`、`resetCamera`。画面サイズが変わるとズームを 1 倍に戻す。
- `src/input/inputMode.ts`：`mobileUi`（coarse pointer、`?touch=1`、`?mobile=1`）、`isTouch`（最後の操作が指）。`<html>` に `mobile-ui` / `touching` クラスを付け、キー操作のヒントを隠す。
- `src/input/controller.ts`：Pointer Events。マウスの経路は従来どおり。指は `touchInput.ts`（指の管理）→ `touchGesture.ts`（ピンチ・2 本指パン。10th_PJ_Factory_Line の移植）→ `touchWorld.ts`（配置・タップ・キャンセルの状態機械）で処理し、毎フレーム `frame(now)` で進める。
- `src/ui/touchControls.ts`：Cancel ボタン、`SELL (+n)` ボタン、アビリティ対象選択のヒント。
- `src/ui/fullscreen.ts`、`src/ui/fpsMeter.ts`（`?fps`。`window.__fps`）。

### 10.2 操作
- **配置**：カードをタップして選択 → フィールドに指を置くと指の 44px 上にプレビュー → 指を離した位置で配置。離す前に 2 本目の指を置く、または UI の上で離すとキャンセル。Cancel ボタンでも選択解除。
- **選択**：タワー・コアをタップすると射程リングと HP が出て（金枠）、タワーなら `SELL (+n)` ボタンが出る。空きマスのタップで解除。タップの許容は 10px、選択の拾い半径は 22px（最低 1 セル）。長押し売却は作らない（`contextmenu` はタッチでは無視）。
- **カメラ**：2 本指のピンチで 1〜3 倍、2 本指ドラッグでパン。1 本指のドラッグではパンしない（配置と区別するため）。
- **報酬**：カードをタップ。**ポーズ**：右下の Menu ボタン。

### 10.3 UI 倍率・安全域・画面
- UI 倍率 0.8 / 1 / 1.25 / 1.5 / 1.75 / 2（ポーズメニューの − / + ）。`localStorage` の `tower-defense.ui_scale` に保存。既定はタッチ端末 1.5、PC 1。`hudBarPx` と CSS 変数は同じ係数。
- 下バーはスマホで 44px 以上。カードはアイコン＋数字の短縮表示（タップで詳細は `title`）。844×390 でバーの項目高は 38px（目標 40px にわずかに届かない）。
- `viewport-fit=cover`＋`env(safe-area-inset-*)` をバー・フィールドに反映（`?safe=l,t,r,b` で上書きできる）。ズーム禁止・`touch-action: none`・コンテキストメニュー抑止。
- ポーズメニュー・ロビーは画面の高さに合わせて縮む（`--u-pause`、`--u-lobby`）。ポーズメニューに Fullscreen ボタン（対応環境のみ。横画面ロックも試みる）。
- 縦持ち：「Rotate your device」を重ねる。シングルは進行を止め、CO-OP は表示だけ（相手が待つため止めない）。
- `visibilitychange`（hidden）：シングルは一時停止し、Setup 中なら保存する。**既知の制約**：CO-OP ではスマホのアプリ切り替えで WebSocket が切れることがあり、ホストなら試合が終わる。再接続は作っていない。

### 10.4 CO-OP のタッチ
- 状態帯に TRANSFER ボタン、ユニオン要求に APPROVE / REJECT ボタン（F / G と同じ）。アビリティ枠をタップ → 対象選択モード（フィールドをタップで使用、Cancel で中止）。Setup 中は「Defense 中のみ」の通知。
- 指を離すと相手側のカーソルは約 1.5 秒で消える。チュートリアルはタッチ用の文言に差し替える（Defense の 1 ページも）。

### 10.5 判断
- プレビューは指の 44px 上（画面 px。ズームに比例させない）。下バーは最低 44px。ロビー・ポーズはスマホのときだけ高さで縮める。
- 既存バグの修正：`html.sprites #toast` が全幅になっていたので `position: absolute` にした。
- `?autotest=title` などの検証用フックは従来どおり。

### 10.6 検証
- 自動テスト：`tests/touch.test.ts` 45 件（ジェスチャ、レイアウト・安全域・UI 倍率とカメラの一致、ピンチのクランプ、離して配置・2 本目の指で取消、タップ選択と SELL、縦持ち・hidden・チュートリアル・InputMode）。全体 252 件、`npm run typecheck` / `npm test` / `npm run build` 成功。
- ヘッドレス Edge（CDP のタッチ・モバイルエミュレーション 844×390）：チュートリアル、カード選択→プレビュー→離して配置、2 本目の指／バー上で離す／Cancel での取消、タワー・コアのタップ選択と SELL、ピンチ・パン（3 倍まで）、ウェーブ開始から報酬、ポーズの UI 倍率（保存・再読込後も維持、2 倍でも収まる）、`?safe=`、縦持ちで進行停止、hidden で一時停止、`?touch=1` のマウス 1 本指。CO-OP は `wrangler dev` に PC 1 つ＋タッチ 1 つで、ロビー、TRANSFER、ユニオンの APPROVE、アビリティのタップ→対象選択→使用、相手カーソルの消失（約 1.5 秒）を確認。PC のマウス操作（カード→配置、右クリック売却、ホバー、Esc でポーズ）も確認。コンソールエラーなし（favicon の 404 のみ）。
- 性能：ヘッドレス Edge、844×390 モバイル、CPU 4 倍スロットル、`?autotest=wave&ff=10&fps`（敵 4 体）で 60 fps、描画 0.24ms/フレーム、最大フレーム 16.8ms。重いウェーブ・実機 GPU は未計測。
- **未確認**：iOS Safari・Android Chrome の実機（ブラウザ UI、ホーム画面、画面回転、フルスクリーン、横画面ロック、`env(safe-area-inset-*)` の実値、ピンチ時のブラウザズーム）、CO-OP の APPROVE/REJECT の REJECT 側、バックグラウンド復帰後の CO-OP。ポーズタイトルが小さい高さで Wave Start に重なるのは見た目の問題として残る。アビリティ対象選択のヒントが状態帯に重なる場合がある。
