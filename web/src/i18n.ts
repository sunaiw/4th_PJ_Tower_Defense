// UI language (English / Japanese). The game core, the wire protocol and the worker stay English: rejection reasons, toast
// texts, reward titles and the like are English strings there (also what tests assert on). The UI translates them at display
// time with `tm()`, which looks the English text up in the `msg.*` entries below. Everything else uses `t(key, params)`.
// `ja` is typed `Record<keyof typeof en, string>`, so a missing translation fails `tsc`.
// Language choice: localStorage "td.lang" > navigator.language (ja*) > English. Tests / non-browser runs default to English
// because nothing calls `initLang()` there.

export type Lang = "en" | "ja";
export const LANG_STORAGE_KEY = "td.lang";

const en = {
  // ---- title / confirm / pause / game over
  "ui.logo": "TOWER DEFENSE",
  "ui.continue": "CONTINUE",
  "ui.start": "START",
  "ui.coop": "CO-OP",
  "ui.confirmOverwrite": "Starting a new game will overwrite your saved game.\nContinue?",
  "ui.startNewGame": "START NEW GAME",
  "ui.cancel": "CANCEL",
  "ui.langButton": "English / 日本語",
  "ui.langButtonTitle": "Change language",
  "ui.paused": "PAUSED",
  "ui.resume": "RESUME",
  "ui.save": "SAVE",
  "ui.saveAndTitle": "SAVE & TITLE",
  "ui.title": "TITLE",
  "ui.leaveMatch": "LEAVE MATCH",
  "ui.hintCoopPause": "The match keeps running while this menu is open.",
  "ui.hintSaveSetup": "Save is available during the Setup phase.",
  "ui.gameOver": "GAME OVER",
  "ui.reachedWave": "Reached Wave {n}",
  "ui.retry": "RETRY",
  "ui.next": "Next",
  "ui.close": "Close",
  // ---- reward screen
  "ui.yourPick": "YOUR PICK",
  "ui.isChoosing": "{name} IS CHOOSING...",
  "ui.player1": "PLAYER 1 (BLUE)",
  "ui.player2": "PLAYER 2 (ORANGE)",
  "ui.player1Host": "PLAYER 1 (BLUE) - HOST",
  "ui.contribution": "WAVE {n} CONTRIBUTION",
  "ui.kills": "Kills",
  "ui.damage": "Damage",
  "ui.rescues": "Rescues",
  // ---- HUD
  "hud.wave": "WAVE: {n}",
  "hud.life": "LIFE: {a}/{b}",
  "hud.cost": "COST: {a}/{b}",
  "hud.phase": "PHASE: {name}",
  "hud.phase.setup": "SETUP",
  "hud.phase.defense": "DEFENSE",
  "hud.phase.reward": "REWARD",
  "hud.waveStart": "Wave Start",
  "hud.menu": "MENU",
  "hud.menuTitle": "Menu (Esc)",
  "hud.speedTitle": "Game speed (F)",
  "hud.pauseTitle": "Pause (P)",
  "hud.pause": "PAUSE",
  "hud.play": "PLAY",
  "hud.cardLocked": "{name} (W{n})",
  "hud.cardLeft": "{name} ({n} Left)",
  "hud.cardMax": "{name} (Max)",
  "hud.cardCost": "{name} (Cost: {n})",
  "hud.chip": "{name}: {n}",
  // ---- CO-OP HUD
  "coop.blue": "BLUE",
  "coop.orange": "ORANGE",
  "coop.strip": "YOU: PLAYER {n} ({color})   PERSONAL {personal}   UNION {union}/{cap}   PARTNER {partner}   TRANSFER (T) {left} left",
  "coop.abilityCd": "[{slot}] {name} {cd}s",
  "coop.abilityReady": "[{slot}] {name} READY",
  "coop.comboReady": "SYNC COMBO READY!",
  "coop.comboBanner": "SYNC COMBO: {name}",
  "coop.outpostDown": "{who} OUTPOST DOWN - RESCUE IT! {left}s",
  "coop.siege": "SIEGE INBOUND - {who} OUTPOST #{n}",
  "coop.offlineOne": "{n} {who} TOWER OFFLINE",
  "coop.offlineMany": "{n} {who} TOWERS OFFLINE",
  "coop.unionWaiting": "WAITING FOR PARTNER TO APPROVE UNION TOWER... {n}s",
  "coop.unionRequest": "{who} REQUESTS A UNION TOWER - APPROVE (F) / DENY (G) - {n}s",
  "coop.stripTouch": "YOU: PLAYER {n} ({color})   PERSONAL {personal}   UNION {union}/{cap}   PARTNER {partner}   TRANSFERS LEFT {left}",
  "coop.abilityCdTouch": "{name} {cd}s",
  "coop.abilityReadyTouch": "{name} READY",
  "coop.unionRequestTouch": "{who} REQUESTS A UNION TOWER - {n}s",
  "touch.approve": "APPROVE",
  "touch.reject": "REJECT",
  "touch.transfer": "TRANSFER",
  "touch.sell": "SELL (+{n})",
  "touch.targetHint": "TAP THE FIELD TO USE {name}",
  "ui.uiScale": "UI SCALE",
  "ui.fullscreen": "FULLSCREEN",
  "ui.exitFullscreen": "EXIT FULLSCREEN",
  "ui.rotate": "Rotate your device",
  "ui.rotateSub": "Turn your phone sideways to play.",
  "ui.rotateSubCoop": "The match keeps running while you rotate.",
  "tut.setup.1.touch": "Placing a Tower: Tap a card in the bottom bar, then touch the map. A preview appears above your finger — slide to adjust it and lift your finger to place. Touching with a second finger, or lifting over the bars, cancels. You need enough COST to place it. Placement is also rejected if the spot is out of outpost supply range or if it would block the enemy path — the reason appears at the top right of the screen.",
  "tut.setup.2.touch": "Removing a Tower: During the Setup phase, tap a tower to select it, then tap the SELL button next to it to remove it and refund its cost. Only towers placed in the current wave can be removed — Outposts are exempt from that rule.",
  "tut.setup.3.touch": "Tap a tower (or the Core) to show its attack range circle and HP. Tap empty ground or the Cancel button to clear it. Pinch to zoom the map and drag with two fingers to move it.",
  "tut.defense.1.touch": "Tap a Tower or the Core to see its HP. Enemies show an HP bar once they are damaged. Use this to track the battle.",
  // ---- lobby
  "lobby.title": "CO-OP",
  "lobby.create": "CREATE ROOM",
  "lobby.join": "JOIN ROOM",
  "lobby.codePlaceholder": "CODE",
  "lobby.or": "or enter a code",
  "lobby.chooseAbilities": "CHOOSE 2 ABILITIES",
  "lobby.cooldown": "Cooldown {n}s",
  "lobby.ready": "READY",
  "lobby.readyCancel": "READY (click to cancel)",
  "lobby.start": "START",
  "lobby.startWaiting": "START (waiting for READY)",
  "lobby.back": "BACK",
  "lobby.ended": "MATCH ENDED",
  "lobby.connecting": "Connecting...",
  "lobby.roomCode": "ROOM CODE: {code}",
  "lobby.youAre": "You are {me}",
  "lobby.peerConnected": "{other}: CONNECTED",
  "lobby.peerReady": "{other}: CONNECTED - READY",
  "lobby.peerWaiting": "{other}: WAITING FOR A PLAYER...",
  "lobby.slot": "SLOT {n}",
  "lobby.desc.overcharge": "Target tower: fire rate x2 for {s}s",
  "lobby.desc.fieldRepair": "Heal towers within {r} for {p}% max HP",
  "lobby.desc.freezeZone": "Slow enemies within {r} by {p}% for {s}s",
  "lobby.desc.tauntBeacon": "Pull enemies within {r} for {s}s",
  // ---- tutorial
  "tut.setup.0": "The top bar shows WAVE (current wave number), PHASE (current phase), and COST (points available for placing towers).\nThe bottom bar shows cards for placing towers, outposts, and more.",
  "tut.setup.1": "Placing a Tower: Click a card in the bottom bar (or press 1-6), then left-click the map to place it. You need enough COST to place it. Placement is also rejected if the spot is out of outpost supply range or if it would block the enemy path — the reason appears at the top right of the screen.",
  "tut.setup.2": "Removing a Tower: During the Setup phase, right-click a tower to remove it and refund its cost. Only towers placed in the current wave can be removed — Outposts are exempt from that rule.",
  "tut.setup.3": "Left-click a tower to toggle its attack range circle on/off. The display resets whenever the phase changes. During the Defense phase, simply hover over a tower to see its range.",
  "tut.setup.4": "The Outpost is your supply hub. It costs nothing and never attacks, but you can only place 3 per wave.\nOnce you have an Outpost, every other tower must be placed inside a supply zone. While a card is selected, the valid area is highlighted in green.",
  "tut.setup.5": "A tower connected to an Outpost relays supply to the next one, so the network can extend up to 2 towers away from an Outpost. Beyond that, no more relaying — you need a new Outpost.",
  "tut.setup.6": "Outposts have HP and can be destroyed. Normal enemies target them only as a last resort, but the yellow BarricadeBuster (Wave 4+) attacks only Outposts, destroying any nearby one in a single shot.\nEvery tower recovers 50% of its max HP at the start of each Setup phase.",
  "tut.setup.7": "If a tower is cut off from the supply network, it blinks for 3 seconds and then goes Offline — grayed out, it stops attacking and healing, but still stands as an obstacle and a target.\nPlace an Outpost nearby to reconnect it and bring it back online instantly.",
  "tut.setup.8": "The Core on the right edge of the map is your base — if its HP reaches 0, it's game over. Enemies appear from the EnemySpawners on the left edge and march toward the Core.",
  "tut.setup.9": "Once you're ready, press the button on screen to start the wave.",
  "tut.defense.0": "The Defense phase has begun. Defeat all enemies (or wait until no more spawn and none remain) to clear the wave. Watch out — if the Core's life reaches 0, it's game over.",
  "tut.defense.1": "Hover over a Tower or Enemy to see its HP displayed above it. Use this to track the battle.",
  "tut.defense.2": "During the Defense phase only Outpost cards can be used — every other card is dimmed. Use them to repair a broken supply network on the spot, but you can't place one on a cell where an enemy is standing.",
  "tut.reward.0": "After clearing a wave, choose 1 of 3 rewards. One option is always a Core repair. Tower upgrades can be picked multiple times, stacking their effect further. Acquired rewards are shown in the bottom-right of the screen with their count.",
  "tut.wave2.0": "Tower upgrades you acquired keep their effect for the rest of the game, while Core Shield lasts only for the next wave. Check the bottom-right indicators anytime to see which rewards you have and how many.",
  // ---- game-text messages. The English text is what the core / protocol produce; `{x}` parts are captured by tm().
  "msg.loadoutSetupOnly": "Loadout can only be changed during the Setup phase",
  "msg.abilitiesDisabled": "Operator abilities are disabled",
  "msg.abilityDefenseOnly": "Abilities can only be used during the Defense phase",
  "msg.onCooldown": "{ability} is on cooldown ({n}s)",
  "msg.overchargeNoTower": "Overcharge: no tower under cursor",
  "msg.unknownPlayer": "Unknown player",
  "msg.gameOver": "Game over",
  "msg.waveSetupOnly": "Wave can only be started during the Setup phase",
  "msg.notRewardPhase": "Not in the Reward phase",
  "msg.transferSetupOnly": "Transfer is only available during the Setup phase",
  "msg.noTransfersLeft": "No transfers left this wave",
  "msg.noCostToTransfer": "No cost to transfer",
  "msg.unionSent": "Union request sent. Waiting for approval...",
  "msg.unionDenied": "Union request denied",
  "msg.noUnionPending": "No union request is pending",
  "msg.ownRequest": "You cannot approve your own request",
  "msg.noUnionPower": "Not enough Union Power",
  "msg.unionTimeout": "Union request timed out",
  "msg.noReward": "No reward is being offered",
  "msg.notYourTurn": "It's not your turn to pick",
  "msg.badRewardIndex": "Invalid reward index",
  "msg.noDefinition": "No definition for {tower}",
  "msg.wrongPhase": "Cannot place {tower} during {phase} phase.",
  "msg.beforeWave": "Cannot place {tower} before Wave {n}!",
  "msg.unionPending": "A union request is already pending",
  "msg.placementLimit": "Placement limit ({n}) reached for {tower} in this setup phase!",
  "msg.notEnoughCost": "Not enough cost to place this item!",
  "msg.towerNotFound": "Tower not found",
  "msg.sellSetupOnly": "Towers can only be sold during the Setup phase",
  "msg.notYourTower": "Not your tower",
  "msg.noRefund": "Cannot refund tower placed in previous waves.",
  "msg.terrain": "Cannot place here",
  "msg.enemyOccupied": "An enemy is standing here",
  "msg.outOfSupply": "Out of outpost supply range",
  "msg.pathBlocked": "This would block the path to the core",
  "msg.itemNotAvailable": "This item is not available now",
  "msg.notAvailable": "Not available now",
  "msg.placementNotAllowed": "Placement not allowed now",
  "msg.hostOnly": "Only the host can do that",
  "msg.saved": "SAVED",
  "msg.saveFailed": "SAVE FAILED",
  "msg.noSave": "No saved game found.",
  "msg.badSave": "The save data is damaged and could not be loaded.",
  "msg.createFailed": "Could not create a room",
  "msg.enterCode": "Enter the 6-character room code",
  "msg.versionMismatch": "Version mismatch: reload the page",
  "msg.partnerLeft": "Your partner disconnected. The match is over.",
  "msg.connectionLost": "Connection lost. The match is over.",
  "msg.disconnected": "Disconnected from the room.",
  "msg.hostLeft": "The host left the match.",
  "msg.badCode": "Bad room code",
  "msg.roomNotFound": "Room not found",
  "msg.roomFull": "Room is full",
  "msg.tooLarge": "Message too large",
  // names (tower display names / C# enum names used in messages, abilities, combos, rewards)
  "msg.name.Tower": "Tower",
  "msg.name.Normal": "Normal",
  "msg.name.Healer": "Healer",
  "msg.name.Barricade": "Barricade",
  "msg.name.Outpost": "Outpost",
  "msg.name.Tank": "Tank",
  "msg.name.Splash": "Splash",
  "msg.name.Frost": "Frost",
  "msg.phase.Setup": "Setup",
  "msg.phase.Defense": "Defense",
  "msg.phase.Reward": "Reward",
  "msg.phase.GameOver": "GameOver",
  "msg.ability.Overcharge": "Overcharge",
  "msg.ability.FieldRepair": "Field Repair",
  "msg.ability.FreezeZone": "Freeze Zone",
  "msg.ability.TauntBeacon": "Taunt Beacon",
  "msg.combo.FullBurst": "Full Burst",
  "msg.combo.DeepFreeze": "Deep Freeze",
  "msg.combo.FullRestore": "Full Restore",
  "msg.combo.Shatter": "Shatter",
  "msg.combo.FocusFire": "Focus Fire",
  "msg.combo.Reinforce": "Reinforce",
  "msg.reward.RepairCore": "Repair Core",
  "msg.reward.EmergencyRepair": "Emergency Repair",
  "msg.reward.FortifyCore": "Fortify Core",
  "msg.reward.DamageUp": "Damage UP",
  "msg.reward.SpeedUp": "Speed UP",
  "msg.reward.RangeUp": "Range UP",
  "msg.reward.HpUp": "HP UP",
  "msg.reward.ArmorUp": "Armor UP",
  "msg.reward.FrostAction": "Frost Action",
  "msg.reward.PiercingShot": "Piercing Shot",
  "msg.reward.CoreShield": "Core Shield",
  "msg.rewardDesc.Repair2": "Repair +2 Core HP",
  "msg.rewardDesc.Repair3": "Repair +3 Core HP",
  "msg.rewardDesc.Fortify": "Core Max HP +1",
  "msg.rewardDesc.Damage": "All Tower ATK +10% per stack",
  "msg.rewardDesc.Speed": "All Tower ATK Speed +10% per stack",
  "msg.rewardDesc.Range": "All Tower Range +10% per stack",
  "msg.rewardDesc.Hp": "All Tower Max HP +15% per stack (Compound)",
  "msg.rewardDesc.Armor": "All Tower Armor +5% per stack (max {n}%)",
  "msg.rewardDesc.Frost": "Attacks slow enemy move & attack speed by 15% for 1s (stacks)",
  "msg.rewardDesc.Piercing": "Attacks pierce to hit 1 nearby enemy (50% DMG, +10%/stack)",
  "msg.rewardDesc.Shield": "Next wave: block 1 hit to the Core completely",
};

