import { DurableObject } from 'cloudflare:workers';

/** Diffuse un signal « données modifiées » à tous les appareils connectés. */
export class Hub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  override async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  broadcast(message: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(message); } catch { /* connexion déjà fermée */ }
    }
  }
}
