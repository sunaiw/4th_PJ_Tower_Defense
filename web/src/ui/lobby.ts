// CO-OP lobby screen (browser replacement for CoopConnectUI's IP connect + AbilityLoadoutUI): Create Room shows a code,
// Join Room takes one; peer status, 2-of-4 ability loadout, READY (client) / START (host). Also the "match ended" overlay.
import { ABILITY_COOLDOWN_SECONDS, ABILITY_EFFECTS, ABILITY_NAMES, OPERATOR_ABILITY_TYPES, type OperatorAbilityType } from "../core";
import type { Flow } from "../flow";
import type { CoopManager } from "../net/coop";
import "./lobby.css";

/** OperatorAbilityManager.GetAbilityDescription (numbers derived from the same constants) */
export function abilityDescription(t: OperatorAbilityType): string {
  const f = ABILITY_EFFECTS;
  switch (t) {
    case 0:
      return `Target tower: fire rate x2 for ${f.overchargeDurationSeconds}s`;
    case 1:
      return `Heal towers within ${f.fieldRepairRadius.toFixed(1)} for ${Math.round(f.fieldRepairHealPercent * 100)}% max HP`;
    case 2:
      return `Slow enemies within ${f.freezeZoneRadius.toFixed(1)} by ${Math.round(f.freezeZoneSlowPercent * 100)}% for ${f.freezeZoneSlowDurationSeconds}s`;
    default:
      return `Pull enemies within ${f.tauntBeaconRadius.toFixed(1)} for ${f.tauntBeaconDurationSeconds}s`;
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
    create.textContent = "CREATE ROOM";
    create.addEventListener("click", () => void coop.createRoom());
    this.codeInput.placeholder = "CODE";
    this.codeInput.maxLength = 6;
    this.codeInput.autocomplete = "off";
    this.codeInput.spellcheck = false;
    const join = el("button", "ui-btn", "btn-join-room");
    join.textContent = "JOIN ROOM";
    join.addEventListener("click", () => coop.joinRoom(this.codeInput.value));
    this.codeInput.addEventListener("keydown", (e) => {
      e.stopPropagation(); // typing a code must not trigger game keys
      if (e.key === "Enter") coop.joinRoom(this.codeInput.value);
    });
    this.entry.append(create, el("div", "or"), this.codeInput, join);
    this.entry.children[1]!.textContent = "or enter a code";

    // ---- room: code, seats, loadout, ready / start
    const loadout = el("div", "loadout");
    const head = el("div", "h");
    head.textContent = "CHOOSE 2 ABILITIES";
    const grid = el("div", "grid");
    OPERATOR_ABILITY_TYPES.forEach((t) => {
      const b = el("button", "ability-card");
      b.id = `ability-${t}`;
      const n = el("span", "n");
      n.textContent = ABILITY_NAMES[t];
      const d = el("span", "d");
      d.textContent = abilityDescription(t);
      const c = el("span", "c");
      c.textContent = `Cooldown ${ABILITY_COOLDOWN_SECONDS[t]}s`;
      const o = el("span", "o");
      b.append(n, d, c, o);
      b.addEventListener("click", () => this.togglePick(t));
      this.cards.push(b);
      grid.appendChild(b);
    });
    loadout.append(head, grid);
    this.readyBtn.textContent = "READY";
    this.readyBtn.addEventListener("click", () => coop.toggleReady());
    this.startBtn.textContent = "START";
    this.startBtn.addEventListener("click", () => {
      if (coop.start()) return;
    });
    const row = el("div", "row");
    row.append(this.readyBtn, this.startBtn);
    this.room.append(this.codeText, this.seatText, this.peerText, loadout, row);

    const back = el("button", "ui-btn back", "btn-lobby-back");
    back.textContent = "BACK";
    back.addEventListener("click", () => flow.closeLobby());
    const title = el("div", "title");
    title.textContent = "CO-OP";
    this.lobby.append(title, this.entry, this.room, this.msg, back);

    // ---- match ended overlay (disconnect etc.)
    const endTitle = el("div", "big");
    endTitle.textContent = "MATCH ENDED";
    const toTitle = el("button", "ui-btn", "btn-coop-ended-title");
    toTitle.textContent = "TITLE";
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
    this.endedMsg.textContent = c.message;
    if (!inLobby) return;
    const inRoom = c.phase === "lobby";
    this.entry.hidden = inRoom || c.phase === "connecting";
    this.room.hidden = !inRoom;
    this.msg.textContent = c.phase === "connecting" ? "Connecting..." : c.message;
    if (!inRoom) return;
    const me = c.seat === 0 ? "PLAYER 1 (BLUE) - HOST" : "PLAYER 2 (ORANGE)";
    const other = c.seat === 0 ? "PLAYER 2 (ORANGE)" : "PLAYER 1 (BLUE) - HOST";
    this.codeText.textContent = `ROOM CODE: ${c.code}`;
    this.seatText.textContent = `You are ${me}`;
    this.peerText.textContent = c.peerPresent ? `${other}: CONNECTED${c.peerReady || c.seat === 1 ? (c.peerReady ? " - READY" : "") : ""}` : `${other}: WAITING FOR A PLAYER...`;
    this.peerText.classList.toggle("on", c.peerPresent);
    const sig = `${this.picks.join()}|${c.myReady}|${c.peerReady}|${c.seat}|${c.peerPresent}|${c.peerLoadout.join()}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.cards.forEach((b, t) => {
      const i = this.picks.indexOf(t);
      b.classList.toggle("sel", i >= 0);
      (b.querySelector(".o") as HTMLElement).textContent = i >= 0 ? `SLOT ${i + 1}` : "";
    });
    const ok = this.picks.length === 2;
    this.readyBtn.hidden = c.seat === 0;
    this.readyBtn.disabled = !ok;
    this.readyBtn.textContent = c.myReady ? "READY (click to cancel)" : "READY";
    this.startBtn.hidden = c.seat !== 0;
    this.startBtn.disabled = !(c.canStart && ok);
    this.startBtn.textContent = c.seat === 0 && c.peerPresent && !c.peerReady ? "START (waiting for READY)" : "START";
  }
}
