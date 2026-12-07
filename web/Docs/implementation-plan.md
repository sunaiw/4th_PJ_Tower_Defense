# 4th_PJ_Tower_Defense ブラウザ版 実装計画

> 対象：Unity版（`Assets/Scripts`、約15,000行・40ファイル）を HTML/TypeScript に移植する
> 計画：Opus ／ 実装：Sonnet（advisor に Opus）
> 最終更新：2026-12-08（P8 スマホ対応を実装（実機未確認）。P5・P7 完了：シングルと CO-OP を 1 つの Worker で本番公開し、ポータルにカードを追加。本番で人が遊んでの確認は未実施。テスト 199 件）

## 0. 決定事項

| 項目 | 決定 |
|---|---|
| 方式 | Unity を使わず TypeScript で作り直す（Unity版はそのまま残し、二重管理になる点は了承済み） |
| 置き場所 | 本リポジトリの `web/`（7th_PJ_Align と同じ形） |
| 構成 | TypeScript + Vite + Vitest + Canvas 2D。オンライン部分は Cloudflare Workers + Durable Objects（15th_PJ_Deck_Gambit と同じ構成） |
| CO-OP | **案A：Durable Object はメッセージを中継するだけ。シミュレーションはホストのブラウザで動かす**（Unity版と同じホスト権威方式） |
| 公開 | 単独の Worker としてデプロイし、`PJ/game-portal/public/index.html` にカードを追加する（Deck Gambit と同じ形）。公開 URL：https://tower-defense.media-log-cloudflare.workers.dev |
| 進め方 | まずシングルプレイのみで公開（P1〜P5）。CO-OP はそのあと（P6〜P7） |
| 表示言語 | ゲーム内の文字は英語（Unity版と同じ） |
| 対象環境 | **PC（マウス + キーボード）とスマホ（タッチ、横画面）**。2026-12-07 は「PC のみ」としていたが、2026-12-08 にスマホも対象に変更（10th_PJ_Factory_Line のブラウザ版 W8 と同じ扱い）。スマホ対応は P8 で行う。マウスと指はどちらも常に受け付ける |

### 検討した CO-OP の方式（記録）

| 案 | 概要 | 採否 |
|---|---|---|
| A. DO中継＋ホスト権威 | WebSocketでDOにつなぎ、DOは転送だけ。ホストが10Hzでスナップショットを送る | **採用**。Unity版の設計と15thの実装をそのまま流用できる |
| B. WebRTC P2P | 接続確立にだけDOを使う | 不採用。NAT環境でつながらない場合があり、TURNが必要になる |
| C. DOでサーバー権威 | ロジックをDO内で動かす | 不採用（将来の選択肢）。CPU時間の課金が重い。core を純粋なTSで書くので後から移れる |
| D. 決定論ロックステップ | 入力だけを送る | 不採用。Unity版仕様書でも同期ズレを理由に却下済み |

## 1. 設計方針

1. **core（ロジック）と presentation（描画・入力・UI）を完全に分ける。** `src/core` は DOM・Canvas・`window`・`performance.now()` に触れない。時間は `step(state, dt)` の引数で受け取る。
   - CO-OP では core をホストだけが動かし、クライアントは描画だけを行う。この分離がそのまま CO-OP の土台になる（Unity版仕様書で「最大の改修点」とされた入力層と実行層の分離を、最初から済ませておく）
2. **プレイヤーの操作はすべて Command オブジェクトとして core に渡す**（`placeTower` / `sellTower` / `useAbility` / `pickReward` / `startWave` など）。シングルでも同じ経路を通す。CO-OP ではこの Command をネットワークで運ぶだけになる。
3. **乱数はシード付き RNG を core の state に持たせる**（`Math.random` は使わない）。テストで再現できるようにするため。ロックステップのためではない。
4. **固定タイムステップ**（例：1/60秒）で `step` を回す。ゲームスピード（倍速）はステップ回数で表現する。
5. **数値の正は Unity の Prefab・シーンの YAML。** 仕様書の数値と食い違う場合は YAML を採用し、仕様書の誤りとしてメモしておく。数値は `src/core/data/*.ts` の定数テーブルにまとめる。
6. `ownerId`・プレイヤー数・`isCoop` は P1 からデータモデルに入れておく（シングルでは `isCoop=false` で固定）。CO-OP 専用ルールの実装は P6 で行う。
7. 物理エンジンは使わない。Unity版の `OnTriggerEnter2D/Stay2D`（`Enemy.cs:954`）は、円同士の距離判定に置き換える。

