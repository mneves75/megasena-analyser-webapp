import { DurableObject } from 'cloudflare:workers';

export class MegaSenaData extends DurableObject {
  handle(request: Request): Response {
    return Response.json({ success: true, route: new URL(request.url).pathname }, {
      headers: { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" },
    });
  }
  drawsVersion() { return '1'; }
  refresh() { return { status: 'success' }; }
}
