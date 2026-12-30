/**
 * Site QA + SEO audit against the built site in ./dist.
 *
 *   npm run build && npm run qa
 *
 * Checks every page at phone, tablet and desktop widths in light and dark,
 * then at ten more widths by resizing it (light only):
 * JS errors, horizontal overflow, heading outline, alt text, labels, image
 * `sizes` hints, tap targets and tiny text on phones, internal links and
 * anchors, plus SEO:
 * title length, description length, canonical, robots, Open Graph image
 * (in the build, with a 1200px width tag that matches the file),
 * JSON-LD validity, sitemap coverage, CSP placement and photo metadata.
 * Exercises the menu, theme toggle, work filters, Apps tiles, contact form
 * (including its failure path) and key assets, and opens every case and
 * workflow on the platform pages so the parts they load get checked too,
 * sideways-scrolling boxes included.
 * On each platform page it follows a link into another case and checks that
 * Back returns to the earlier case and scroll, and Forward to the jump; Back
 * pressed while the jump is still scrolling must land in the same place, and a
 * quick Forward must still reach the jump. A reload half-way down a second
 * business keeps the reader's place. Every workflow is run to its result, and
 * no text may run past its card on a phone. Test forms are also sent before
 * their case has loaded, with the case failing to load, and empty. No form may lack a method: the browser's default puts what
 * the visitor typed in the page's address.
 *
 * Exits 1 with a findings list if anything fails. Playwright is a
 * devDependency; its browser is a separate download, once per machine
 * (`npx playwright install chromium`). Or point PLAYWRIGHT_MODULE at an
 * existing install.
 */
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import sharp from 'sharp';

const dist = new URL('../dist/', import.meta.url).pathname;
if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}
let chromium;
try {
  ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'));
} catch {
  console.error('Playwright not found. Install it or set PLAYWRIGHT_MODULE.');
  process.exit(1);
}

// Static server for dist (mirrors GitHub Pages: /x/ -> /x/index.html).
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.statusCode = 404; return createReadStream(join(dist, '404.html')).pipe(res); }
  res.setHeader('content-type', types[extname(p)] || 'application/octet-stream');
  createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// Discover pages from dist.
function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name === 'index.html') out.push('/' + full.slice(dist.length).replace(/index\.html$/, ''));
  }
  return out;
}
// Redirect stubs (astro.config.mjs `redirects`) navigate away on load; skip them.
const pages = walk(dist).filter((p) => !/http-equiv="refresh"/.test(readFileSync(join(dist, p, 'index.html'), 'utf8'))).sort();
const noindexAllowed = new Set(['/thanks/', '/resume/', '/food/']);
// Unlisted pages: reachable only by their URL, so no other built file may reference them.
// Empty now: /food/ is linked from About. Add a path here to enforce it for a page.
const unlisted = [];
const findings = [];
const seenLinks = new Set();
const viewports = [['phone', 390, 844], ['tablet', 768, 1024], ['desktop', 1280, 900]];
const browser = await chromium.launch();

