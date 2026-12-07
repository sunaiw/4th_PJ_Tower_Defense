import type { GameRoom } from "./gameRoom";

export interface Env {
  ASSETS: Fetcher;
  ROOM: DurableObjectNamespace<GameRoom>;
}

export function random32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
