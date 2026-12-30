/**
 * Deferred parts of the platform pages (/ghl/, /zapier/, /n8n/, /clickup/,
 * /asana/, /airtable/). Only one case shows at a time, so the HTML carries the first
 * case in full except its later workflows; every other diagram, simulator,
 * demo and build-notes block is an empty [data-part] slot (Part.astro), filled
 * from <page>/parts/<case>.json when its case or workflow is opened. Each
 * case's name, intro and workflow summaries stay in the HTML for search
 * engines and for anyone without JavaScript.
 */

/** Whether a page sends a part in its HTML: the first case's parts, except workflows after its first. */
export const inFull = (caseIndex: number, workflowIndex = 0) => caseIndex === 0 && workflowIndex === 0;

/** Fetches a parts file and puts each part into its slot; resolves with the elements added. */
async function fillParts(href: string): Promise<Element[]> {
  const res = await fetch(href);
  if (!res.ok) throw new Error(`${href}: HTTP ${res.status}`);
  const { parts } = (await res.json()) as { parts: Record<string, string> };
  const added: Element[] = [];
  for (const [id, html] of Object.entries(parts)) {
    const slot = document.querySelector(`[data-part="${CSS.escape(id)}"]`);
    if (!slot) continue;
    // A template parses without running anything or loading images until the part is placed.
    const t = document.createElement('template');
    t.innerHTML = html;
    added.push(...t.content.children);
    slot.replaceWith(t.content);
  }
  return added;
}

/**
 * A press on a simulator's button before that simulator has started (its case's data still on
 * the way) is not lost: the case loads, and the press is made again once the simulator is up.
 * If the case can't be loaded, the simulator says so where its clock is, and to screen readers;
 * the browser keeps a failed script import, so only a reload can fix it.
 * `isStarted` says whether a [data-sim] element has its simulator yet.
 */
export function pressWhenStarted(isStarted: (sim: HTMLElement) => boolean, ensureCase: (caseId: string) => Promise<void>) {
  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-sim] button') : null;
    const sim = btn?.closest<HTMLElement>('[data-sim]');
    const caseId = sim?.dataset.case;
    if (!btn || !sim || !caseId || isStarted(sim)) return;
    const fail = () => {
      if (isStarted(sim)) return;
      const msg = 'This demo didn’t load. Check your connection, then reload the page.';
      const a = sim.querySelector('[data-announce]');
      if (a) a.textContent = msg;
      const el = sim.querySelector('[data-elapsed]');
      if (el) el.textContent = msg;
    };
    void ensureCase(caseId).then(() => (isStarted(sim) ? btn.click() : fail()), fail);
  });
}

/**
 * The same for a case's test form. Sent before the form has started, it keeps its answers, looks
 * busy while the case loads, and is sent again once the form is up. If the case can't be loaded,
 * the form says so. Sending moves the page and the focus to the result, so a visitor who has
 * since changed an answer, followed a link or scrolled on is left alone: the form is ready, and
 * they press again.
 * `isStarted` says whether a form's demo ([data-demo] or [data-form-demo]) is up.
 * Every such form also needs method="dialog": without a method, a press before this script has
 * run reloads the page with the visitor's answers in its address.
 */
export function submitWhenStarted(isStarted: (demo: HTMLElement) => boolean, ensureCase: (caseId: string) => Promise<void>) {
  document.addEventListener('submit', (e) => {
    const form = e.target instanceof HTMLFormElement ? e.target : null;
    const demo = form?.closest<HTMLElement>('[data-demo], [data-form-demo]');
    const caseId = demo?.dataset.demo ?? demo?.dataset.formDemo;
    if (!form || !demo || !caseId || isStarted(demo)) return;
    e.preventDefault();
    if (form.getAttribute('aria-busy') === 'true') return; // already waiting to be sent
    const pressed = { address: location.href, y: window.scrollY };
    const stillHere = () => {
      if (location.href !== pressed.address) return false; // a link, a tab or another business
      if (Math.abs(window.scrollY - pressed.y) < 50) return true;
      // Scrolling within the demo, down to where the result will show, is not leaving it.
      const { top, bottom } = demo.getBoundingClientRect();
      const middle = window.innerHeight / 2;
      return top < middle && bottom > middle;
    };
    const stopWaiting = () => form.removeAttribute('aria-busy');
    form.setAttribute('aria-busy', 'true');
    form.addEventListener('input', stopWaiting, { once: true });
    const done = () => {
      form.removeEventListener('input', stopWaiting);
      if (form.getAttribute('aria-busy') !== 'true') return;
      stopWaiting();
      if (isStarted(demo)) {
        if (stillHere()) form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
        return;
      }
      const error = form.querySelector<HTMLElement>('[role="alert"]');
      if (!error) return;
      error.textContent = 'This form didn’t load. Check your connection, then reload the page.';
      error.hidden = false;
    };
    void ensureCase(caseId).then(done, done);
  });
}

/**
 * Puts the page back at a saved scroll position, for Back, Forward and a reload. Back can come
 * while the jump it undoes is still scrolling, and on a reload the browser is itself scrolling back
 * to where the reader was; the last of that movement lands after the first call here, 100px out or
 * more. So it is set again over the next two frames, for as long as `isCurrent` says no newer jump
 * has come (a quick Forward). Leave `isCurrent` out when a page loads and all that is known is where
 * a link was pressed: the reader may have read on since, and the browser puts them back there.
 */
export function restoreScroll(y: number, isCurrent?: () => boolean) {
  const put = () => window.scrollTo({ top: y, behavior: 'instant' }); // html has scroll-behavior: smooth
  put();
  if (!isCurrent) return;
  requestAnimationFrame(() => {
    if (!isCurrent()) return;
    put();
    requestAnimationFrame(() => isCurrent() && put());
  });
}

