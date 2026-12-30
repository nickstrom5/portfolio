/**
 * Deferred parts of the platform pages (/ghl/, /n8n/, /clickup/, /asana/,
 * /airtable/). Only one case shows at a time, so the HTML carries the first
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
 * Puts the page back at a saved scroll position, for Back and Forward. Back can come while the
 * jump it undoes is still scrolling, and the last of that movement lands after the first call
 * here, up to about 100px out; so it is set again over the next two frames, for as long as
 * `isCurrent` says no newer jump has come (a quick Forward). Leave `isCurrent` out on page load:
 * the browser then puts the reader back where they had read on to, and setting it again over the
 * next frames would undo that every time.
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