## 2. ディレクトリ構成

```
web/
  Docs/implementation-plan.md   … 本書
  Docs/spec.md                  … ブラウザ版の仕様（Unity版仕様書との差分と、ブラウザ版固有の事項）
  index.html, vite.config.ts, tsconfig.json, package.json, wrangler.toml
  public/art/                   … Assets/Art・Assets/Resources/Art から PNG をコピー
  src/
    core/        … ロジック（DOM非依存）
      data/      … タワー・敵・Wave・報酬・アビリティの数値テーブル
      rng.ts, types.ts, state.ts, step.ts, commands.ts
      map.ts, pathfinding.ts, supply.ts, towers.ts, enemies.ts, combat.ts,
      spawner.ts, rewards.ts, abilities.ts, save.ts
    render/      … Canvas 描画（地形・森の縁・タワー・敵・弾・射程・HPバー・補間）
    ui/          … DOM の HUD・タイトル・ポーズ・報酬・ロードアウト・チュートリアル・ゲームオーバー
    input/       … マウス・キーボード → Command
    net/         … P6：WebSocket 接続、スナップショットの送受信
    shared/      … P6：ブラウザと Worker で共有するプロトコル型
    main.ts
  worker/        … P5：静的配信、P6：ルーム DO（中継）
  tests/
```

## 3. Unity版ファイルとの対応表

| Unity（`Assets/Scripts`） | 行数 | ブラウザ版 | 備考 |
|---|---:|---|---|
| GameManager.cs | 814 | core/state.ts, core/step.ts | フェーズ（Setup/Defense/Reward/GameOver）、ライフ、コスト。コルーチンは状態機械に変える |
| MapManager.cs, RegionTile.cs | 516+71 | core/map.ts | セル種別、フィールド外周の封鎖、Wave ごとのエリア解放と壁の削除 |
| AStarPathfinding.cs | 238 | core/pathfinding.ts | 脅威回避（avoidThreats）の重みを含む |
| TowerManager.cs | 1615 | core/towers.ts, core/supply.ts, input/ | 配置可否の判定（`GetPlacementRejectionReason`）、売却、Outpost 供給ネットワーク（BFS）、Offline カスケード。マウス処理は input/ へ |
| Tower.cs | 1516 | core/towers.ts, core/combat.ts | ターゲット探索、攻撃、ヒーラー、スプラッシュ、フロスト |
| Enemy.cs, IDamageable.cs | 978+7 | core/enemies.ts | 移動、ヘイト、アーマー、デバフ、ボス、Wave スケーリング |
| Bullet.cs, BulletPool.cs, CombatUtils.cs | 272+58+63 | core/combat.ts | 弾は core のエンティティとして持つ（P6 でクライアント側は見た目だけ生成） |
| EnemySpawner.cs | 338 | core/spawner.ts | 出現テーブルと抽選 |
| RewardManager.cs | 567 | core/rewards.ts | 報酬の抽選と効果 |
| OperatorAbilityManager.cs | 642 | core/abilities.ts | Sync Combo は P6 |
| SaveData.cs, SaveSystem.cs | 49+109 | core/save.ts + localStorage | Setup フェーズ限定のセーブ（セーブ・ロード機能仕様書に従う） |
| GameSpeedController.cs | 196 | ui/ + main.ts | 倍速・一時停止 |
| HUDManager.cs, CoreHPDisplay.cs, HealthDisplay.cs, UITheme.cs, UIUtils.cs | 1454+69+52+135+29 | ui/hud.ts, render/ | UITheme の色を CSS 変数にする |
| TitleScreenManager.cs | 295 | ui/title.ts | P1〜P5 では CO-OP の選択肢を出さない |
| PauseMenuUI.cs, GameOverUI.cs | 286+164 | ui/ | |
| RewardUI.cs, RewardCardHover.cs | 338+26 | ui/reward.ts | |
| AbilityLoadoutUI.cs | 408 | ui/loadout.ts | |
| TutorialUI.cs | 304 | ui/tutorial.ts | |
| TowerDragHandler.cs, TowerRangeIndicator.cs | 53+104 | input/, render/ | |
| CameraFitter.cs | 67 | render/camera.ts | キャンバスのサイズに合わせてフィットさせる |
| ForestEdgeRenderer.cs（+ ForestEdge.shader） | 178 | render/terrain.ts | シェーダーは Canvas で近い見た目を作る（完全再現はしない） |
| SingletonBehaviour.cs | 33 | なし | |
| CoopNetworkManager.cs, CoopConnectUI.cs | 306+557 | net/, ui/coop.ts | P6：IP 接続を、ルームコードで入室する方式に置き換える |
| CoopStateSyncManager.cs, CoopClientVisuals.cs | 1143+59 | net/, render/ | P6：10Hz スナップショットと補間 |
| CoopCommandManager.cs, CoopCursorSync.cs | 506+419 | net/ | P6：Command の中継、相手カーソル |

