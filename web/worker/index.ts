/** Worker entry: /api/* routing. Everything else is served from the built client (static assets). */
import { API, normalizeCode } from "../src/shared/protocol";
import type { Env } from "./env";
import { reserveRoom } from "./reserve";

export { GameRoom } from "./gameRoom";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === API.createRoom) {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const code = await reserveRoom(env);
      return code ? Response.json({ code }) : new Response("No room available", { status: 503 });
    }
    const m = /^\/api\/room\/([^/]+)$/.exec(pathname);
    if (m) {
      const code = normalizeCode(m[1]!);
      if (!code) return new Response("Bad room code", { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request);
    }
    if (pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