/** A test form after a send that failed: a field's red outline goes as soon as it is fixed, and the message once nothing is left to fix. */
export function clearWhenFixed(form: HTMLFormElement, error: HTMLElement) {
  const fixed = (e: Event) => {
    const input = e.target as HTMLInputElement | HTMLSelectElement;
    const v = input.value?.trim() ?? '';
    if (input.getAttribute('aria-invalid') !== 'true' || !v || (input.type === 'email' && !/^\S+@\S+\.\S+$/.test(v))) return;
    input.removeAttribute('aria-invalid');
    if (!form.querySelector('[aria-invalid="true"]')) error.hidden = true;
  };
  form.addEventListener('input', fixed);
  form.addEventListener('change', fixed);
}

/** A test form's answers, as a readable list of question and answer. */
export function fillAnswers(list: HTMLElement, rows: [string, string][]) {
  list.replaceChildren(
    ...rows.map(([label, answer]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      const shown = answer.length > 140 ? `${answer.slice(0, 139)}…` : answer || '(left blank)';
      dd.textContent = shown.replaceAll(' ·', '\u00a0·'); // a line never starts with "·"
      row.append(dt, dd);
      return row;
    }),
  );
}

/**
 * Two columns: a sent form shrinks to its thank-you card, so the result beside it can end up above or
 * below the screen. Brings the result into view, and leaves the page alone when it is already there.
 */
export function showSent(result: HTMLElement) {
  const { top, bottom, height } = result.getBoundingClientRect();
  const fits = height <= window.innerHeight - 96; // the header (80px) and a little air
  if (top >= 80 && (fits ? bottom <= window.innerHeight : top <= window.innerHeight / 2)) return;
  result.scrollIntoView({ block: fits && top >= 80 ? 'end' : 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * Keeps the newest log line and the step a run just reached in view. The log and the capped diagram
 * scroll, never the page. `from` is how far down the diagram's box the step lands. Reading sizes makes
 * the browser lay the page out again, so call this once per picture on screen, not once per log line.
 */
export function followRun(log: HTMLElement, diagram: HTMLElement | null, step: HTMLElement | null, { from = 1 / 3, smooth = false } = {}) {
  log.scrollTop = log.scrollHeight;
  const body = diagram?.querySelector<HTMLElement>('.g-canvas-body');
  if (!step || !body || body.scrollHeight <= body.clientHeight + 4) return;
  const top = step.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - body.clientHeight * from;
  body.scrollTo({ top: Math.max(0, top), behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
}

/** One-column layouts: the log sits below the controls, so a press on Run or Skip brings it up and visibly does something. */
export function showScreen(root: HTMLElement) {
  if (!window.matchMedia('(max-width: 960px)').matches) return;
  const screen = root.querySelector<HTMLElement>('.g-screen');
  if (!screen || screen.getBoundingClientRect().top <= window.innerHeight * 0.55) return;
  screen.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Where keepLogInView last left each simulator's column, to tell its own scrolling from the visitor's. */
const leftAt = new WeakMap<HTMLElement, number>();

/**
 * Two columns: the simulator's column is one screen tall and scrolls by itself, so a run's log
 * grows below its visible edge. Scrolls the column (never the page) until the end of the log
 * shows, and stops with the buttons at the top. `following` is for a run's later steps: a visitor
 * who has scrolled the column since the last one is left alone until the run ends.
 * On one-column layouts the column does not scroll, and this does nothing.
 */
export function keepLogInView(root: HTMLElement, following = false) {
  const col = root.closest<HTMLElement>('.gx-lab-sim');
  const screen = root.querySelector<HTMLElement>('.g-screen');
  const controls = root.querySelector<HTMLElement>('.g-controls');
  if (!col || !screen || !controls) return;
  const was = leftAt.get(col);
  if (following && was !== undefined && Math.abs(col.scrollTop - was) > 1) return;
  if (col.scrollHeight > col.clientHeight) {
    const box = col.getBoundingClientRect();
    const over = screen.getBoundingClientRect().bottom - Math.min(box.bottom, window.innerHeight);
    const room = controls.getBoundingClientRect().top - box.top - parseFloat(getComputedStyle(col).paddingTop);
    if (over > 0 && room > 0) col.scrollTop += Math.min(over + 8, room);
  }
  leftAt.set(col, col.scrollTop);
}

/**
 * One loader per page. `ensure(caseId)` fetches a case's parts once, hands the
 * elements added to `onFill` (to wire up tabs, simulators and so on), and
 * resolves whether or not the fetch worked; after a failure the slots say so
 * and the next call tries again. `need` does the same only when one of the
 * case's empty slots is showing, so hidden workflows wait until they're opened.
 */
export function partsLoader(href: (caseId: string) => string, onFill: (caseId: string, added: Element[]) => void) {
  const loading = new Map<string, Promise<void>>();
  const slots = (caseId: string) => document.querySelectorAll<HTMLElement>(`[data-part^="${CSS.escape(caseId)}/"]`);
  const ensure = (caseId: string): Promise<void> => {
    if (!slots(caseId).length) return Promise.resolve();
    let p = loading.get(caseId);
    if (!p) {
      p = fillParts(href(caseId)).then(
        (added) => onFill(caseId, added),
        () => {
          loading.delete(caseId);
          slots(caseId).forEach((s) => (s.textContent = 'This part didn’t load. Check your connection, then open it again.'));
        },
      );
      loading.set(caseId, p);
    }
    return p;
  };
  const need = (caseId: string) => ([...slots(caseId)].some((s) => !s.closest('[hidden]')) ? ensure(caseId) : Promise.resolve());
  return { ensure, need };
}