// SEO checks from the HTML (fast, no browser).
const sitemap = readFileSync(join(dist, 'sitemap-0.xml'), 'utf8');
// The hashes of the two theme scripts, read from astro.config.mjs so they are kept in one place.
const themeHashes = new Set([...readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8').matchAll(/'(sha256-[A-Za-z0-9+\/=]+)'/g)].map((m) => m[1]));
for (const p of pages) {
  // Concept sites (public/demos/, built by `npm run demos`) are fictional client sites, not
  // portfolio pages: noindex, own fonts, no Person JSON-LD. They carry their own policy (head() in
  // scripts/demos/shared.mjs), which has to come before any script or stylesheet to govern it.
  // They still get every browser check.
  if (p.startsWith('/demos/')) {
    const h = readFileSync(join(dist, p, 'index.html'), 'utf8');
    const at = h.indexOf('http-equiv="content-security-policy"');
    if (at < 0) findings.push(`${p}: no Content-Security-Policy meta`);
    else {
      if (/<script|<style|<link[^>]+stylesheet/.test(h.slice(0, at))) findings.push(`${p}: a script or stylesheet comes before the CSP meta`);
      // A policy that is present but emptied or loosened would pass the two checks above, so the
      // two directives that make it worth having are read back: nothing by default, scripts from
      // this site only.
      // Read as a browser reads it: names in any case, split on ASCII white space only (a
      // no-break space is not a separator), the first of a repeated name wins. script-src-elem
      // and script-src-attr would override script-src, so neither may appear.
      const policy = (h.slice(at).match(/content="([^"]*)"/) || [])[1] || '';
      const directives = new Map();
      for (const [name, ...values] of policy.split(';').map((d) => d.split(/[ \t\n\f\r]+/).filter(Boolean))) {
        if (name && !directives.has(name.toLowerCase())) directives.set(name.toLowerCase(), values.join(' '));
      }
      if (directives.get('default-src') !== "'none'" || directives.get('script-src') !== "'self'" || directives.has('script-src-elem') || directives.has('script-src-attr'))
        findings.push(`${p}: the CSP meta must keep default-src 'none' and script-src 'self', with no script-src-elem or script-src-attr`);
    }
    continue;
  }
  const html = readFileSync(join(dist, p, 'index.html'), 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1] || '';
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '';
  const noindex = /noindex/.test(robots);
  if (!title) findings.push(`${p}: missing <title>`);
  if (title.length > 65 && !noindex) findings.push(`${p}: title ${title.length} chars (>65): "${title}"`);
  if (!desc) findings.push(`${p}: missing meta description`);
  else if (!noindex && (desc.length < 50 || desc.length > 165)) findings.push(`${p}: description ${desc.length} chars (want 50–165)`);
  if (!canonical) findings.push(`${p}: missing canonical`);
  else if (!canonical.endsWith(p)) findings.push(`${p}: canonical ${canonical} does not match path`);
  if (!robots) findings.push(`${p}: missing robots meta`);
  if (noindex && !noindexAllowed.has(p)) findings.push(`${p}: unexpectedly noindex`);
  if (!noindex && !sitemap.includes(`<loc>${canonical}</loc>`)) findings.push(`${p}: indexable but not in sitemap`);
  if (noindex && sitemap.includes(`<loc>${canonical}</loc>`)) findings.push(`${p}: noindex but listed in sitemap`);
  const ogImage = (html.match(/<meta property="og:image" content="([^"]*)"/) || [])[1];
  if (!noindex && !ogImage) findings.push(`${p}: missing og:image`);
  if (ogImage) {
    const imgPath = new URL(ogImage).pathname;
    const imgFile = join(dist, decodeURIComponent(imgPath));
    const meta = existsSync(imgFile) && statSync(imgFile).isFile() ? await sharp(imgFile).metadata().catch(() => null) : null;
    const tagW = (html.match(/<meta property="og:image:width" content="(\d+)"/) || [])[1];
    const tagH = (html.match(/<meta property="og:image:height" content="(\d+)"/) || [])[1];
    if (!meta) findings.push(`${p}: og:image ${imgPath} is not an image in the build`);
    else if (tagW && (+tagW !== meta.width || +tagH !== meta.height)) findings.push(`${p}: og:image ${imgPath} is ${meta.width}×${meta.height} but its tags say ${tagW}×${tagH}`);
    // Noindex pages may share a picture of unstated size (/food/ uses its first photo).
    if (!noindex && !/<meta property="og:image:width" content="1200"/.test(html)) findings.push(`${p}: og:image has no 1200px width tag`);
    if (!noindex && imgPath === '/og.png' && p !== '/') console.warn(`warning: ${p}: uses the default share card (run \`npm run build && npm run og && npm run build\`)`);
  }
  for (const m of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try { JSON.parse(m[1]); } catch (e) { findings.push(`${p}: invalid JSON-LD (${e.message})`); }
  }
  if (!noindex && !/"@id":"[^"]*\/#person"/.test(html)) findings.push(`${p}: indexable page without Person JSON-LD`);
  // A <meta> CSP only governs what comes after it. The theme script runs earlier on
  // purpose (no flash of the wrong theme); any other script before the policy fails.
  // The browser does not check a script that comes before the policy, so an edited theme
  // script would run without a word. This is the guard: each early script has to hash to
  // one of the two theme-script hashes in astro.config.mjs.
  const cspAt = html.indexOf('http-equiv="content-security-policy"');
  if (cspAt < 0) findings.push(`${p}: no Content-Security-Policy meta`);
  else {
    const early = [...html.slice(0, cspAt).matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)];
    if (early.some((m) => !themeHashes.has('sha256-' + createHash('sha256').update(m[1]).digest('base64')))) findings.push(`${p}: a <script> before the CSP meta is not one of the two theme scripts hashed in astro.config.mjs (if you edited a theme script, recompute its hash there)`);
  }
}
for (const asset of ['/robots.txt', '/sitemap-index.xml', '/og.png', '/favicon.svg', '/favicon-96x96.png', '/apple-touch-icon.png', '/nick-soderstrom.jpg', '/Nick-Soderstrom-Resume.pdf', '/CNAME']) {
  if (!existsSync(join(dist, asset))) findings.push(`asset missing: ${asset}`);
}
// The résumé PDF has to be text that applicant-tracking software can read. A variable font is written as
// Type 3 drawings, which broke the email and most employer names; see the print fonts in resume.astro.
const resumePdf = join(dist, 'Nick-Soderstrom-Resume.pdf');
if (existsSync(resumePdf)) {
  const pdf = readFileSync(resumePdf, 'latin1');
  if (pdf.includes('/Type3') || !pdf.includes('/ToUnicode')) findings.push('résumé PDF: text is stored as drawings (Type 3 font), so software cannot read it');
  const pages = pdf.match(/\/Type \/Page\b/g)?.length;
  if (pages !== 1) findings.push(`résumé PDF: ${pages} pages, expected 1`);
}
// Unlisted pages: no other built file may reference them (links, JSON-LD, robots.txt, 404 page).
const textFiles = [];
(function all(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) all(f);
    else if (/\.(html|xml|txt|json|js|webmanifest)$/.test(e.name)) textFiles.push(f);
  }
})(dist);
for (const f of textFiles) {
  if (!/\.(html|json)$/.test(f)) continue;
  for (const m of readFileSync(f, 'utf8').matchAll(/<form(?![^>]*\smethod=)[^>]*>/gi)) findings.push(`${f.slice(dist.length - 1)}: a form with no method would put its answers in the page address: ${m[0].slice(0, 80)}`);
}
for (const u of unlisted) {
  const re = new RegExp(`(?:^|["'\\s(=]|//[^/"'\\s]+)${u.replace(/\//g, '\\/')}(?=["'#?<\\s)]|$)`, 'm');
  for (const f of textFiles) if (f !== join(dist, u, 'index.html') && re.test(readFileSync(f, 'utf8'))) findings.push(`${f.slice(dist.length - 1)}: references the unlisted page ${u}`);
}