## 4. フェーズ

各フェーズの完了条件：`npm run typecheck` と `npm test` が通り、`web/Docs/spec.md` を実装に合わせて更新していること。ブラウザで実際に操作して確認できなかった部分は、その旨を書く。

### P0：準備　**完了（2026-12-07）**
- 結果：`web/` の雛形、`public/art/` に PNG 35 枚、`src/core/data/` に数値テーブル（Prefab・シーン YAML・C# から抽出）、`Docs/spec.md`、`tests/data.test.ts`（12 件）を作成。typecheck・test・build が通る
- `web/` の雛形（Vite・TS・Vitest・ESLint は不要）、`public/art/` へ PNG をコピー
- Prefab とシーンの YAML から数値を抜き出し、`src/core/data/` に定数として書き出す。仕様書との差分を `spec.md` に記録する

### P1：core（シングルプレイのロジック）　**完了（2026-12-08）**
- 結果：`src/core/` に state / rng / step / commands / map / pathfinding / supply / towers / enemies / combat / spawner / rewards / abilities / save / index を実装（表示側から使う API・Command・イベント・Unity との差は `spec.md` 6 章）。`tests/` に 59 件を追加（data.test.ts と合わせて 71 件）。typecheck・test・build が通る
- 未実施：ブラウザでの実プレイ確認なし（描画・入力は P2）。`npm run build` の成果物はまだ core を import していない。CO-OP 専用ルール・Sync Combo・Siege Marker は `TODO(P6)` として未移植。Unity 実機との数値比較は行っていない（乱数の系列が別物のため同一シードでの照合は不可）
- state・RNG・固定ステップ・Command
- マップ、A*、配置判定、供給ネットワーク、Offline カスケード
- タワー 6 種（Tower / Tank / Splash / Frost / Healer / Barricade）、敵（Enemy1〜5、BarricadeBuster、Boss）、弾、アーマー、デバフ、回復上限
- スポナー、Wave 進行、Wave 間の回復、エリア解放
- テスト：配置可否、供給 BFS、A* の経路と脅威回避、ダメージ計算、Wave テーブルの抽選、決まったシードで数 Wave を回した結果のスナップショット

### P2：描画と入力（遊べる最小版）　**完了（2026-12-08）**
- 結果：`src/render/`（camera・renderer・sprites）、`src/input/`（mapping・preview・controller）、`src/ui/`（hud.ts・hud.css）、`src/session.ts`、`src/main.ts`、`src/debug.ts`（`?autotest`）を実装。操作・HUD・Unity との差は `spec.md` 7 章。テスト 29 件追加（合計 100 件）。typecheck・test・build が通る
- 確認：ヘッドレス Edge でビルド成果物のスクリーンショットを撮り、地形・コア・スポナー・タワー・敵・HUD・配置プレビュー（有効／無効）・供給リング・Reward 暫定 UI の表示を目視確認した
- 未実施：実際のマウス操作（クリック・右クリック売却・ドラッグ）とキー入力のブラウザ確認、Chrome / Firefox での確認、長時間プレイ、60fps 維持の計測。報酬・タイトル・セーブは P3、森の縁の本来の見た目・UI スプライトは P4
- Canvas 描画（地形・タワー・敵・弾・射程・HPバー）、カメラのフィット
- マウスで配置・売却、最小限の HUD（ライフ・コスト・Wave・開始ボタン・倍速）

