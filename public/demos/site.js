// Small behaviours shared by the concept sites. Every block is a no-op on pages without its markup.
(() => {
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Mobile menu.
  const menu = document.querySelector('[data-menu]');
  const nav = document.getElementById('nav');
  if (menu && nav) {
    const set = (open) => {
      nav.classList.toggle('open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.textContent = open ? 'Close' : 'Menu';
    };
    menu.addEventListener('click', () => set(!nav.classList.contains('open')));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); menu.focus(); }
    });
  }

  // The days the venues are shut: Christmas Eve and Day, New Year's Eve and Day, July 4 and Thanksgiving.
  // Matches `closed` in scripts/demos/shared.mjs.
  const closed = (d) => {
    const m = d.getMonth();
    const n = d.getDate();
    return (m === 11 && (n === 24 || n === 25 || n === 31)) || (m === 0 && n === 1) || (m === 6 && n === 4) || (m === 10 && d.getDay() === 4 && n >= 22 && n <= 28);
  };

  // "Open now" pill. data-hours is [open, close] per weekday, Sunday first; null means closed.
  const hour = (h) => `${((Math.floor(h) + 11) % 12) + 1}${h % 1 ? ':30' : ''}${h < 12 ? 'am' : 'pm'}`;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  $$('[data-hours]').forEach((el) => {
    const hours = JSON.parse(el.dataset.hours);
    const now = new Date();
    const day = now.getDay();
    const t = now.getHours() + now.getMinutes() / 60;
    const today = !closed(now) && hours[day];
    if (today && t >= today[0] && t < today[1]) {
      el.textContent = `Open now until ${hour(today[1])}`;
      el.classList.add('is-open');
      return;
    }
    if (today && t < today[0]) { el.textContent = `Opens today at ${hour(today[0])}`; return; }
    for (let i = 1; i <= 7; i++) {
      const next = !closed(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)) && hours[(day + i) % 7];
      if (next) {
        el.textContent = `Closed now, opens ${i === 1 ? 'tomorrow' : days[(day + i) % 7]} at ${hour(next[0])}`;
        return;
      }
    }
  });

  // Event dates. A row with data-when="weekday,weeks" (0 = Sunday) happens on the next such weekday
  // after today, plus that many weeks, so a list never shows a date that has passed. The HTML carries
  // the dates from the day the pages were generated (eventDate in scripts/demos/shared.mjs, the same
  // sum); this replaces them and puts each list back in date order. The venue is shut on the big
  // holidays (`closed`, above), so an event that falls on one is off that week (data-off hides it), and
  // a list with data-limit shows only that many of the events that are on.
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const lists = new Set();
  $$('[data-when]').forEach((row) => {
    const [weekday, weeks] = row.dataset.when.split(',').map(Number);
    const now = new Date();
    const ahead = ((weekday - now.getDay() + 6) % 7) + 1 + weeks * 7;
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
    row.querySelector('[data-day]').textContent = String(d.getDate());
    row.querySelector('[data-month]').textContent = months[d.getMonth()];
    row.dataset.ahead = String(ahead);
    row.toggleAttribute('data-off', closed(d));
    lists.add(row.parentElement);
  });
  const isOff = (row) => row.hasAttribute('data-off');
  lists.forEach((list) => {
    // Events that are off go last, so the first row (which draws the list's top rule) is always shown.
    const rows = [...list.children].sort((a, b) => isOff(a) - isOff(b) || a.dataset.ahead - b.dataset.ahead);
    const limit = Number(list.dataset.limit) || rows.length;
    rows.forEach((row, i) => {
      if (i >= limit) row.setAttribute('data-off', '');
      list.append(row);
    });
  });
  // The count under a filtered list. The noun beside it follows the number, so one event is not "1 events".
  const countShown = (count) => {
    const scope = count.closest('[data-scope]') || document;
    const n = $$('[data-cat]', scope).filter((p) => !p.hidden && !isOff(p)).length;
    count.textContent = String(n);
    const noun = count.parentElement.querySelector('[data-count-noun]');
    if (noun) noun.textContent = n === 1 ? 'event' : 'events';
  };
  $$('[data-count]').forEach(countShown);

  // Tabs and filters. A [data-tabs] group holds buttons with data-tab; picking one shows the
  // [data-panel] that matches, shows [data-cat] items in that category ("all" shows every one),
  // and swaps the text of anything carrying a data-v-<tab> attribute (the pricing toggle).
  $$('[data-tabs]').forEach((group) => {
    const scope = group.closest('[data-scope]') || document;
    const buttons = $$('[data-tab]', group);
    const pick = (v) => {
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === v)));
      $$('[data-panel]', scope).forEach((p) => { p.hidden = p.dataset.panel !== v; });
      $$('[data-cat]', scope).forEach((p) => { p.hidden = v !== 'all' && p.dataset.cat !== v; });
      $$(`[data-v-${v}]`, scope).forEach((p) => { p.textContent = p.getAttribute(`data-v-${v}`); });
      const count = scope.querySelector('[data-count]');
      if (count) countShown(count);
    };
    buttons.forEach((b) => b.addEventListener('click', () => pick(b.dataset.tab)));
  });

  // Party estimator: a package (base price, kids included, price per extra kid), a guest count and add-ons.
  $$('[data-estimator]').forEach((form) => {
    const out = form.querySelector('[data-total]');
    const kidsOut = form.querySelector('[data-kids]');
    const note = form.querySelector('[data-note]');
    const calc = () => {
      const pack = form.querySelector('input[name=package]:checked');
      const kids = +form.elements.kids.value;
      const included = +pack.dataset.included;
      const extra = Math.max(0, kids - included);
      let total = +pack.dataset.base + extra * +pack.dataset.extra;
      $$('input[type=checkbox]:checked', form).forEach((c) => { total += +(c.dataset.flat || 0) + +(c.dataset.per || 0) * kids; });
      kidsOut.textContent = String(kids);
      out.textContent = `$${total.toLocaleString('en-US')}`;
      note.textContent = extra
        ? `Includes ${extra} extra ${extra === 1 ? 'child' : 'children'} at $${pack.dataset.extra} each.`
        : `Up to ${included} children are included in this package.`;
    };
    form.addEventListener('input', calc);
    form.addEventListener('submit', (e) => e.preventDefault());
    calc();
  });

  // Contact forms: these are concept sites, so nothing is sent anywhere.
  $$('[data-demo-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      form.hidden = true;
      const thanks = form.parentElement.querySelector('[data-thanks]');
      thanks.hidden = false;
      thanks.focus({ preventScroll: true });
      thanks.scrollIntoView({ block: 'nearest' });
    });
  });
})();