// No image in the repo may keep EXIF/XMP/IPTC metadata (phone photos carry GPS); same
// check as the prebuild step. The pre-commit hook runs it on the staged copies.
const { findPhotoMetadata } = await import('./check-photo-metadata.mjs');
findings.push(...(await findPhotoMetadata()));

// What every page is checked for in the browser, at each width and scheme.
function domChecks({ vpName }) {
  const out = [];
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > w) {
    const bad = [...document.querySelectorAll('body *')].filter((el) => { const b = el.getBoundingClientRect(); return b.right > w + 1 && b.width > 0; }).slice(0, 3).map((el) => el.tagName + '.' + el.className);
    out.push('horizontal overflow: ' + bad.join(', '));
  }
  const h1 = document.querySelectorAll('h1').length; if (h1 !== 1) out.push(`h1 count ${h1}`);
  const heads = [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => +h.tagName[1]);
  for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i - 1] > 1) { out.push(`heading skip h${heads[i - 1]}→h${heads[i]}`); break; }
  document.querySelectorAll('img').forEach((img) => { if (!img.hasAttribute('alt')) out.push('img missing alt: ' + img.getAttribute('src')); });
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); const dup = ids.filter((id, i) => ids.indexOf(id) !== i); if (dup.length) out.push('duplicate ids: ' + [...new Set(dup)].join(','));
  document.querySelectorAll('a[href^="#"]').forEach((a) => { const id = a.getAttribute('href').slice(1); if (id && !document.getElementById(id)) out.push('broken anchor #' + id); });
  document.querySelectorAll('input:not([type=hidden]):not(.honeypot), select, textarea').forEach((el) => { const labelled = el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.getAttribute('aria-label'); if (!labelled) out.push('unlabelled field: ' + el.name); });
  if (vpName === 'phone' && location.pathname !== '/resume/') {
    const small = [];
    document.querySelectorAll('a, button').forEach((el) => { const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) return; if (el.closest('.skip')) return; if (el.tagName === 'A' && getComputedStyle(el, '::after').position === 'absolute') return; /* stretched link: the whole card is the target */ if (b.height < 32 && !el.closest('nav, footer, .tags, .foot, .links, .c-meta, .edu, .more, .what, .roles, figcaption, .caption, .note, p')) small.push(`${el.tagName}:${(el.textContent || '').trim().slice(0, 20)} ${Math.round(b.width)}x${Math.round(b.height)}`); });
    if (small.length) out.push('small tap targets: ' + small.slice(0, 6).join(' | '));
    const tiny = [...document.querySelectorAll('body *')].filter((el) => el.children.length === 0 && el.textContent.trim() && parseFloat(getComputedStyle(el).fontSize) < 11 && getComputedStyle(el).visibility !== 'hidden');
    // An iPhone zooms the page in when a field with text under 16px is tapped, and leaves it zoomed.
    const zooms = [...document.querySelectorAll('input:not([type=hidden], [type=checkbox], [type=radio], [type=range], .honeypot), select, textarea')].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16);
    if (zooms.length) out.push(`fields an iPhone would zoom in on (text under 16px): ${zooms.length}, first ${zooms[0].tagName}[name=${zooms[0].name}] ${getComputedStyle(zooms[0]).fontSize}`);
    if (tiny.length) out.push('text < 11px: ' + tiny.slice(0, 4).map((el) => el.tagName + '.' + el.className + ' ' + getComputedStyle(el).fontSize).join(' | '));
  }
  // A `sizes` hint that promises less than the picture's width on screen gets the visitor too small a file.
  const probe = document.body.appendChild(document.createElement('div'));
  document.querySelectorAll('img[sizes][srcset], source[sizes][srcset]').forEach((el) => {
    const shown = (el.matches('img') ? el : el.parentElement.querySelector('img')).getBoundingClientRect().width;
    for (const entry of el.sizes.split(/,(?![^(]*\))/)) { // each is "(condition) length" or just a length; the first that applies wins
      const [, condition, length] = entry.trim().match(/^(?:(\(.*?\)(?:\s+and\s+\(.*?\))*)\s+)?(.+)$/);
      if (condition && !matchMedia(condition).matches) continue;
      probe.style.cssText = `position:absolute;width:${length}`;
      const promised = probe.getBoundingClientRect().width;
      if (promised < shown * 0.9) out.push(`sizes hint too small: a picture ${Math.round(shown)}px wide is hinted at ${Math.round(promised)}px (${el.sizes})`);
      break;
    }
  });
  probe.remove();
  return [...new Set(out)];
}

// Boxes that scroll sideways inside themselves, which the page-wide overflow check cannot see. Airtable's
// grids, the Asana board and code samples are meant to; any other is a list or table that no longer fits.
const scrollers = () => [...document.querySelectorAll('body *')]
  .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX) && !el.matches('.a-grid-wrap, .a-board, pre'))
  .map((el) => `${el.tagName}.${el.className} scrolls sideways by ${el.scrollWidth - el.clientWidth}px`);

