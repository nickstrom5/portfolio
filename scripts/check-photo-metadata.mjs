/**
 * Fails if any image in the repo still carries photo metadata (EXIF, XMP or
 * IPTC). Phone photos carry the GPS location where they were taken, and this
 * repo is public, so nothing with metadata may be committed or deployed.
 *
 *   node scripts/check-photo-metadata.mjs            every image file on disk
 *   node scripts/check-photo-metadata.mjs --staged   the images staged for the next commit
 *
 * Runs before every build (npm "prebuild", so the deploy fails too) and, with
 * --staged, as the git pre-commit hook in .githooks/. `npm run qa` runs it as
 * well. Add food photos with `npm run food:add`, which strips metadata; for any
 * other image, re-save it without metadata (sharp, Preview's Export, or
 * ImageOptim), and `git add` it again before committing.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const skip = new Set(['node_modules', '.git', 'dist', '.astro', '.vercel', '.next']);
const images = /\.(jpe?g|png|webp|avif|gif|tiff?|heic|heif)$/i;

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (images.test(e.name)) out.push(full);
  }
  return out;
}

/**
 * The images staged for the next commit, each with a way to read its staged copy. Git commits
 * what is staged, not the file on disk: a photo re-saved without metadata but not added again
 * would pass a check of the disk while the original, location included, went into the commit.
 * Both commands read git's index, which is also right for `git commit -a` and
 * `git commit <path>`, where git hands the hook a temporary one. The filter takes files that
 * are added, copied, modified, renamed or type-changed (a tracked link replaced by a real photo).
 */
function stagedImages() {
  const names = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => images.test(f));
  return names.map((name) => [name, () => execFileSync('git', ['show', `:${name}`], { cwd: root, maxBuffer: 268435456 })]);
}

/**
 * Returns one message per image that has metadata or can't be read. Checks every image file
 * on disk, or with `staged` only the images staged for the next commit, as git holds them.
 */
export async function findPhotoMetadata({ staged = false } = {}) {
  let list;
  if (staged) {
    try {
      list = stagedImages();
    } catch (e) {
      // Fail closed: if git cannot say what is staged, nothing was checked.
      return [`git could not list the staged images (${e.message})`];
    }
    // A commit with no image in it has nothing to check, so it does not need sharp either:
    // a checkout that has not run `npm ci` can still commit text.
    if (!list.length) return [];
  } else {
    list = walk(root).map((file) => [relative(root, file), () => file]);
  }
  let sharp;
  try {
    ({ default: sharp } = await import('sharp'));
  } catch {
    // Fail closed here too: without sharp no image can be checked.
    return ['sharp is not installed, so image metadata cannot be checked (run npm ci)'];
  }
  const problems = [];
  for (const [name, read] of list) {
    try {
      const m = await sharp(read()).metadata();
      const found = ['exif', 'xmp', 'iptc'].filter((k) => m[k]);
      if (found.length) problems.push(`${name}: has ${found.join(', ').toUpperCase()} metadata (may include GPS); re-save it without metadata`);
    } catch (e) {
      problems.push(`${name}: could not be read (${e.message}); convert it to JPEG or PNG without metadata`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const staged = process.argv.includes('--staged');
  const problems = await findPhotoMetadata({ staged });
  if (problems.length) {
    console.error('Photo metadata check failed:\n' + problems.map((p) => '  ' + p).join('\n'));
    // A fixed file has to be staged again, or the commit would still carry the old copy. Said only
    // when an image was the problem, not when sharp is missing or git could not list the files.
    if (staged && problems.some((p) => /re-save it|convert it/.test(p))) console.error('After re-saving an image, `git add` it again: the commit takes the staged copy, not the file on disk.');
    process.exit(1);
  }
  console.log(staged ? 'Photo metadata check: no EXIF, XMP or IPTC in any staged image.' : 'Photo metadata check: no EXIF, XMP or IPTC in any image.');
}
