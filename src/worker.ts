/** The site as Cloudflare runs it: the app, with the styles and scripts that every page carries. */
import { createApp, type AppEnv } from './app';
import analytics from './client/analytics.ts?script';
import early from './client/early.ts?script';
import generator from './client/generator.ts?script';
import script from './client/site.ts?script';
import type { MegaSenaData } from './retention';
import styles from './styles.css?inline';

export { MegaSenaData } from './retention';

type Env = AppEnv['Bindings'] & { DATA: DurableObjectNamespace<MegaSenaData> };

const app = await createApp({ early, generator, script, styles }, analytics);

export default {
  fetch: (request: Request, env: Env) => app.fetch(request, {
    ...env,
    nextCleanup: () => env.DATA.get(env.DATA.idFromName('megasena')).nextCleanup(),
  }),
};
