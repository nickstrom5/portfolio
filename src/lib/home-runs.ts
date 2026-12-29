/**
 * The three automation runs the home page plays. Each is one real run of the first case, first
 * automation and first sample on its tool page, made by that page's own simulator at build
 * time, so what plays here can never drift from what the full demo does.
 */
import { cases as ghlCases } from '@/data/ghl';
import { cases as clickupCases } from '@/data/clickup';
import { cases as asanaCases } from '@/data/asana';
import { formatDuration as ghlDuration, formatTime as ghlTime, simulate as ghlSimulate } from '@/lib/ghl/engine';
import { formatDuration as clickupDuration, formatTime as clickupTime, simulate as clickupSimulate } from '@/lib/clickup/engine';
import { describeAction, formatTime as asanaTime, simulate as asanaSimulate } from '@/lib/asana/engine';
import { keepUnits, noBreak } from '@/lib/keep-whole';

export interface RunStep {
  /** "Right away", "2 min later". */
  when: string;
  /** Who or what acts: "Alert to Maya Ortiz", "Automation", "Dana replies". */
  who: string;
  /** How the step is drawn: a note to the team, a message going out, one coming in, a change, a person. */
  kind: 'note' | 'out' | 'in' | 'change' | 'person';
  title?: string;
  body: string;
}

export interface HomeRun {
  id: 'ghl' | 'clickup' | 'asana';
  /** Tab label: what arrives. */
  tab: string;
  /** The same in one word, for the narrowest phones. */
  tabShort: string;
  tool: string;
  /** Clock time the run starts. */
  at: string;
  /** What starts it, as one sentence. */
  trigger: string;
  steps: RunStep[];
  /** Where things stand when the run ends. */
  end: string;
  href: string;
  /** What the full page holds, for the link under the run. */
  more: string;
}

const MAX_STEPS = 5;

function ghlRun(): HomeRun {
  const cases = ghlCases.filter((c) => c.automations.length > 0);
  const c = cases[0];
  const auto = c.automations[0];
  const run = ghlSimulate(auto, auto.scenarios[0], c.business.sampleContact, c.business.env);
  const lead = run.contact.firstName || 'The lead';
  const owner = run.contact.assignedTo ? c.business.env.users[run.contact.assignedTo]?.name.split(' ')[0] : undefined;
  const steps = run.steps
    .filter((s) => s.message)
    .slice(0, MAX_STEPS)
    .map((s): RunStep => {
      const m = s.message!;
      const when = s.t === run.start ? 'Right away' : `${noBreak(ghlDuration(s.t - run.start))} later`;
      if (m.channel === 'sms') return m.direction === 'in' ? { when, who: `${lead} replies`, kind: 'in', body: m.body } : { when, who: `Text to ${lead}`, kind: 'out', body: m.body };
      // The paragraph after the greeting says what the email is for.
      if (m.channel === 'email') return { when, who: `Email to ${lead}`, kind: 'out', title: m.subject, body: keepUnits(m.body.split('\n\n')[1] ?? m.body) };
      return { when, who: `Alert to ${(m.to ?? 'the team').replace(/ \(.*\)$/, '')}`, kind: 'note', title: m.subject, body: keepUnits(m.body) };
    });
  return {
    id: 'ghl',
    tab: 'New lead',
    tabShort: 'Lead',
    tool: 'GoHighLevel',
    at: noBreak(ghlTime(run.start)),
    trigger: `${lead} fills in ${c.business.name}’s website form.`,
    steps,
    end: run.outcome === 'stopped' ? `${lead} replied, so the automatic messages stop${owner ? ` and ${owner} takes it from here` : ' and a person takes it from here'}.` : 'The follow-up runs on from here.',
    href: '/ghl',
    more: `${cases.reduce((n, x) => n + x.automations.length, 0)} workflows for ${cases.length} sample businesses`,
  };
}

function clickupRun(): HomeRun {
  const cases = clickupCases.filter((c) => c.processes.length > 0);
  const c = cases[0];
  const proc = c.processes[0];
  const run = clickupSimulate(proc, proc.scenarios[0], c.workspace);
  const steps = run.steps
    .filter((s) => s.kind === 'action' || (s.kind === 'event' && s !== run.steps[0]))
    .slice(0, MAX_STEPS)
    .map((s): RunStep => {
      const when = s.t === run.start ? 'Right away' : `${noBreak(clickupDuration(s.t - run.start))} later`;
      if (s.kind === 'event') return { when, who: 'A person', kind: 'person', body: s.title };
      if (s.message) return { when, who: s.message.kind === 'chat' ? `Chat, ${s.message.from}` : 'Comment on the task', kind: 'note', body: keepUnits(s.message.body) };
      // No calendar dates: "1 day after trigger date", not the sample week's Tuesday.
      const detail = (s.detail ?? '').replace(/: (Mon|Tue|Wed|Thu|Fri|Sat|Sun), \w+ \d+(, \d{4})?/, '');
      return { when, who: 'Automation', kind: 'change', title: s.title, body: detail };
    });
  return {
    id: 'clickup',
    tab: 'Project request',
    tabShort: 'Project',
    tool: 'ClickUp',
    at: noBreak(clickupTime(run.start)),
    trigger: `${proc.scenarios[0].task.name} sends ${c.workspace.name}’s Form.`,
    steps,
    end: 'The request has an owner and a reply-by date before anyone opens ClickUp.',
    href: '/clickup',
    more: `${cases.reduce((n, x) => n + x.processes.reduce((k, p) => k + p.automations.length, 0), 0)} Automations for ${cases.length} sample teams`,
  };
}

function asanaRun(): HomeRun {
  const c = asanaCases[0];
  const auto = c.automations[0];
  const people = Object.fromEntries(c.org.team.map((p) => [p.key, { name: p.name }]));
  const scenario = auto.scenarios[0];
  const run = asanaSimulate(c.automations, scenario, auto.automation.project, people);
  const path = auto.automation.paths?.find((p) => run.paths.includes(`${auto.id}:${p.id}`));
  const requester = scenario.task.requester ? people[scenario.task.requester]?.name.split(' ')[0] : 'Someone';
  const steps = (path?.actions ?? auto.automation.actions).slice(0, MAX_STEPS).map((x): RunStep => {
    const d = describeAction(x, people);
    const body = x.type === 'subtasks' ? x.items.map((s) => noBreak(s.name).replaceAll('-', '\u2011')).join('\u00a0· ') : d.summary;
    return { when: 'Same minute', who: 'Automation', kind: 'change', title: d.kind, body };
  });
  return {
    id: 'asana',
    tab: 'Creative request',
    tabShort: 'Creative',
    tool: 'Asana',
    at: noBreak(asanaTime(run.start)),
    trigger: `${requester} submits “${scenario.task.name}” to ${c.org.name}’s creative team.`,
    steps,
    end: 'Before anyone opens the board, the request has an owner, a deadline and its checklist.',
    href: '/asana',
    more: `${asanaCases.reduce((n, x) => n + x.automations.length, 0)} automations for ${asanaCases.length} sample teams`,
  };
}

export const homeRuns = (): HomeRun[] => [ghlRun(), clickupRun(), asanaRun()];
