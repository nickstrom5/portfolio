# AI Projects screenshots

The screenshots on the AI Projects page (`/apps/`). `src/data/showcase.ts`
names them as `/showcase/<file>`, and `src/components/showcase/Shot.astro`
finds the file here by name and serves it as AVIF at the sizes each device
frame needs, with WebP as the fallback (no JPEG copies are published).

- Add or replace a screenshot here, under the same file name the data uses.
- `clam-site.jpg`, `goodwalk-site.jpg` and `signalrig-site.jpg` are also the `cover` of their case studies, read
  from this folder. The older copies in `public/showcase/` are published but no page uses them.
- Like every image in the repo, these must carry no EXIF, XMP or IPTC
  metadata; `npm run build` and the pre-commit hook check.