### P3：報酬・セーブ・画面　**完了（2026-12-08）**
- 結果：`src/flow.ts`（画面遷移の状態機械）、`src/ui/saveStorage.ts`（localStorage）、`src/ui/screens.ts` `screens.css`（タイトル・報酬カード・ポーズ・ゲームオーバー・チュートリアルの DOM）を実装し、P2 の暫定 Reward / GameOver UI を置き換えた。操作・セーブの仕様・Unity との差は `spec.md` 8 章。テスト 29 件追加
- 確認：ヘッドレス Edge を DevTools Protocol で操作し、**実際のマウスクリックとキー入力**で、START → チュートリアル → カード選択と配置 → Esc でポーズ → SAVE → SAVE & TITLE → リロード → CONTINUE の往復、上書き確認の CANCEL、報酬カードのホバー／クリック（Wave 2 へ進みオートセーブが Wave 2 になる）、ポーズ中のキー無視、ゲームオーバー（セーブ削除・RETRY・TITLE）を確認した。ブラウザを閉じて開き直しても localStorage のセーブから CONTINUE できた
- Operator Ability とロードアウト UI は Unity 同様 CO-OP 専用のため P6 に移した（P3 には含めない）。QUIT（タイトル・ポーズ）はブラウザでは意味がないので省いた

### P4：仕上げ　**完了（2026-12-08）**
- 結果：`src/tutorial.ts`（TutorialUI の文言を英語のまま移植。操作がドラッグではなくなった 2 か所のみ変更）、`src/render/forest.ts`（ForestEdge シェーダーの CPU 移植）、`src/ui/theme.ts` `theme.css`（UITheme の 9-slice）、HUD のカードラベル折り返しの修正。テスト 16 件追加（合計 145 件）。typecheck・test・build が通る
- 視覚フィードバック：Unity を調べた結果、タワーの向き・被弾/撃破エフェクト・弾エフェクトは存在せず、Offline 通知バナーと Outpost 破壊警告は CO-OP 専用（P6 で移植）。シングルプレイにある Offline 猶予中の点滅だけを移植した（`spec.md` 8.7）
- 未実施：バランスの確認（Unity版と同じシードではないので、Wave ごとの到達難度を手で遊んで確かめる）。これは人が遊んで確かめる項目として残す。森の縁はシェーダーの完全再現ではなく CPU 近似。Chrome / Firefox での確認、60fps の計測、`?autotest` を使わない通しプレイ（Wave 数回分）は行っていない

### P5：公開（シングルプレイ版）　**完了（2026-12-08）**：P6 と合わせて `npx wrangler deploy` で公開。ポータルにカード（`img/tower-defense.webp`）を追加して再デプロイ。本番で `/`・画像・`POST /api/room` が応答することを確認。人が遊んでの確認は未実施
- `wrangler.toml`（静的アセットのみ）でデプロイ
- `game-portal/public/index.html` にカードを追加し、サムネイル（`img/tower-defense.webp`）を用意して、ポータルを再デプロイする
- デプロイとポータルの更新は、実行前にユーザーに確認する

