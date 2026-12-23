import { MegaSenaData } from '../../cloudflare/data-object';
import seed from '../../db/seed/draws.json';

export class PersistenceData extends MegaSenaData {
  launchStages(): string[] {
    return this.ctx.storage.sql.exec<{ stage: string | null }>('SELECT DISTINCT launch_stage AS stage FROM log_events')
      .toArray().map(row => String(row.stage));
  }
}
const worker = {
  async fetch(request: Request, env: { DATA: DurableObjectNamespace<PersistenceData> }) {
    const object = env.DATA.getByName('persistence-fixture');
    const pathname = new URL(request.url).pathname;
    if (pathname === '/initialize') {
      const last = seed.at(-1)!;
      // Synthetic contest exists only in this isolated persistence fixture.
      await object.importDraws([{ ...last, contest: last.contest + 1, date: new Date(Date.parse(last.date) + 86_400_000).toISOString().slice(0, 10) }]);
      return Response.json(await object.status());
    }
    if (pathname === '/status') return Response.json(await object.status());
    if (pathname === '/stages') return Response.json(await object.launchStages());
    return object.handle(new Request('https://example.com/api/health'), { clientIp: '203.0.113.8', secure: true });
  },
};
export default worker;