export type Key = keyof typeof en;
type Dict = Record<Key, string>;

const ja: Dict = {
  "ui.logo": "タワーディフェンス",
  "ui.continue": "つづきから",
  "ui.start": "はじめる",
  "ui.coop": "協力プレイ",
  "ui.confirmOverwrite": "新しく始めると、セーブデータが上書きされます。\nよろしいですか？",
  "ui.startNewGame": "新しく始める",
  "ui.cancel": "キャンセル",
  "ui.langButton": "English / 日本語",
  "ui.langButtonTitle": "言語を切り替え",
  "ui.paused": "ポーズ",
  "ui.resume": "再開",
  "ui.save": "セーブ",
  "ui.saveAndTitle": "セーブ＆タイトル",
  "ui.title": "タイトル",
  "ui.leaveMatch": "対戦を退出",
  "ui.hintCoopPause": "メニューを開いている間もゲームは進行します。",
  "ui.hintSaveSetup": "セーブは準備フェーズ中のみ可能です。",
  "ui.gameOver": "ゲームオーバー",
  "ui.reachedWave": "ウェーブ{n}に到達",
  "ui.retry": "リトライ",
  "ui.next": "次へ",
  "ui.close": "閉じる",
  "ui.yourPick": "あなたの番です",
  "ui.isChoosing": "{name}が選択中...",
  "ui.player1": "プレイヤー1（青）",
  "ui.player2": "プレイヤー2（橙）",
  "ui.player1Host": "プレイヤー1（青）- ホスト",
  "ui.contribution": "ウェーブ{n} 貢献度",
  "ui.kills": "撃破",
  "ui.damage": "ダメージ",
  "ui.rescues": "救援",
  "hud.wave": "ウェーブ: {n}",
  "hud.life": "ライフ: {a}/{b}",
  "hud.cost": "コスト: {a}/{b}",
  "hud.phase": "フェーズ: {name}",
  "hud.phase.setup": "準備",
  "hud.phase.defense": "防衛",
  "hud.phase.reward": "報酬",
  "hud.waveStart": "ウェーブ開始",
  "hud.menu": "メニュー",
  "hud.menuTitle": "メニュー (Esc)",
  "hud.speedTitle": "ゲーム速度 (F)",
  "hud.pauseTitle": "一時停止 (P)",
  "hud.pause": "一時停止",
  "hud.play": "再開",
  "hud.cardLocked": "{name} (W{n})",
  "hud.cardLeft": "{name} (残り{n})",
  "hud.cardMax": "{name} (上限)",
  "hud.cardCost": "{name} (コスト: {n})",
  "hud.chip": "{name}: {n}",
  "coop.blue": "青",
  "coop.orange": "橙",
  "coop.strip": "あなた: プレイヤー{n}（{color}）   個人 {personal}   ユニオン {union}/{cap}   相棒 {partner}   送金 (T) 残り{left}",
  "coop.abilityCd": "[{slot}] {name} {cd}秒",
  "coop.abilityReady": "[{slot}] {name} 使用可",
  "coop.comboReady": "シンクコンボ発動可能！",
  "coop.comboBanner": "シンクコンボ: {name}",
  "coop.outpostDown": "{who}のアウトポスト破壊 - 救援せよ！ {left}秒",
  "coop.siege": "攻城兵接近 - {who}のアウトポスト #{n}",
  "coop.offlineOne": "{who}のタワー{n}基がオフライン",
  "coop.offlineMany": "{who}のタワー{n}基がオフライン",
  "coop.unionWaiting": "相棒のユニオンタワー承認を待っています... {n}秒",
  "coop.unionRequest": "{who}がユニオンタワーを要求 - 承認 (F) / 拒否 (G) - {n}秒",
  "coop.stripTouch": "あなた: プレイヤー{n}（{color}）   個人 {personal}   ユニオン {union}/{cap}   相棒 {partner}   送金 残り{left}",
  "coop.abilityCdTouch": "{name} {cd}秒",
  "coop.abilityReadyTouch": "{name} 使用可",
  "coop.unionRequestTouch": "{who}がユニオンタワーを要求 - {n}秒",
  "touch.approve": "承認",
  "touch.reject": "拒否",
  "touch.transfer": "送金",
  "touch.sell": "売却 (+{n})",
  "touch.targetHint": "フィールドをタップして{name}を使用",
  "ui.uiScale": "UI倍率",
  "ui.fullscreen": "全画面",
  "ui.exitFullscreen": "全画面を終了",
  "ui.rotate": "端末を横向きにしてください",
  "ui.rotateSub": "横向きにしてプレイしてください。",
  "ui.rotateSubCoop": "回転中も対戦は進行しています。",
  "tut.setup.1.touch": "タワーの配置: 下部バーのカードをタップしてから、マップに触れます。指の少し上に配置プレビューが出るので、指をスライドして位置を合わせ、指を離すと配置します。2本目の指で触れるか、バーの上で指を離すと取り消されます。配置にはコストが必要です。アウトポストの補給範囲の外や、敵の進路を塞いでしまう場所には置けません。その理由は画面右上に表示されます。",
  "tut.setup.2.touch": "タワーの撤去: 準備フェーズ中にタワーをタップして選び、そばに出る売却ボタンをタップすると、撤去してコストが戻ります。撤去できるのは現在のウェーブで配置したタワーだけです（アウトポストは例外です）。",
  "tut.setup.3.touch": "タワー（またはコア）をタップすると、攻撃範囲の円とHPが表示されます。何もない地面かキャンセルボタンをタップすると消えます。ピンチでマップを拡大し、2本指のドラッグで移動できます。",
  "tut.defense.1.touch": "タワーやコアをタップするとHPが表示されます。敵はダメージを受けるとHPバーが表示されます。戦況の確認に役立ててください。",
  "lobby.title": "協力プレイ",
  "lobby.create": "ルーム作成",
  "lobby.join": "ルーム参加",
  "lobby.codePlaceholder": "コード",
  "lobby.or": "またはコードを入力",
  "lobby.chooseAbilities": "アビリティを2つ選択",
  "lobby.cooldown": "クールダウン {n}秒",
  "lobby.ready": "準備OK",
  "lobby.readyCancel": "準備OK（クリックで解除）",
  "lobby.start": "開始",
  "lobby.startWaiting": "開始（相手の準備待ち）",
  "lobby.back": "戻る",
  "lobby.ended": "対戦終了",
  "lobby.connecting": "接続中...",
  "lobby.roomCode": "ルームコード: {code}",
  "lobby.youAre": "あなたは{me}です",
  "lobby.peerConnected": "{other}: 接続済み",
  "lobby.peerReady": "{other}: 接続済み - 準備OK",
  "lobby.peerWaiting": "{other}: プレイヤーを待っています...",
  "lobby.slot": "スロット{n}",
  "lobby.desc.overcharge": "対象タワーの攻撃速度が{s}秒間2倍",
  "lobby.desc.fieldRepair": "範囲{r}内のタワーを最大HPの{p}%回復",
  "lobby.desc.freezeZone": "範囲{r}内の敵を{s}秒間{p}%減速",
  "lobby.desc.tauntBeacon": "範囲{r}内の敵を{s}秒間引き寄せる",
  "tut.setup.0": "上部バーには、ウェーブ（現在のウェーブ数）、フェーズ（現在のフェーズ）、コスト（タワーの配置に使えるポイント）が表示されます。\n下部バーには、タワーやアウトポストなどを配置するためのカードが並びます。",
  "tut.setup.1": "タワーの配置: 下部バーのカードをクリック（または 1〜6 キー）してから、マップを左クリックして配置します。配置にはコストが必要です。アウトポストの補給範囲の外や、敵の進路を塞いでしまう場所には置けません。その理由は画面右上に表示されます。",
  "tut.setup.2": "タワーの撤去: 準備フェーズ中にタワーを右クリックすると、撤去してコストが戻ります。撤去できるのは現在のウェーブで配置したタワーだけです（アウトポストは例外です）。",
  "tut.setup.3": "タワーを左クリックすると、攻撃範囲の円を表示／非表示できます。表示はフェーズが変わるたびにリセットされます。防衛フェーズ中は、タワーにカーソルを合わせるだけで範囲が見られます。",
  "tut.setup.4": "アウトポストは補給の拠点です。コストはかからず攻撃もしませんが、1ウェーブにつき3つまでしか置けません。\nアウトポストを置いたら、ほかのタワーはすべて補給範囲の中に置く必要があります。カードを選んでいる間は、置ける範囲が緑色で強調されます。",
  "tut.setup.5": "アウトポストにつながったタワーは、次のタワーへ補給を中継します。そのため補給網はアウトポストから最大2基先まで広げられます。それより先は中継されないので、新しいアウトポストが必要です。",
  "tut.setup.6": "アウトポストにはHPがあり、壊されることがあります。通常の敵がアウトポストを狙うのは最後の手段ですが、黄色いバリケードバスター（ウェーブ4以降）はアウトポストだけを攻撃し、近くのアウトポストを一撃で破壊します。\nすべてのタワーは、準備フェーズが始まるたびに最大HPの50%を回復します。",
  "tut.setup.7": "補給網から切り離されたタワーは3秒間点滅したあと、オフラインになります。灰色になり、攻撃も回復もしなくなりますが、障害物として残り、敵の標的にもなります。\n近くにアウトポストを置いて再接続すれば、すぐにオンラインへ復帰します。",
  "tut.setup.8": "マップ右端のコアが、あなたの拠点です。HPが0になるとゲームオーバーです。敵はマップ左端の敵スポナーから出現し、コアへ向かって進軍します。",
  "tut.setup.9": "準備ができたら、画面のボタンを押してウェーブを開始しましょう。",
  "tut.defense.0": "防衛フェーズが始まりました。敵をすべて倒す（または、もう出現せず残りもいない状態にする）とウェーブクリアです。コアのライフが0になるとゲームオーバーなので注意しましょう。",
  "tut.defense.1": "タワーや敵にカーソルを合わせると、頭上にHPが表示されます。戦況の確認に役立ててください。",
  "tut.defense.2": "防衛フェーズ中に使えるのはアウトポストのカードだけで、ほかのカードは暗くなります。切れてしまった補給網をその場で直すのに使えますが、敵のいるマスには置けません。",
  "tut.reward.0": "ウェーブをクリアすると、3つの報酬から1つを選びます。選択肢のうち1つは必ずコアの修復です。タワー強化は何度でも選べて、効果が重なっていきます。獲得した報酬は、画面右下に個数つきで表示されます。",
  "tut.wave2.0": "獲得したタワー強化の効果はゲーム終了まで続きますが、コアシールドは次のウェーブにしか効きません。右下の表示で、持っている報酬とその個数をいつでも確認できます。",
  "msg.loadoutSetupOnly": "アビリティの変更は準備フェーズ中のみ可能です",
  "msg.abilitiesDisabled": "オペレーターアビリティは無効です",
  "msg.abilityDefenseOnly": "アビリティは防衛フェーズ中のみ使用できます",
  "msg.onCooldown": "{ability}はクールダウン中です（{n}秒）",
  "msg.overchargeNoTower": "オーバーチャージ: カーソルの下にタワーがありません",
  "msg.unknownPlayer": "不明なプレイヤーです",
  "msg.gameOver": "ゲームオーバーです",
  "msg.waveSetupOnly": "ウェーブ開始は準備フェーズ中のみ可能です",
  "msg.notRewardPhase": "報酬フェーズではありません",
  "msg.transferSetupOnly": "送金は準備フェーズ中のみ可能です",
  "msg.noTransfersLeft": "このウェーブはもう送金できません",
  "msg.noCostToTransfer": "送金できるコストがありません",
  "msg.unionSent": "ユニオン要求を送信しました。承認を待っています...",
  "msg.unionDenied": "ユニオン要求が拒否されました",
  "msg.noUnionPending": "保留中のユニオン要求はありません",
  "msg.ownRequest": "自分の要求は承認できません",
  "msg.noUnionPower": "ユニオンパワーが足りません",
  "msg.unionTimeout": "ユニオン要求がタイムアウトしました",
  "msg.noReward": "提示されている報酬はありません",
  "msg.notYourTurn": "あなたの選択順ではありません",
  "msg.badRewardIndex": "報酬の番号が正しくありません",
  "msg.noDefinition": "{tower}の定義がありません",
  "msg.wrongPhase": "{phase}フェーズ中は{tower}を配置できません。",
  "msg.beforeWave": "{tower}はウェーブ{n}から配置できます！",
  "msg.unionPending": "ユニオン要求がすでに保留中です",
  "msg.placementLimit": "この準備フェーズで置ける{tower}の上限（{n}）に達しました！",
  "msg.notEnoughCost": "コストが足りません！",
  "msg.towerNotFound": "タワーが見つかりません",
  "msg.sellSetupOnly": "タワーの撤去は準備フェーズ中のみ可能です",
  "msg.notYourTower": "あなたのタワーではありません",
  "msg.noRefund": "以前のウェーブで配置したタワーは払い戻せません。",
  "msg.terrain": "ここには置けません",
  "msg.enemyOccupied": "敵がいるため置けません",
  "msg.outOfSupply": "アウトポストの補給範囲外です",
  "msg.pathBlocked": "コアへの進路を塞いでしまいます",
  "msg.itemNotAvailable": "このアイテムは今は使えません",
  "msg.notAvailable": "今は使えません",
  "msg.placementNotAllowed": "今は配置できません",
  "msg.hostOnly": "ホストだけが実行できます",
  "msg.saved": "セーブしました",
  "msg.saveFailed": "セーブ失敗",
  "msg.noSave": "セーブデータがありません。",
  "msg.badSave": "セーブデータが破損していて読み込めませんでした。",
  "msg.createFailed": "ルームを作成できませんでした",
  "msg.enterCode": "6文字のルームコードを入力してください",
  "msg.versionMismatch": "バージョンが一致しません。ページを再読み込みしてください",
  "msg.partnerLeft": "相手との接続が切れました。対戦を終了します。",
  "msg.connectionLost": "接続が切れました。対戦を終了します。",
  "msg.disconnected": "ルームから切断されました。",
  "msg.hostLeft": "ホストが対戦から退出しました。",
  "msg.badCode": "ルームコードが正しくありません",
  "msg.roomNotFound": "ルームが見つかりません",
  "msg.roomFull": "ルームが満員です",
  "msg.tooLarge": "メッセージが大きすぎます",
  "msg.name.Tower": "タワー",
  "msg.name.Normal": "通常タワー",
  "msg.name.Healer": "ヒーラー",
  "msg.name.Barricade": "アウトポスト",
  "msg.name.Outpost": "アウトポスト",
  "msg.name.Tank": "タンク",
  "msg.name.Splash": "スプラッシュ",
  "msg.name.Frost": "フロスト",
  "msg.phase.Setup": "準備",
  "msg.phase.Defense": "防衛",
  "msg.phase.Reward": "報酬",
  "msg.phase.GameOver": "ゲームオーバー",
  "msg.ability.Overcharge": "オーバーチャージ",
  "msg.ability.FieldRepair": "フィールド修復",
  "msg.ability.FreezeZone": "フリーズゾーン",
  "msg.ability.TauntBeacon": "挑発ビーコン",
  "msg.combo.FullBurst": "フルバースト",
  "msg.combo.DeepFreeze": "ディープフリーズ",
  "msg.combo.FullRestore": "フルリストア",
  "msg.combo.Shatter": "粉砕",
  "msg.combo.FocusFire": "集中砲火",
  "msg.combo.Reinforce": "増強",
  "msg.reward.RepairCore": "コア修復",
  "msg.reward.EmergencyRepair": "緊急修復",
  "msg.reward.FortifyCore": "コア強化",
  "msg.reward.DamageUp": "攻撃力UP",
  "msg.reward.SpeedUp": "攻撃速度UP",
  "msg.reward.RangeUp": "射程UP",
  "msg.reward.HpUp": "最大HP UP",
  "msg.reward.ArmorUp": "アーマーUP",
  "msg.reward.FrostAction": "フロスト効果",
  "msg.reward.PiercingShot": "貫通弾",
  "msg.reward.CoreShield": "コアシールド",
  "msg.rewardDesc.Repair2": "コアHPを2回復",
  "msg.rewardDesc.Repair3": "コアHPを3回復",
  "msg.rewardDesc.Fortify": "コアの最大HP +1",
  "msg.rewardDesc.Damage": "全タワーの攻撃力 +10%（重ね掛け可）",
  "msg.rewardDesc.Speed": "全タワーの攻撃速度 +10%（重ね掛け可）",
  "msg.rewardDesc.Range": "全タワーの射程 +10%（重ね掛け可）",
  "msg.rewardDesc.Hp": "全タワーの最大HP +15%（複利・重ね掛け可）",
  "msg.rewardDesc.Armor": "全タワーのアーマー +5%（重ね掛け可・最大{n}%）",
  "msg.rewardDesc.Frost": "攻撃が敵の移動・攻撃速度を1秒間15%減速（重ね掛け可）",
  "msg.rewardDesc.Piercing": "攻撃が近くの敵1体にも貫通（ダメージ50%、重ねるごとに+10%）",
  "msg.rewardDesc.Shield": "次のウェーブ: コアへの攻撃を1回完全に防ぐ",
};