### P6：CO-OP（案A）　**実装完了・実機確認は一部（2026-12-08）**
- 結果：`worker/`（room.ts / gameRoom.ts / index.ts）、`wrangler.toml`、`src/shared/protocol.ts`、`src/net/`、`src/core/coop.ts` ほか core の CO-OP ルール、`src/ui/lobby.ts` `coopHud.ts`、タイトルの CO-OP ボタンを実装（`spec.md` 9 章）。テストは 199 件（`coop.test.ts` 37・`room.test.ts`・`net.test.ts` 10 を追加）、`npm run typecheck`（root + worker）・`npm test`・`npm run build` が通る
- 確認：ローカルの `wrangler dev`（ログイン不要）+ 別プロファイルのヘッドレス Edge 2 つ（CDP）で、ルーム作成 → コード入室 → READY → START、両側からの配置が相手側にも出る、クライアントのカーソルがホストに出る、Wave 1 を通して報酬を交互に選ぶ（Wave 1 はホスト、Wave 2 はクライアント。選べない側の pick は拒否）、報酬のホバー共有、Union Healer の要求 → ホストの F キーで承認、クライアントのキー 1 で能力が発動しクールダウンがホストに反映、クライアント切断でホストに MATCH ENDED を表示、までを確認
- 未確認：Sync Combo と Siege Marker・Rescue・Offline 通知バナー・Transfer・G（拒否）のブラウザ上の確認（core のテストのみ）、本番 Cloudflare、Chrome / Firefox、遅延のある回線、長時間プレイ、DO の課金実測、Wave 16 付近の実プレイ。デプロイ・コミットは行っていない
- Worker：ルーム作成・ルームコード・2席の DO（WebSocket Hibernation）。15th の `worker/` を土台にし、ゲームの中身は持たずに中継だけ行う
- ホスト：core を動かし、10Hz で全状態のスナップショットを送る。クライアントの Command を受け取って検証し、承認・拒否を返す
- クライアント：スナップショットの補間描画、弾の見た目だけのローカル生成、相手カーソル
- CO-OP 専用ルール：ownerId と Last Hit、Dual Supply Network（Relay Extension・Interlink・Rescue）、二層コスト・Union Power・Transfer、Sync Combo、Siege Marker、報酬の交互選択、Offline 通知、貢献表示（Unity版の CO-OP 仕様書 2〜8章）
- テスト：ルームの進行（Cloudflare 非依存のクラスに分けてテストする。15th と同じ方法）、スナップショットの往復、ローカルの `wrangler dev` で 2 タブを使った通信確認

### P7：CO-OP の公開　**完了（2026-12-08）**：P5 と同時に公開。本番での 2 人プレイは未確認
- 本番デプロイ、ポータルのカードのタグに「オンライン協力」を追加

### 言語切替（English / 日本語）　**実装完了（2026-12-08）**：`src/i18n.ts`（`td.lang` → `navigator.language` → 英語）、タイトル右上の切替ボタン、core・通信は英語のまま UI で `tm()` 訳。詳細は spec.md 8.10。CO-OP の 2 クライアント実機確認は未実施

### P8：スマホ対応　**実装完了（2026-12-08）**：ヘッドレス Edge で確認。実機（iOS Safari / Android Chrome）は未確認

- **結果**：Pointer Events 化、?touch=1、離して配置（指の 44px 上にプレビュー）、タップ選択と SELL、ピンチ 1〜3 倍・2 本指パン、UI 倍率 0.8〜2（保存、タッチ既定 1.5）、下バー 44px 以上、縦持ちオーバーレイ、フルスクリーン、hidden で一時停止、CO-OP のタッチ操作、タッチ用チュートリアル、?fps。テスト 252 件（touch.test.ts 45 件）。詳細は spec.md 第 10 章。
- **確認**：ヘッドレス Edge（844×390 タッチ、CO-OP は wrangler dev で PC＋タッチ）、CPU 4 倍スロットルで 60 fps（敵 4 体）、PC のマウス回帰。
- **未確認**：iOS Safari・Android Chrome の実機、env(safe-area-inset-*) の実値、重いウェーブの性能、CO-OP の REJECT ボタン・復帰後の接続。
- **計画からの差**：下バーの項目高は 38px（目標 40px）。ロビー・ポーズはスマホで高さに合わせて縮める。ポータルのタグは「PC向け」→「PC / スマホ」（未デプロイ）。

10th_PJ_Factory_Line のブラウザ版 W8（コミット `d3b8170`）を土台にする。流用元：`10th_PJ_Factory_Line/web/src/input/touchGesture.ts` `touchInput.ts` `touchActions.ts`、`src/ui/safeArea.ts` `touchControls.ts`、`tests/touch.test.ts`、同 `Docs/spec.md` の「タッチとスマホ」。4th は Unity 版にタッチ操作が無いので、操作の割り当ては下の表のとおりブラウザ版で決める。

