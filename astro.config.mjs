// @ts-check
import { execFileSync } from 'node:child_process';
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { site } from './src/data/site';

// SITE_URL and BASE_PATH are only for previewing a fork on github.io (README, Deploying).
// Everywhere else the address is `site.url`.
const siteUrl = process.env.SITE_URL || site.url;
const base = process.env.BASE_PATH || '/';

// Source files behind each page, so the sitemap's <lastmod> is the date of the
// last commit that changed what the page says or shows: its own file and
// components, its data, its pictures. Stylesheets, scripts and shared pieces
// (nav, footer, closing band) are left out on purpose, because a restyle is not
// new content. A case study follows its own write-up (serialize, below).
// Needs full git history in CI.
/** @type {Record<string, string[]>} */
const pageSources = {
  '/': ['src/pages/index.astro', 'src/components/LiveRun.astro', 'src/lib/home-runs.ts', 'src/data/experience.ts', 'src/data/testimonials.json', 'src/data/site.ts', 'src/data/clients.json', 'src/data/caseStudies.ts', 'src/data/showcase.ts', 'src/data/ghl', 'src/data/clickup', 'src/data/asana', 'src/assets/nick-soderstrom.jpg', 'src/assets/showcase/eatsranked-chicago-home.jpg', 'src/assets/showcase/goodwalk-iphone-home.jpg', 'src/assets/showcase/cartworth-iphone-compare.jpg'],
  '/about/': ['src/pages/about.astro', 'src/data/personal.json', 'src/data/credentials.ts', 'src/data/site.ts', 'src/assets/nick-soderstrom.jpg'],
  '/apps/': ['src/pages/apps.astro', 'src/components/showcase', 'src/data/showcase.ts', 'src/data/caseStudies.ts', 'src/assets/showcase'],
  '/case-studies/': ['src/pages/case-studies.astro', 'src/data/caseStudies.ts', 'src/data/ghl', 'src/data/zapier', 'src/data/n8n', 'src/data/clickup', 'src/data/asana', 'src/data/airtable'],
  '/clickup/': ['src/pages/clickup.astro', 'src/components/clickup', 'src/data/clickup', 'src/assets/clickup'],
  '/clients/': ['src/pages/clients.astro', 'src/data/clients.json', 'src/data/testimonials.json', 'src/data/site.ts', 'src/content/projects'],
  '/contact/': ['src/pages/contact.astro', 'src/data/site.ts'],
  '/asana/': ['src/pages/asana.astro', 'src/components/asana', 'src/data/asana', 'src/assets/asana'],
  '/ghl/': ['src/pages/ghl.astro', 'src/components/ghl', 'src/data/ghl'],
  '/n8n/': ['src/pages/n8n.astro', 'src/components/n8n', 'src/data/n8n', 'src/assets/n8n'],
  '/zapier/': ['src/pages/zapier.astro', 'src/components/zapier', 'src/data/zapier'],
  '/airtable/': ['src/pages/airtable.astro', 'src/components/airtable', 'src/data/airtable'],
  '/resume/': ['src/pages/resume.astro', 'src/data/experience.ts', 'src/data/services.ts', 'src/data/site.ts'],
  '/work/': ['src/pages/work/index.astro', 'src/lib/categories.ts', 'src/content/projects', 'src/data/contracts.json', 'src/data/experience.ts', 'src/data/site.ts'],
};
/** @param {string[]} paths */
const lastCommit = (paths) => {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cI', '--', ...paths], { encoding: 'utf8' }).trim() || undefined;
  } catch {
    return undefined;
  }
};

export default defineConfig({
  site: siteUrl,
  base,
  trailingSlash: 'always',
  integrations: [
    sitemap({
      // /thanks/ and the noindex /food/ page stay out of the sitemap.
      filter: (page) => !page.includes('/thanks') && !page.includes('/food/') && !page.endsWith('.json'),
      serialize(item) {
        const path = new URL(item.url).pathname;
        const m = path.match(/^\/work\/([^/]+)\/$/);
        const src = m ? [`src/content/projects/${m[1]}.md`] : pageSources[path];
        const lastmod = src && lastCommit(src);
        if (lastmod) item.lastmod = lastmod;
        return item;
      },
    }),
  ],
  // Self-hosted Inter (latin variable subset, weights 400-800, SIL OFL) instead of Google Fonts.
  // display 'swap' so Inter always shows. 'optional' kept Arial for the whole page load whenever the
  // font missed its ~100ms window, which happened on first visits and after GitHub Pages' 10-minute
  // cache expired. The generated fallback is size-matched Arial, so the swap barely moves anything.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Inter',
      cssVariable: '--font-inter',
      display: 'swap',
      fallbacks: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      options: {
        variants: [{ src: ['./src/assets/fonts/inter-latin-var.woff2'], weight: '400 800', style: 'normal' }],
      },
    },
  ],
  build: { format: 'directory', inlineStylesheets: 'always' },
  // No page shows code blocks, so Shiki (which warns that its inline styles clash with the CSP below) stays off.
  markdown: { syntaxHighlight: false },
  // Renamed case studies keep their old URL working.
  redirects: {
    '/work/sales-org-zapier-hubspot-automation/': '/work/production-company-operations-lead/',
  },
  // Content-Security-Policy as a <meta> tag (GitHub Pages cannot send headers).
  // Astro hashes bundled scripts and styles itself; the two is:inline theme
  // scripts are hashed below. They sit early in <head>, before the <meta> policy,
  // on purpose: moved below it (into <body>) a slow connection could paint the
  // light theme first. They are static first-party code, so being outside a meta
  // policy costs nothing; QA allows exactly these two and fails on any other
  // script before the policy. If either is edited, recompute its hash;
  // `npm run qa` compares them, the browser does not.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self' https://formspree.io",
        // Cloudflare Web Analytics reports page views here (src/components/Analytics.astro).
        "connect-src 'self' https://formspree.io https://cloudflareinsights.com",
      ],
      scriptDirective: {
        resources: ["'self'", 'https://static.cloudflareinsights.com'],
        hashes: [
          'sha256-htx73Zx4L46jpbHrcdh+/riOTxDnEic9o6+JZKf+PU8=', // Base.astro theme script
          'sha256-7+7AWq7XfGD2rwhSmmyfxI/cWjETO1iSmENMs3kgPng=', // resume.astro theme script
        ],
      },
      styleDirective: { resources: [{ resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
});
