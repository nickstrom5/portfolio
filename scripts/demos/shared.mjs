// Helpers shared by the concept sites under public/demos/.
//
// `target` holds where the sites are published: the origin, the footer credit, and anything
// wrapped around the site.
const portfolio = {
  name: 'portfolio',
  origin: 'https://work-with-nick.com',
  extraHead: '',
  top: '',
  bottom: '',
  credit: (name) =>
    `Concept site designed and built by <a href="https://work-with-nick.com/">Nick Soderstrom</a>. ${name} is a fictional business, so the names, prices and reviews here are placeholders.`,
};

export const target = portfolio;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * When an event happens. Events are not given dates, which would be in the past a few weeks after
 * the pages were written: each has a weekday (0 = Sunday) and a number of weeks, and happens on the
 * next such weekday after today plus that many weeks. The pages carry the dates as of the day they
 * were generated, and site.js works them out again in the browser ("Event dates" there uses the same
 * sum), so a visitor never sees a date that has passed. `ahead` is days from today, for sorting.
 * `off`: the venue is shut that day (see `closed`), so the event is not on that week.
 */
export function eventDate(weekday, weeks, from = new Date()) {
  const ahead = ((weekday - from.getDay() + 6) % 7) + 1 + weeks * 7;
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead);
  return { weekday: WEEKDAYS[weekday], day: d.getDate(), month: MONTHS[d.getMonth()], ahead, off: closed(d) };
}

/** Christmas Eve and Day, New Year's Eve and Day, July 4 and Thanksgiving. Same as `closed` in site.js. */
function closed(d) {
  const m = d.getMonth();
  const n = d.getDate();
  return (m === 11 && (n === 24 || n === 25 || n === 31)) || (m === 0 && n === 1) || (m === 6 && n === 4) || (m === 10 && d.getDay() === 4 && n >= 22 && n <= 28);
}

/**
 * An event list in date order, events that are off last and marked, and past `limit` marked too:
 * what site.js does in the browser, so the page reads the same without JavaScript.
 */
export function upcoming(events, limit = Infinity) {
  const sorted = [...events].sort((a, b) => a.when.off - b.when.off || a.when.ahead - b.when.ahead);
  return sorted.map((x, i) => ({ ...x, off: x.when.off || i >= limit }));
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Content-Security-Policy for the concept sites, as a <meta> tag (GitHub Pages cannot send headers).
// Nothing on these pages takes outside input, but they share the main site's address, so they get a
// policy too. The pages run one script (site.js) and load their own stylesheet and Google Fonts.
// style-src-attr allows the style attributes in the markup; img-src data: allows the data: favicon
// and the small drawings inside the stylesheets. The forms send nothing (method="dialog").
// If the fonts are ever served from this site, change the two Google sources to 'self' with them.
// `npm run qa` checks that every concept page has the policy ahead of any script or stylesheet.
const csp = "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; style-src-attr 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:; base-uri 'none'; form-action 'none'";

/**
 * <head> for a concept-site page. Concept sites are noindex and use their own fonts and CSS.
 * The policy comes straight after the charset: a <meta> policy only governs what follows it.
 */
export function head({ slug, title, desc, path, fonts, css, theme, icon }) {
  const fontLinks = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${fonts}">`;
  return `<meta charset="utf-8">
<meta http-equiv="content-security-policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${target.origin}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="theme-color" content="${theme}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}">
${fontLinks}
<link rel="stylesheet" href="${css}">${target.extraHead}
<script src="/demos/site.js" defer></script>`;
}

/** The line every concept site carries in its footer. */
export const conceptNote = (name) => target.credit(name);
