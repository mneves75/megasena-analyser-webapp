import { DurableObject } from 'cloudflare:workers';
import { fetchApi } from '../../lib/cloudflare/api-transport';

let visitorIp: string | undefined;
/** Stands in for the framework's request scope, which exists only in the full build. */
export const getRequestHeader = (name: string) => (name === 'cf-connecting-ip' ? visitorIp : undefined);

export class TransportData extends DurableObject {
  async handle(request: Request, peer: unknown): Promise<Response> {
    if (new URL(request.url).pathname.endsWith('/slow')) await new Promise(resolve => setTimeout(resolve, 500));
    return Response.json({ peer, path: new URL(request.url).pathname });
  }
}

const worker = {
  async fetch(): Promise<Response> {
    const reads = [];
    for (const ip of [undefined, '192.0.2.1']) {
      visitorIp = ip;
      reads.push(await (await fetchApi('/api/health', 5000)).json());
    }
    const timeout = await fetchApi('/api/slow', 20).then(() => 'answered', (error: Error) => error.message);
    return Response.json({ reads, timeout });
  },
};
export default worker;