// Browser checks. Widths between and beyond the three contexts are reached by resizing the loaded page:
// a layout can break only between two breakpoints, and a `sizes` hint be wrong at one column count.
const sweep = [320, 360, 480, 600, 640, 700, 820, 1024, 1100, 1440];
for (const [vpName, width, height] of viewports) {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, hasTouch: vpName === 'phone' });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    // Network trouble reaching the font hosts is not a finding (QA may run offline). A refusal by the
    // Content-Security-Policy always is, even one that names a font host: a wrong font source in a
    // policy would otherwise leave a page in fallback fonts while QA stays clean.
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && (/Content Security Policy/i.test(t) || !/CERT|fonts\.g|ERR_NAME_NOT_RESOLVED|ERR_INTERNET/.test(t))) errs.push('console: ' + t); });
    for (const p of pages) {
      errs.length = 0;
      const resp = await page.goto(base + p, { waitUntil: 'load' });
      if (!resp || resp.status() !== 200) { findings.push(`${vpName}/${scheme} ${p}: HTTP ${resp && resp.status()}`); continue; }
      const r = await page.evaluate(domChecks, { vpName });
      for (const f of r) findings.push(`${vpName}/${scheme} ${p}: ${f}`);
      if (vpName === 'phone' && scheme === 'light') {
        for (const w of sweep) {
          await page.setViewportSize({ width: w, height: 900 });
          for (const f of await page.evaluate(domChecks, { vpName: 'sweep' })) if (!r.includes(f)) findings.push(`${w}px ${p}: ${f}`);
        }
        await page.setViewportSize({ width, height });
      }
      for (const e of errs) findings.push(`${vpName}/${scheme} ${p}: ${e}`);
      (await page.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')))).forEach((l) => seenLinks.add(l));
    }
    await ctx.close();
  }
}
// Text that runs past the edge of the card or box it sits in: one long word (a merge field, a URL) does
// it without widening the page, so the overflow check above cannot see it. Looked for after "Skip to
// result", since a finished run writes text the page did not have.
const spills = () => {
  const boxes = new Map();
  const boxOf = (el) => {
    if (!el || el === document.body) return null;
    if (boxes.has(el)) return boxes.get(el);
    const s = getComputedStyle(el);
    const paints = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderRightWidth) > 0;
    const box = s.overflowX !== 'visible' || (paints && s.display !== 'inline') ? { el, r: el.getBoundingClientRect(), skip: /auto|scroll/.test(s.overflowX) || s.textOverflow === 'ellipsis' } : boxOf(el.parentElement);
    boxes.set(el, box);
    return box;
  };
  const out = [];
  const range = document.createRange();
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const el = texts.currentNode.parentElement;
    if (!texts.currentNode.nodeValue.trim() || el.closest('script, style, svg, pre, .sr-only, .skip') || el.closest('thead')?.offsetWidth < 2) continue;
    range.selectNodeContents(texts.currentNode);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1);
    const box = rects.length ? boxOf(el) : null;
    if (box && !box.skip && rects.some((r) => r.right > box.r.right + 1 || r.left < box.r.left - 1)) out.push(`text runs past its box ${box.el.tagName}.${box.el.className}: "${texts.currentNode.nodeValue.trim().slice(0, 50)}"`);
  }
  document.querySelectorAll('[data-log]').forEach((l) => l.scrollWidth > l.clientWidth + 1 && out.push(`the run log is cut off by ${l.scrollWidth - l.clientWidth}px`));
  return [...new Set(out)];
};
// Platform pages leave most of each case out of their HTML and load it when the case or workflow
// is opened (src/lib/parts.ts). Open every case and workflow, so what loads gets the same checks.
// Most of the time in this section and the four below is waiting, so the pages are opened three at a time.
// Not all six: on a slow machine that made the checks with a time limit report faults that were not there.
const threeAtATime = async (items, check) => {
  const queue = [...items];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) await check(queue.shift()); }));
};
await threeAtATime(pages.filter((p) => existsSync(join(dist, p, 'parts'))), async (p) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(base + p, { waitUntil: 'load' });
  for (const caseTab of await page.$$('[data-case-tab]')) {
    await caseTab.click();
    const id = await caseTab.getAttribute('data-case-tab');
    const tabs = await page.$$('[data-case-panel]:not([hidden]) [data-tab]');
    for (const tab of tabs) await tab.click();
    await page.waitForLoadState('networkidle');
    for (const width of [768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const f of await page.evaluate(scrollers)) findings.push(`parts ${p} ${id} at ${width}px: ${f}`);
    }
    for (const tab of tabs) {
      await tab.click();
      await page.locator('[data-instant]:visible').first().click();
      for (const width of [320, 390, 1280]) { // ends at the desktop width the checks below expect
        await page.setViewportSize({ width, height: 900 });
        for (const f of await page.evaluate(spills)) findings.push(`parts ${p} ${id}, ${await tab.getAttribute('data-tab')} at ${width}px: ${f}`);
      }
    }
  }
  const empty = await page.$$eval('[data-part]', (slots) => slots.map((s) => s.dataset.part));
  if (empty.length) findings.push(`parts ${p}: slots still empty after opening everything: ${empty.join(', ')}`);
  for (const f of await page.evaluate(domChecks, { vpName: 'desktop' })) findings.push(`parts ${p}: ${f}`);
  for (const e of errs) findings.push(`parts ${p}: ${e}`);
  (await page.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')))).forEach((l) => seenLinks.add(l));
  await ctx.close();
});
for (const l of seenLinks) {
  const [path0, hash] = l.split('#');
  const path = path0.split('?')[0];
  const file = path.endsWith('/') ? join(dist, path, 'index.html') : join(dist, path);
  if (!existsSync(file)) { findings.push(`broken internal link: ${l}`); continue; }
  if (!path.endsWith('/') && !/\.[a-z0-9]+$/i.test(path)) findings.push(`internal link without trailing slash: ${l}`);
  if (hash && !readFileSync(file, 'utf8').includes(`id="${hash}"`)) findings.push(`broken cross-page anchor: ${l}`);
}