export const EN: Readonly<Dict> = en;
export const JA: Readonly<Dict> = ja;

// ---------------------------------------------------------------- language state
let current: Lang = "en";

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  current = l;
  if (typeof document !== "undefined") document.documentElement.lang = l;
}

/** Stored choice first, then the browser language (ja*), else English. Pure so it can be unit-tested. */
export function detectLang(stored: string | null | undefined, navigatorLanguage: string | null | undefined): Lang {
  if (stored === "en" || stored === "ja") return stored;
  return typeof navigatorLanguage === "string" && navigatorLanguage.toLowerCase().startsWith("ja") ? "ja" : "en";
}

function readStoredLang(): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(LANG_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

/** Called once at start-up by the browser entry point (tests never call it, so they stay English). */
export function initLang(): Lang {
  setLang(detectLang(readStoredLang(), typeof navigator !== "undefined" ? navigator.language : null));
  return current;
}

/** Title-screen language button: saves the choice and reloads (nothing is in progress on the title screen). */
export function switchLang(l: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, l);
  } catch {
    /* storage blocked: the choice only lasts until the reload */
  }
  setLang(l);
  location.reload();
}

// ---------------------------------------------------------------- lookup
export type Params = Readonly<Record<string, string | number>>;

function fill(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Text for `key` in the current language, with `{name}` placeholders replaced. */
export function t(key: Key, params?: Params): string {
  return fill((current === "ja" ? ja : en)[key], params);
}

// ---- tm(): translate an English game message (core reason / toast / event text) into the current language
interface Pattern {
  key: Key;
  re: RegExp;
  names: string[];
}
let exact: Map<string, Key> | null = null;
let exactLower: Map<string, Key> | null = null;
let patterns: Pattern[] | null = null;

function build(): void {
  exact = new Map();
  exactLower = new Map();
  patterns = [];
  for (const k of Object.keys(en) as Key[]) {
    if (!k.startsWith("msg.")) continue;
    const text = en[k];
    const names: string[] = [];
    const src = text
      .split(/(\{\w+\})/)
      .map((part) => {
        const m = /^\{(\w+)\}$/.exec(part);
        if (m) {
          names.push(m[1]!);
          return "(.+?)";
        }
        return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("");
    if (names.length === 0) {
      exact.set(text, k);
      exactLower.set(text.toLowerCase(), k);
    } else patterns.push({ key: k, re: new RegExp(`^${src}$`), names });
  }
}

/** Translates an English game message; unknown text (and everything in English mode) is returned unchanged. */
export function tm(message: string): string {
  if (current === "en") return message;
  if (!exact) build();
  const hit = exact!.get(message);
  if (hit) return t(hit);
  for (const p of patterns!) {
    const m = p.re.exec(message);
    if (!m) continue;
    const params: Record<string, string> = {};
    p.names.forEach((n, i) => {
      const v = m[i + 1]!;
      // tower / ability / phase names inside a message are English names too ("OVERCHARGE" is upper-cased by the core)
      params[n] = n === "tower" || n === "ability" || n === "phase" ? tmName(v) : v;
    });
    return t(p.key, params);
  }
  return message;
}

function tmName(name: string): string {
  const k = exact!.get(name) ?? exactLower!.get(name.toLowerCase());
  return k ? t(k) : name;
}

/** Upper-cases English labels (the HUD is in capitals); Japanese has no case. */
export function upper(s: string): string {
  return current === "en" ? s.toUpperCase() : s;
}
