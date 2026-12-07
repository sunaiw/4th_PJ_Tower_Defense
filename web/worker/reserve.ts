import { randomCode } from "../src/shared/protocol";
import { random32 } from "./env";
import type { Env } from "./env";

/** Reserves an unused room code; null if none was found in a few tries. */
export async function reserveRoom(env: Env): Promise<string | null> {
  for (let i = 0; i < 5; i++) {
    const code = randomCode(random32);
    if (await env.ROOM.get(env.ROOM.idFromName(code)).reserve(code)) return code;
  }
  return null;
}