// Interactions on a phone.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => findings.push('phone interaction error: ' + e.message));
await page.goto(base + '/', { waitUntil: 'load' });
if (!(await page.isVisible('header.nav .nav-inner > a[href="/contact/"]'))) findings.push('phone: no Hire me button in the header');
const menuRight = await page.evaluate(() => {
  document.documentElement.style.fontSize = '32px';
  const right = document.querySelector('[data-menu-toggle]').getBoundingClientRect().right;
  document.documentElement.style.fontSize = '';
  return right;
});
if (menuRight > 390) findings.push(`phone: at 200% text the menu button ends at ${Math.round(menuRight)}px on a 390px screen`);
await page.tap('[data-menu-toggle]');
if (!(await page.evaluate(() => getComputedStyle(document.getElementById('site-menu')).display !== 'none'))) findings.push('phone: menu does not open');
await page.tap('[data-theme-toggle]');
if (!(await page.evaluate(() => document.documentElement.dataset.theme))) findings.push('phone: theme toggle did nothing');
await page.goto(base + '/work/', { waitUntil: 'load' });
if (await page.$('[data-filter="mobile"]')) {
  await page.tap('[data-filter="mobile"]');
  const visible = await page.evaluate(() => [...document.querySelectorAll('[data-project-grid] > [data-category]')].filter((e) => !e.hidden).map((e) => e.dataset.category));
  if (visible.some((c) => c !== 'mobile') || visible.length === 0) findings.push('work filter broken: ' + visible.join(','));
}
await page.goto(base + '/apps/', { waitUntil: 'load' });
await page.tap('[data-project="clam"]');
await page.waitForTimeout(400);
if (!(await page.evaluate(() => !document.getElementById('clam').hidden && document.getElementById('goodwalk').hidden && location.hash === '#clam'))) findings.push('apps tiles: switching to Clam failed');
// The tile's press moves focus to its story. A press inside the story has to end that, or every later
// press on its text sends focus, and the next Tab, back to the top of the story.
const holdsFocus = (id) => page.evaluate((id) => document.activeElement?.id === id || document.getElementById(id).hasAttribute('tabindex'), id);
await page.click('#clam h2');
if (await holdsFocus('clam')) findings.push('apps tiles: the Clam story still takes focus after a press inside it');
await page.goto(base + '/apps/#site', { waitUntil: 'load' });
if (!(await page.evaluate(() => !document.getElementById('site').hidden))) findings.push('apps deep link #site failed');
await page.goto(base + '/case-studies/', { waitUntil: 'load' });
await page.tap('[data-platform="n8n"]');
await page.waitForTimeout(400);
if (!(await page.evaluate(() => !document.getElementById('n8n').hidden && document.getElementById('ghl').hidden && location.hash === '#n8n'))) findings.push('case-studies tiles: switching to n8n failed');
await page.click('#n8n h2');
if (await holdsFocus('n8n')) findings.push('case-studies tiles: the n8n panel still takes focus after a press inside it');
await page.goto(base + '/case-studies/#n8n', { waitUntil: 'load' });
if (!(await page.evaluate(() => !document.getElementById('n8n').hidden && document.getElementById('ghl').hidden))) findings.push('case-studies deep link #n8n failed');
await page.goto(base + '/contact/', { waitUntil: 'load' });
const form = await page.evaluate(() => ({ action: document.querySelector('form').action, fields: [...document.querySelectorAll('form [name]')].map((e) => e.name) }));
if (!/formspree|mailto:/.test(form.action)) findings.push('contact form action unexpected: ' + form.action);
for (const f of ['name', 'email', 'type', 'budget', 'message', '_gotcha']) if (!form.fields.includes(f)) findings.push('form missing field ' + f);
// A full-time role has no project budget; any other topic gets the question, and the answer, back.
const budgetState = () => page.evaluate(() => {
  const f = document.querySelector('form');
  return { shown: f.budget.checkVisibility(), sent: new FormData(f).get('budget'), subject: f._subject?.value };
});
await page.selectOption('select[name=budget]', '$5k – $15k');
await page.selectOption('select[name=type]', 'Full-time role');
const asRole = await budgetState();
if (asRole.shown || asRole.sent !== null) findings.push('contact: a full-time role still asks for, or sends, a project budget');
if (asRole.subject && !/full-time role/.test(asRole.subject)) findings.push('contact: subject for a full-time role: ' + asRole.subject);
await page.selectOption('select[name=type]', 'Project management');
const asProject = await budgetState();
if (!asProject.shown || asProject.sent !== '$5k – $15k' || /full-time/.test(asProject.subject ?? '')) findings.push('contact: changing the topic back from a full-time role lost the budget');
// If Formspree fails, the visitor stays on the page with their message.
await page.route('https://formspree.io/**', (r) => r.fulfill({ status: 503, body: 'down' }));
await page.fill('input[name=name]', 'QA');
await page.fill('input[name=email]', 'qa@example.com');
await page.fill('textarea[name=message]', 'Testing the failure path.');
await page.tap('[data-send]');
await page.waitForSelector('[data-form-error]:not([hidden])', { timeout: 5000 }).catch(() => findings.push('contact: no error shown when sending fails'));
if (!page.url().endsWith('/contact/')) findings.push('contact: a failed send left the page: ' + page.url());
else {
  if ((await page.inputValue('textarea[name=message]', { timeout: 2000 }).catch(() => null)) !== 'Testing the failure path.') findings.push('contact: a failed send lost the message');
  if (!(await page.isEnabled('[data-send]', { timeout: 2000 }).catch(() => false))) findings.push('contact: after a failed send the Send button stays disabled, so the visitor cannot retry');
  if (!(await page.evaluate(() => document.activeElement?.hasAttribute('data-send')))) findings.push('contact: a failed send leaves keyboard focus nowhere instead of on the Send button');
}
await page.unroute('https://formspree.io/**');
await ctx.close();