#### 前提（2026-12-08 時点の調査）
- 入力は `input/controller.ts` が canvas の `mousemove` / `mousedown` / `contextmenu` と `keydown` で受けている。Pointer Events（`pointerdown` / `pointermove` / `pointerup` / `pointercancel`）に置き換え、`pointerType` でマウスと指を分ける。HUD・画面のボタンは `click` なのでタップでそのまま動く。報酬カードのホバー共有（`mouseenter`）だけは指で出ない
- 1 セルの大きさ：フィールドは 36×18 セル。844×390（よくあるスマホの横画面）で全体をフィットさせると、HUD バーが約 22px、1 セルが**約 19px**（iPhone SE の 667×375 ではさらに小さい）。指で狙える目安（約 40px）に届かないので、**ピンチによる拡大と 2 本指の移動を入れる**（今のカメラは固定でフィットするだけ）
- チュートリアル（`src/tutorial.ts`）に「left-click」「right-click」「hover」「press 1-6」を前提にした文言が 3 ページある
- Obsidian に 4th の計画書・仕様書の写しは無い（PJ フォルダのみ）

#### 操作の割り当て

| PC の操作 | スマホの操作 |
|---|---|
| カードをクリック／`1`〜`6` | カードをタップ（同じ） |
| カード選択中に左クリックで配置 | **指を置くと配置プレビューを出し、指を動かして位置を合わせ、離したときに配置**。2 本目の指が乗った、または UI の上で離した場合は配置しない。指で隠れないよう、プレビューは指の少し上（約 1 セル）に出すかを実装時に試して決める |
| タワーにホバーで HP・射程、コアにホバーで HP | 動かさずにタップしたタワー・コアを「選択」し、射程リング・HP を出す（PC の左クリックのトグルと同じ状態を使う） |
| タワーを右クリックで売却 | **タワーを選択すると、そのそばに `SELL (+n)` ボタンを出す**。長押しでの売却は誤操作が戻せないので使わない |
| 空き地を右クリック／`Esc` で選択解除 | 画面右下の `Cancel` ボタン（選択中だけ出す）。空き地のタップでも解除 |
| `Space` / `Enter` で Wave Start、`P`、`F` | 既存の HUD ボタン（Wave Start・PAUSE・倍速）で足りる |
| `Esc` でポーズ | 既存の `MENU` ボタンで足りる |
| 報酬の `1`〜`3` | カードのタップ（既存） |
| カメラ操作は無い | 2 本指のピンチで拡大（フィットの 1〜3 倍程度）、2 本指で移動。最小倍率まで縮めるとフィットに戻る。1 本指は配置・選択に使うのでパンには使わない |
| CO-OP：`F` 承認／`G` 拒否 | Union 承認のバナーに `APPROVE` / `REJECT` ボタンを付ける |
| CO-OP：`T` Transfer | CO-OP HUD に `TRANSFER` ボタン |
| CO-OP：Defense 中の `1` / `2` で能力（カーソル位置が対象） | 能力バーをタップすると対象選択の状態になり、フィールドをタップした位置で発動。`Cancel` で取り消す |
| CO-OP：相手カーソルの表示 | タッチの側は最後に触れた位置を送り、指を離して約 1.5 秒で相手の画面から消す |

