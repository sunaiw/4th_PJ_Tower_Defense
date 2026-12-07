// CO-OP lobby screen (browser replacement for CoopConnectUI's IP connect + AbilityLoadoutUI): Create Room shows a code,
// Join Room takes one; peer status, 2-of-4 ability loadout, READY (client) / START (host). Also the "match ended" overlay.
import { ABILITY_COOLDOWN_SECONDS, ABILITY_EFFECTS, ABILITY_NAMES, OPERATOR_ABILITY_TYPES, type OperatorAbilityType } from "../core";
import type { Flow } from "../flow";
import type { CoopManager } from "../net/coop";
import { t, tm } from "../i18n";
import "./lobby.css";

/** OperatorAbilityManager.GetAbilityDescription (numbers derived from the same constants) */
export function abilityDescription(ty: OperatorAbilityType): string {
  const f = ABILITY_EFFECTS;
  switch (ty) {
    case 0:
      return t("lobby.desc.overcharge", { s: f.overchargeDurationSeconds });
    case 1:
      return t("lobby.desc.fieldRepair", { r: f.fieldRepairRadius.toFixed(1), p: Math.round(f.fieldRepairHealPercent * 100) });
    case 2:
      return t("lobby.desc.freezeZone", { r: f.freezeZoneRadius.toFixed(1), p: Math.round(f.freezeZoneSlowPercent * 100), s: f.freezeZoneSlowDurationSeconds });
    default:
      return t("lobby.desc.tauntBeacon", { r: f.tauntBeaconRadius.toFixed(1), s: f.tauntBeaconDurationSeconds });
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, id?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (id) e.id = id;
  return e;
}

export class LobbyView {
  readonly root = el("div", "lobby-root");
  private lobby = el("div", "lobby", "lobby");
  private ended = el("div", "coop-ended", "coop-ended");
  private endedMsg = el("div", "msg");
  private entry = el("div", "entry");
  private room = el("div", "room");
  private codeInput = el("input", "code-input", "lobby-code");
  private codeText = el("div", "code", "lobby-room-code");
  private seatText = el("div", "seat", "lobby-seat");
  private peerText = el("div", "peer", "lobby-peer");
  private msg = el("div", "msg", "lobby-msg");
  private cards: HTMLButtonElement[] = [];
  private readyBtn = el("button", "ui-btn", "lobby-ready");
  private startBtn = el("button", "ui-btn", "lobby-start");
  private picks: number[] = [];
  private sig = "";

  constructor(parent: HTMLElement, private flow: Flow, private coop: CoopManager) {
    this.root.append(this.lobby, this.ended);
    parent.appendChild(this.root);

    // ---- entry: create / join
    const create = el("button", "ui-btn", "btn-create-room");
    create.textContent = t("lobby.create");
    create.addEventListener("click", () => void coop.createRoom());
    this.codeInput.placeholder = t("lobby.codePlaceholder");
    this.codeInput.maxLength = 6;
    this.codeInput.autocomplete = "off";
    this.codeInput.spellcheck = false;
    const join = el("button", "ui-btn", "btn-join-room");
    join.textContent = t("lobby.join");
    join.addEventListener("click", () => coop.joinRoom(this.codeInput.value));
    this.codeInput.addEventListener("keydown", (e) => {
      e.stopPropagation(); // typing a code must not trigger game keys
      if (e.key === "Enter") coop.joinRoom(this.codeInput.value);
    });
    this.entry.append(create, el("div", "or"), this.codeInput, join);
    this.entry.children[1]!.textContent = t("lobby.or");

    // ---- room: code, seats, loadout, ready / start
    const loadout = el("div", "loadout");
    const head = el("div", "h");
    head.textContent = t("lobby.chooseAbilities");
    const grid = el("div", "grid");
    OPERATOR_ABILITY_TYPES.forEach((ty) => {
      const b = el("button", "ability-card");
      b.id = `ability-${ty}`;
      const n = el("span", "n");
      n.textContent = tm(ABILITY_NAMES[ty]);
      const d = el("span", "d");
      d.textContent = abilityDescription(ty);
      const c = el("span", "c");
      c.textContent = t("lobby.cooldown", { n: ABILITY_COOLDOWN_SECONDS[ty] });
      const o = el("span", "o");
      b.append(n, d, c, o);
      b.addEventListener("click", () => this.togglePick(ty));
      this.cards.push(b);
      grid.appendChild(b);
    });
    loadout.append(head, grid);
    this.readyBtn.textContent = t("lobby.ready");
    this.readyBtn.addEventListener("click", () => coop.toggleReady());
    this.startBtn.textContent = t("lobby.start");
    this.startBtn.addEventListener("click", () => {
      if (coop.start()) return;
    });
    const row = el("div", "row");
    row.append(this.readyBtn, this.startBtn);
    this.room.append(this.codeText, this.seatText, this.peerText, loadout, row);

    const back = el("button", "ui-btn back", "btn-lobby-back");
    back.textContent = t("lobby.back");
    back.addEventListener("click", () => flow.closeLobby());
    const title = el("div", "title");
    title.textContent = t("lobby.title");
    this.lobby.append(title, this.entry, this.room, this.msg, back);

    // ---- match ended overlay (disconnect etc.)
    const endTitle = el("div", "big");
    endTitle.textContent = t("lobby.ended");
    const toTitle = el("button", "ui-btn", "btn-coop-ended-title");
    toTitle.textContent = t("ui.title");
    toTitle.addEventListener("click", () => flow.closeLobby());
    this.ended.append(endTitle, this.endedMsg, toTitle);
    this.ended.hidden = true;
    this.lobby.hidden = true;
    coop.onChange(() => this.syncPicks());
    this.syncPicks();
  }

  setLayout(u: number): void {
    this.root.style.setProperty("--u", String(u));
  }

  private togglePick(t: OperatorAbilityType): void {
    const i = this.picks.indexOf(t);
    if (i >= 0) this.picks.splice(i, 1); // re-click deselects; the 2nd pick moves up
    else if (this.picks.length < 2) this.picks.push(t);
    else this.picks = [this.picks[0]!, t]; // a 3rd click replaces the 2nd slot
    if (this.picks.length === 2) this.coop.setLoadout([this.picks[0] as OperatorAbilityType, this.picks[1] as OperatorAbilityType]);
    else if (this.coop.myReady) this.coop.toggleReady(); // an incomplete loadout cannot stay ready
    this.sig = "";
  }

  private syncPicks(): void {
    if (this.coop.phase === "lobby" && this.picks.length === 0) this.picks = [...this.coop.myLoadout];
    if (this.coop.phase === "off" || this.coop.phase === "connecting") this.picks = [];
  }

  update(): void {
    const c = this.coop;
    const inLobby = this.flow.screen === "lobby";
    this.lobby.hidden = !inLobby;
    this.ended.hidden = !(this.flow.screen === "game" && c.phase === "ended");
    this.endedMsg.textContent = tm(c.message);
    if (!inLobby) return;
    const inRoom = c.phase === "lobby";
    this.entry.hidden = inRoom || c.phase === "connecting";
    this.room.hidden = !inRoom;
    this.msg.textContent = c.phase === "connecting" ? t("lobby.connecting") : tm(c.message);
    if (!inRoom) return;
    const me = c.seat === 0 ? t("ui.player1Host") : t("ui.player2");
    const other = c.seat === 0 ? t("ui.player2") : t("ui.player1Host");
    this.codeText.textContent = t("lobby.roomCode", { code: c.code });
    this.seatText.textContent = t("lobby.youAre", { me });
    this.peerText.textContent = !c.peerPresent ? t("lobby.peerWaiting", { other }) : t(c.peerReady ? "lobby.peerReady" : "lobby.peerConnected", { other });
    this.peerText.classList.toggle("on", c.peerPresent);
    const sig = `${this.picks.join()}|${c.myReady}|${c.peerReady}|${c.seat}|${c.peerPresent}|${c.peerLoadout.join()}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.cards.forEach((b, ty) => {
      const i = this.picks.indexOf(ty);
      b.classList.toggle("sel", i >= 0);
      (b.querySelector(".o") as HTMLElement).textContent = i >= 0 ? t("lobby.slot", { n: i + 1 }) : "";
    });
    const ok = this.picks.length === 2;
    this.readyBtn.hidden = c.seat === 0;
    this.readyBtn.disabled = !ok;
    this.readyBtn.textContent = c.myReady ? t("lobby.readyCancel") : t("lobby.ready");
    this.startBtn.hidden = c.seat !== 0;
    this.startBtn.disabled = !(c.canStart && ok);
    this.startBtn.textContent = c.seat === 0 && c.peerPresent && !c.peerReady ? t("lobby.startWaiting") : t("lobby.start");
  }
}