// Platform pages: send the try-it form on a phone. Sending reveals what the form captured (on
// three pages a block of JSON whose lines do not wrap), and body hides horizontal overflow, so
// anything that makes the page wider than the screen is cut off where nobody can reach it.
const demoCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const demoAnswers = { email: 'jennifer.martinez@example.com', tel: '(312) 555-0142', number: '12', url: 'https://example.com', date: '2030-01-15', time: '10:30', 'datetime-local': '2030-01-15T10:30', month: '2030-01', textarea: 'Looking for a quote on a weekly service starting next month.' };
const sendDemoForm = async (demoPage, p) => {
  const demoForm = demoPage.locator('form:visible').first();
  if (!(await demoForm.count())) { findings.push(`/${p}/ try-it form: no form is shown on a phone`); return false; }
  for (const f of await demoForm.locator('input:visible, textarea:visible, select:visible').all()) {
    const kind = await f.evaluate((e) => (e.tagName === 'INPUT' ? e.type : e.tagName.toLowerCase()));
    if (kind === 'select') await f.selectOption({ index: 1 });
    else if (kind === 'checkbox' || kind === 'radio') await f.check();
    else await f.fill(demoAnswers[kind] ?? 'Jennifer Martinez');
  }
  if (await demoForm.locator('[role=alert]:visible').count()) findings.push(`/${p}/ try-it form: with every field filled in, it still says "${await demoForm.locator('[role=alert]').innerText()}"`);
  await demoForm.locator('button[type=submit]').first().click();
  return true;
};
const toolPages = ['ghl', 'zapier', 'n8n', 'clickup', 'asana', 'airtable'];
await threeAtATime(toolPages, async (p) => {
  const demoPage = await demoCtx.newPage();
  const demoError = (e) => findings.push(`/${p}/ try-it form error: ${e.message}`);
  demoPage.on('pageerror', demoError);
  const captured = demoPage.locator('.gx-demo [data-captured], .gx-demo [data-form-result]').first();
  // A case's data loads as its form comes near the screen. Hold it back, so Send is pressed before the form
  // has started: the answers must stay out of the address and come through once the data is in. Then let
  // it fail: the form has to say so.
  for (const held of ['slow', 'failed']) {
    await demoPage.goto(`${base}/${p}/`, { waitUntil: 'networkidle' });
    const address = demoPage.url();
    let release;
    const released = new Promise((ok) => (release = ok));
    await demoPage.route('**/*', async (r) => {
      if (held === 'failed') return r.abort().catch(() => {});
      // A form that reloads the page is a finding below, not something to wait for.
      if (!r.request().isNavigationRequest()) await released;
      return r.continue().catch(() => {});
    });
    if (held === 'failed') demoPage.off('pageerror', demoError);
    if (await sendDemoForm(demoPage, p)) {
      if (held === 'slow' && !(await demoPage.locator('.gx-demo form[aria-busy=true]').count())) findings.push(`/${p}/ try-it form: sent before its data had loaded, it does not look busy while it waits`);
      release();
      const shown = held === 'slow' ? captured : demoPage.locator('.gx-demo form:visible [role=alert]').first();
      await shown.waitFor({ state: 'visible', timeout: 6000 }).catch(() => findings.push(`/${p}/ try-it form: sent before its data had loaded (${held}), it ${held === 'slow' ? 'showed nothing once the data was in' : 'did not say it could not load'}`));
      if (demoPage.url() !== address) findings.push(`/${p}/ try-it form: sent before its data had loaded, the page address became ${demoPage.url().slice(0, 120)}`);
    }
    release();
    await demoPage.unroute('**/*');
    await demoPage.waitForTimeout(50);
    if (held === 'failed') demoPage.on('pageerror', demoError);
  }
  await demoPage.goto(`${base}/${p}/`, { waitUntil: 'networkidle' });
  // Sent empty it says what is missing; that message has to go once the fields are filled in.
  await demoPage.locator('form:visible button[type=submit]').first().click();
  await demoPage.locator('.gx-demo form:visible [role=alert]').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => findings.push(`/${p}/ try-it form: sent empty, it says nothing`));
  if (!(await sendDemoForm(demoPage, p))) return;
  await captured.waitFor({ state: 'visible', timeout: 5000 }).catch(() => findings.push(`/${p}/ try-it form: sending it on a phone did not show what was captured`));
  const wide = await demoPage.evaluate(() => {
    const w = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= w) return null;
    const past = [...document.querySelectorAll('body *')].filter((el) => { const b = el.getBoundingClientRect(); return b.right > w + 1 && b.width > 0; });
    return `${document.documentElement.scrollWidth}px wide on a ${w}px screen (${past.slice(0, 3).map((el) => el.tagName + '.' + el.className).join(', ')})`;
  });
  if (wide) findings.push(`/${p}/ try-it form: after sending on a phone the page is ${wide}`);
  await demoPage.close();
});
await demoCtx.close();

