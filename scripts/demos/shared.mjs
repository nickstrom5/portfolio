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
 */
export function eventDate(weekday, weeks, from = new Date()) {
  const ahead = ((weekday - from.getDay() + 6) % 7) + 1 + weeks * 7;
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead);
  return { weekday: WEEKDAYS[weekday], day: d.getDate(), month: MONTHS[d.getMonth()], ahead };
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** <head> for a concept-site page. Concept sites are noindex and use their own fonts and CSS. */
export function head({ slug, title, desc, path, fonts, css, theme, icon }) {
  const fontLinks = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${fonts}">`;
  return `<meta charset="utf-8">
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
