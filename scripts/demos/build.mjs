/**
 * Writes the concept sites as plain HTML into public/demos/.
 *
 *   npm run demos
 *
 * Each site module exports { slug, pages, layout }. A site's CSS and the shared site.js are
 * hand-written files in public/demos/; only the HTML is generated.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import wiggle from './wiggle-room.mjs';
import fern from './little-fern.mjs';

const out = fileURLToPath(new URL('../../public/demos/', import.meta.url));
const write = (file, text) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, text); };

let n = 0;
for (const site of [wiggle, fern]) {
  for (const page of site.pages) {
    write(join(out, site.slug, page.path, 'index.html'), site.layout(page).replace(/ & /g, ' &amp; '));
    n++;
  }
}
console.log(`demos: wrote ${n} pages to ${out}`);