// Platform pages: a simulator runs on a phone however the visitor reached it. A reloaded or
// restored tab opens mid-page, past the form and the tabs whose arrival on screen used to be
// the only thing that loaded a case's data, and Run was then a dead button. Land straight on
// the first simulator, press Run at once, and the log must fill a line at a time: with reduced
// motion as well, where Run used to jump to the result.
for (const reducedMotion of ['no-preference', 'reduce']) {
  const simCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion });
  await threeAtATime(toolPages, async (p) => {
    const simPage = await simCtx.newPage();
    simPage.on('pageerror', (e) => findings.push(`/${p}/ simulator error: ${e.message}`));
    await simPage.goto(`${base}/${p}/`, { waitUntil: 'networkidle' });
    const run = simPage.locator('[data-sim] button[data-run]:visible').first();
    if (!(await run.count())) { findings.push(`/${p}/ simulator: no Run button is shown on a phone`); return; }
    await run.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await run.click();
    const counts = [];
    for (let i = 0; i < 40 && counts.length < 4; i++) {
      const n = await run.evaluate((b) => b.closest('[data-sim]').querySelector('[data-log]').children.length);
      if (counts.at(-1) !== n) counts.push(n);
      await simPage.waitForTimeout(150);
    }
    const how = reducedMotion === 'reduce' ? ' with reduced motion' : '';
    if (counts.length === 1) findings.push(`/${p}/ simulator: on a phone opened at the simulator, Run does nothing${how}`);
    else if (counts.length < 4) findings.push(`/${p}/ simulator: on a phone${how} the run does not step through (log lines seen: ${counts.join(', ')})`);
    // On a phone the log sits below the buttons: Run has to bring it up, or the press seems to do nothing.
    const top = await run.evaluate((b) => Math.round(b.closest('[data-sim]').querySelector('.g-screen').getBoundingClientRect().top));
    if (top > 844 * 0.55) findings.push(`/${p}/ simulator: after Run on a phone the result starts ${top}px down an 844px screen${how}`);
    await simPage.close();
  });
  await simCtx.close();
}

