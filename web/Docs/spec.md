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
