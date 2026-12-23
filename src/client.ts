/**
 * The only script every page loads. Pages are finished HTML; this wires the
 * site-wide controls and hydrates the generator, the one part built with React
 * in the browser.
 */
import { startSiteControls } from './lib/site-controls';

startSiteControls();

const generator = document.getElementById('generator');
if (generator) void import('./generator-island').then(({ hydrate }) => hydrate(generator));