#### やること
- 入力：Pointer Events 化、TouchGesture（タップ・ピンチ・2 本指移動の判定）、2 本目の指が乗ったら 1 本目の操作を取り消す、UI の上で始めた指はワールドを動かさない。`?touch=1`（マウスを 1 本の指として扱う。10th と同じ）
- カメラ：`render/camera.ts` に拡大率と中心のずれを持たせ、描画と `input/mapping.ts` の座標変換を同じカメラで行う。フィールドの外へ出すぎないよう制限する。リサイズ・向きの変更ではフィットに戻す
- **UI scale**：ポーズメニューに 0.8 / 1 / 1.25 / 1.5 / 1.75 / 2 の切り替えを置き、localStorage に保存（既定はスマホ・タブレット 1.5、PC 1）。今の HUD は `--u = sqrt(W/1920 × H/1080)` と `--bar-h` を使い、カメラのフィット（`hudBarPx`）も同じ値を使っている。**UI scale を掛けるときは `hudBarPx` にも同じ倍率を掛け、HUD と盤面がずれないようにする**
- 下バー：カード 6 枚 + 倍速・PAUSE・MENU が、844×390・UI scale 1.5 で押せる大きさ（目安 40px 以上）で並ぶか確かめ、入らなければカードのラベル（`Tower (Cost: 2)`）をアイコン + 数字だけに縮める。タッチ端末ではキー表記（`[1]` など）を出さない
- SafeArea：`env(safe-area-inset-*)` の分だけ HUD を内側に置き、カメラの余白にも足す
- `index.html`：viewport に `viewport-fit=cover`、`maximum-scale=1, user-scalable=no`。canvas に `touch-action: none`。長押しメニュー・文字選択・`gesturestart` を抑止する
- 縦持ちは "Rotate your device" を出す。シングルでは表示中は時間を止める（`session.blocked`）。CO-OP は止められないので案内だけ出す
- ポーズメニューに Fullscreen（使える環境だけ。iPhone の Safari には無い）。可能なら横向きに固定する
- **バックグラウンドに回ったとき**：`visibilitychange`（hidden）でシングルは一時停止する。セーブは Unity 版と同じく Setup 中だけなので、hidden になったのが Setup 中なら保存する。Defense 中にタブを閉じられた場合の進行は残らない（Unity 版と同じ。変える場合は別途決める）。CO-OP では、スマホでアプリを切り替えると WebSocket が切れることがあり、ホスト側なら試合が終わる。P8 では再接続は作らず、仕様書に既知の制約として書く
- チュートリアル：タッチ端末では、配置・売却・射程の 3 ページをタッチ用の文言に差し替える（英語。PC の文言はそのまま）
- 性能：`?fps` で fps を表示する。森の縁（CPU 近似）を含む描画を、CPU を 4 倍遅くした headless Edge で測り spec.md に書く。実機の値はユーザーに依頼する
- ポータル：`game-portal/public/index.html` の Tower Defense のカードのタグに「スマホ対応」を足す（10th のカードと同じ書き方に合わせる）
- テスト：10th の TouchGestureTests・SafeAreaTests 相当を移し、配置（離したときに確定・2 本目の指で取り消し）・選択と SELL・ピンチの拡大率の制限・UI scale とカメラの一致を追加する

#### 完了条件
- `npm run typecheck`・`npm test`・`npm run build` が通り、`web/Docs/spec.md` にタッチとスマホの章を追加していること
- headless Edge をスマホ相当（844×390、タッチ）にして CDP でタッチイベントを送り、シングルの 1 Wave（カード選択 → 配置 → SELL → Wave Start → 報酬選択）、ピンチ・移動、ポーズメニューと UI scale、縦持ちの案内、チュートリアルを確認する。CO-OP は PC とスマホ相当の 2 つで、承認・Transfer・能力の発動・相手カーソルを確認する。PC 側は P2〜P6 の確認をやり直して壊れていないこと
- **実機（iOS Safari / Android Chrome）の確認はユーザーに依頼する**（このセッションでは実機を操作できない）。本番 URL（https://tower-defense.media-log-cloudflare.workers.dev）が既にあるので、デプロイすれば実機で開ける。デプロイ前に試す場合は `npm run preview -- --host` で同じ LAN から開く
- デプロイ・ポータルの再デプロイ・コミットは、実行前にユーザーに確認する

## 5. リスクと対策

| リスク | 対策 |
|---|---|
| 移植ミスでバランスが変わる | 数値は YAML から機械的に抜き出す。ロジックはファイル単位で対応表に沿って移し、各関数に元の C# の関数名をコメントで残す |
| Unity のコルーチンや `Time.deltaTime` に依存した挙動 | タイマーを state に持たせ、固定ステップで進める。待ち時間はすべて秒数のカウンタにする |
| Unity版を今後も更新すると差が開く | Unity版を変えるときは `web/Docs/spec.md` の「Unity版との差分」に記録し、ブラウザ版に反映するかどうかをその都度決める |
| DO の無料枠 | 10Hz・2人で1ルームあたり約1,800リクエスト/時（WebSocketのメッセージ20通で1件）。個人公開の規模なら1日10万件の無料枠に収まる |