// Platform case-study pages: a link into another case, then Back, returns to the earlier
// case at the same scroll, and Forward returns to the jump. html scrolls smoothly, so every
// position is read once scrolling has stopped.
const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const settled = async (deskPage) => {
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const y = Math.round(await deskPage.evaluate(() => scrollY));
    if (y === last) return y;
    last = y;
    await deskPage.waitForTimeout(100);
  }
  return last;
};
const shownCase = (deskPage) => deskPage.evaluate(() => [...document.querySelectorAll('[data-case-panel]')].find((p) => !p.hidden)?.dataset.casePanel);
await threeAtATime(toolPages, async (p) => {
  const deskPage = await desk.newPage();
  deskPage.on('pageerror', (e) => findings.push(`/${p}/ back/forward error: ${e.message}`));
  await deskPage.goto(`${base}/${p}/`, { waitUntil: 'networkidle' });
  const start = await shownCase(deskPage);
  // The first visible link in the shown case that opens a different case.
  const link = await deskPage.evaluateHandle((start) => {
    const others = [...document.querySelectorAll('[data-case-panel]')].map((x) => x.dataset.casePanel).filter((c) => c !== start);
    return [...document.querySelectorAll('a[data-open-auto], a[href^="#"]')].find((a) => {
      const h = a.dataset.openAuto || a.getAttribute('href').slice(1);
      return others.some((c) => h === c || h.startsWith(`${c}-`)) && a.getBoundingClientRect().height > 0 && !a.closest('[hidden]');
    });
  }, start);
  if (!(await link.evaluate((a) => !!a))) { findings.push(`/${p}/ back/forward: no link from ${start} into another case`); return; }
  await link.evaluate((a) => window.scrollTo({ top: a.getBoundingClientRect().top + scrollY - 400, behavior: 'instant' }));
  const before = await settled(deskPage);
  await link.click();
  await settled(deskPage);
  const jumped = await shownCase(deskPage);
  await deskPage.goBack();
  await deskPage.waitForTimeout(300);
  const after = await settled(deskPage);
  const back = await shownCase(deskPage);
  await deskPage.goForward();
  await deskPage.waitForTimeout(300);
  await settled(deskPage);
  const forward = await shownCase(deskPage);
  if (jumped === start) findings.push(`/${p}/ back/forward: the link from ${start} did not open another case`);
  else if (back !== start || Math.abs(after - before) > 8) findings.push(`/${p}/ back/forward: Back showed ${back} at ${after}px, expected ${start} at ${before}px`);
  else if (forward !== jumped) findings.push(`/${p}/ back/forward: Forward showed ${forward}, expected ${jumped}`);
  // A quick change of mind: Back while the jump is still scrolling.
  await deskPage.goBack();
  await deskPage.waitForTimeout(300);
  const from = await settled(deskPage);
  await link.click();
  await deskPage.waitForFunction((y) => Math.abs(scrollY - y) > 1, from, { timeout: 5000, polling: 'raf' }).catch(() => {});
  await deskPage.waitForTimeout(150);
  await deskPage.goBack();
  await deskPage.waitForTimeout(300);
  const quick = await settled(deskPage);
  if (Math.abs(quick - from) > 8) findings.push(`/${p}/ back/forward: Back pressed while the jump was still scrolling landed at ${quick}px, expected ${from}px`);
  // Back and Forward in quick succession end at the jump, not at the place Back was restoring.
  await deskPage.goForward();
  await deskPage.waitForTimeout(300);
  const landing = await settled(deskPage);
  await deskPage.evaluate(() => { history.back(); window.addEventListener('popstate', () => setTimeout(() => history.forward(), 10), { once: true }); });
  await deskPage.waitForTimeout(600);
  const again = await settled(deskPage);
  if (Math.abs(again - landing) > 8) findings.push(`/${p}/ back/forward: Forward pressed right after Back ended at ${again}px, expected the jump at ${landing}px`);
  await deskPage.close();
});
// Reading on in a second business, story or platform and then reloading keeps the reader's place. The
// address names that view, and opening it as a link does would throw them back up to its heading. The same
// after following a link inside that business and pressing Back, when the page remembers the link's spot too.
await threeAtATime([...toolPages, 'apps', 'case-studies'], async (p) => {
  const page = await desk.newPage();
  page.on('pageerror', (e) => findings.push(`/${p}/ reload error: ${e.message}`));
  const readOnAndReload = async (when) => {
    await page.evaluate(() => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * 0.9, behavior: 'instant' }));
    const from = await settled(page);
    const { hash } = new URL(page.url());
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    const to = await settled(page);
    if (!hash) findings.push(`/${p}/ reload: ${when}, the address does not name the view`);
    else if (Math.abs(to - from) > 100) findings.push(`/${p}/ reload: ${when}, at ${hash}, ${from}px down, a reload moved the reader to ${to}px`);
  };
  await page.goto(`${base}/${p}/`, { waitUntil: 'networkidle' });
  await page.locator('[data-case-tab], button.tile[aria-controls], .tile[data-platform]').nth(1).click();
  await page.waitForLoadState('networkidle');
  await settled(page);
  await readOnAndReload('in the second view');
  if (toolPages.includes(p)) {
    await page.locator('[data-case-panel]:not([hidden]) a[data-open-auto]:visible').first().click();
    await settled(page);
    await page.goBack();
    await page.waitForTimeout(300);
    await settled(page);
    await readOnAndReload('after a link and Back');
  }
  await page.close();
});
await desk.close();
// Demo event dates on days around the holidays: every date ahead of today and within the five weeks the
// pages promise, in order, and never on a day the venue is shut (see `closed` in public/demos/site.js); the
// home page lists three, and the events page's count matches what it shows.
const shut = /^(24|25|31) Dec$|^1 Jan$|^4 Jul$/;
for (const today of ['2026-12-21T09:00:00', '2026-12-25T09:00:00', '2027-06-27T09:00:00', '2027-11-11T09:00:00', '2027-12-04T09:00:00']) {
  for (const path of ['/demos/little-fern/', '/demos/little-fern/events/', '/demos/wiggle-room/parties/']) {
    const p = await (await browser.newContext()).newPage();
    await p.clock.setFixedTime(new Date(today));
    await p.goto(base + path, { waitUntil: 'load' });
    const rows = await p.evaluate(() => [...document.querySelectorAll('[data-when]')].filter((li) => li.checkVisibility()).map((li) => ({ ahead: +li.dataset.ahead, day: li.querySelector('[data-day]').textContent + ' ' + li.querySelector('[data-month]').textContent.trim(), weekday: li.querySelector('.date small').textContent.trim() })));
    const thanksgiving = (r) => r.weekday === 'Thu' && /^2[2-8] Nov$/.test(r.day);
    rows.forEach((r, i) => {
      if (!(r.ahead >= 1 && r.ahead <= 35) || (i && r.ahead < rows[i - 1].ahead) || shut.test(r.day) || thanksgiving(r)) findings.push(`demo dates on ${today.slice(0, 10)}: ${path} shows ${r.weekday} ${r.day} (${r.ahead} days ahead)`);
    });
    if (!rows.length) findings.push(`demo dates: ${path} has no events`);
    if (path === '/demos/little-fern/' && rows.length !== 3) findings.push(`demo dates on ${today.slice(0, 10)}: the Little Fern home page lists ${rows.length} events, not 3`);
    const count = await p.evaluate(() => document.querySelector('[data-count]')?.textContent);
    if (count && +count !== rows.length) findings.push(`demo dates on ${today.slice(0, 10)}: ${path} says ${count} events and shows ${rows.length}`);
    await p.context().close();
  }
}
// The "Open now" line on the same holidays: shut all day, and the next opening skips a holiday.
for (const [today, want] of [['2027-01-01T12:00:00', 'Closed now, opens tomorrow at 9am'], ['2027-12-23T21:00:00', 'Closed now, opens Sunday at 10am'], ['2027-07-06T12:00:00', 'Open now until 6pm']]) {
  const p = await (await browser.newContext()).newPage();
  await p.clock.setFixedTime(new Date(today));
  await p.goto(`${base}/demos/wiggle-room/`, { waitUntil: 'load' });
  const said = await p.locator('[data-hours]').first().innerText();
  if (said !== want) findings.push(`demo hours on ${today}: "${said}", expected "${want}"`);
  await p.context().close();
}

await browser.close();
server.close();

const summary = `QA: ${pages.length} pages × ${viewports.length * 2} contexts, ${seenLinks.size} internal links, SEO audit on every page.`;
if (findings.length) {
  console.log('FINDINGS:\n' + findings.join('\n') + '\n' + summary);
  process.exit(1);
}
console.log('QA clean. ' + summary);
