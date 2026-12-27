/**
 * Text that should never break inside itself: spaces become no-break spaces and
 * hyphens no-break hyphens. Used for the links under the tool pages' cards, where a wrap
 * split names ("Monday slides / chase", "check- / ins").
 */
export const keepWhole = (s: string) => s.replaceAll(' ', '\u00a0').replaceAll('-', '\u2011');

/** A short formatted value that must stay on one line: a time ("2:14 PM"), a duration ("5.5 s"), a count ("3 tasks"). */
export const noBreak = (s: string) => s.replaceAll(' ', '\u00a0');

/**
 * In running text, a number stays with the unit after it ("3 bedrooms", "24 hours"), a range stays
 * whole ("6–12 weeks"), and so does a phone number ("(312) 555-0199", "614-555-0100").
 */
export const keepUnits = (s: string) =>
  s
    .replace(/(\S)–(?=\S)/g, '$1–\u2060')
    .replace(/(\d\+?) (?=(?:bedrooms?|weeks?|days?|hours?|hrs?|minutes?|min|seconds?|months?|years?|AM|PM)\b)/g, '$1\u00a0')
    .replace(/(\(\d{3}\)|\b\d{3})([ -])(\d{3})-(\d{4})\b/g, (_, a, sep, b, c) => `${a}${sep === ' ' ? '\u00a0' : '\u2011'}${b}\u2011${c}`);

/** A parenthetical stays whole when its line wraps: "… startup / (San Francisco Bay Area)", not "(San / Francisco Bay Area)". */
export const keepParens = (s: string) => s.replace(/\([^)]*\)/g, (m) => m.replaceAll(' ', '\u00a0'));

// Phrases a balanced title must not split ("a dog / walk tracker", "$99 / websites", "Video / Production").
const KEEP_TOGETHER = ['a dog walk tracker', '$99 websites', 'Video Production'];

/**
 * A case-study title as shown in a heading or on a card. A phrase compound stays whole when the
 * title wraps ("fold-to-focus", not "fold-to- / focus"); a two-part one like "community-space" may
 * still break at its hyphen, which keeps long titles narrow on phones. The phrases above keep
 * their spaces too, and an article after a colon stays with the word after it ("Clam: / a
 * fold-to-focus app", not "Clam: a / fold-to-focus app").
 */
export const displayTitle = (title: string) =>
  KEEP_TOGETHER.reduce(
    (t, phrase) => t.replace(phrase, phrase.replaceAll(' ', '\u00a0')),
    title.replace(/\w+(?:-\w+){2,}/g, (w) => w.replaceAll('-', '\u2011')),
  ).replace(/: (an?|the) /g, ': $1\u00a0');

/** A short title that wraps keeps its last two words together: "Grilled / chicken souvlaki", not "Grilled chicken / souvlaki". */
export const tieLast = (s: string) => s.replace(/ (?=\S+$)/, '\u00a0');

/**
 * "OFFX · Office Experience Company" as parts for inline-block spans: each part wraps inside
 * itself only when it is wider than its line, and the dot stays at the end of its part.
 */
export const dotParts = (s: string) => s.split(' · ').map((part, i, all) => (i < all.length - 1 ? `${part} ·` : part));

/** "Booked → Inspected" may wrap after its arrow but never before it: a line must not start with "→". */
export const keepArrows = (s: string) => s.replaceAll(' →', '\u00a0→');

/**
 * A list inside one settings value. Pairs ("Studio → $110 to $140 · 2 bedrooms → …") get a line each
 * (the value's element keeps line breaks); in any other list a line never starts with "·".
 */
export const keepPairs = (s: string) => (s.includes(' → ') ? s.replaceAll(' · ', '\n').replaceAll(' to $', '\u00a0to\u00a0$') : s.replaceAll(' ·', '\u00a0·'));

/** A field name ("Trigger › Title") stays on one line; a long one may wrap, but not before its last word. */
export const keepToken = (s: string) => (s.length < 26 ? noBreak(s) : tieLast(s));
