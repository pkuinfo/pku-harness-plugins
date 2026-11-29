import { similarity, type KV } from '@pku-harness/sdk';
import { z } from 'zod';

import { AS_USUAL, isChoice, isNavigation, keepLabel, mentions } from './choices';

/**
 * Playbooks: what Copilot learns from a run in one app (docs/SELF-EVOLVING.md §4.1). A run's trace
 * (every action with the label it acted on and the screens before and after) is compiled without
 * the model into the taps that got the task done, the choices made (and whether the user named
 * them), and the dead ends; the next run of the same kind of task replays it (replay.ts) instead of
 * exploring. Pure except load/save.
 */

export const traceStep = z.object({
  op: z.enum(['launch', 'tap', 'type', 'submit', 'scroll', 'back', 'setProgress', 'user']),
  app: z.string().nullable(),
  label: z.string().max(40).optional(),
  resourceId: z.string().max(60).nullable().optional(),
  siblings: z.array(z.string().max(40)).max(8).optional(),
  text: z.string().max(60).optional(),
  direction: z.enum(['up', 'down']).optional(),
  value: z.number().optional(),
  /** Signatures of the screen before and after (app + its first texts). */
  before: z.string().max(120),
  after: z.string().max(120).nullable(),
  ok: z.boolean(),
  changed: z.boolean().nullable().optional(),
  /** The tap was judged a payment or submit and handed over instead. */
  money: z.boolean().optional(),
  /** Part of a replay. */
  replayed: z.boolean().optional(),
});
export type TraceStep = z.infer<typeof traceStep>;

export const runTrace = z.object({
  sessionId: z.string(),
  /** The chat turn this run belongs to: a phone session outlives a chat, a run doesn't. */
  run: z.string().optional(),
  startedAt: z.number(),
  task: z.string().max(24).optional(),
  steps: z.array(traceStep).max(400),
  calls: z.number().int(),
  handedOff: z.boolean(),
  /** Tapped by screenshot coordinates somewhere: no labels, so nothing is learned. */
  blind: z.boolean().optional(),
  replayed: z.object({ playbookId: z.string(), reached: z.number().int(), of: z.number().int() }).optional(),
});
export type RunTrace = z.infer<typeof runTrace>;

const choice = z.object({ group: z.array(z.string().max(40)).max(8), picked: z.string().max(40), source: z.enum(['user', 'agent']) });
export const playbookStep = z.discriminatedUnion('op', [
  z.object({ op: z.literal('launch'), app: z.string() }),
  z.object({ op: z.literal('tap'), label: z.string().max(40), resourceId: z.string().max(60).nullable(), choice: choice.optional() }),
  z.object({ op: z.literal('type'), label: z.string().max(40).nullable(), resourceId: z.string().max(60).nullable(), value: z.string().max(60), submit: z.boolean() }),
  z.object({ op: z.literal('scroll'), direction: z.enum(['up', 'down']), until: z.string().max(40) }),
  z.object({ op: z.literal('back') }),
  z.object({ op: z.literal('setProgress'), label: z.string().max(40), value: z.number() }),
  /** Always the last step: the user pays, logs in or confirms. Replay never runs it. */
  z.object({ op: z.literal('handoff') }),
]);
export type PlaybookStep = z.infer<typeof playbookStep>;

const run = z.object({ calls: z.number(), ms: z.number() });
export const playbook = z.object({
  id: z.string(),
  app: z.string(),
  task: z.string().max(24),
  steps: z.array(playbookStep).max(40),
  avoid: z.array(z.string().max(40)).max(8),
  version: z.number().int(),
  history: z.array(z.object({ version: z.number().int(), steps: z.array(playbookStep), at: z.number() })).max(3),
  stats: z.object({ runs: z.number().int(), replays: z.number().int(), uiChanged: z.number().int(), first: run, last: run.extend({ replayed: z.number() }), best: run }),
  createdAt: z.number(),
  updatedAt: z.number(),
  lastUsedAt: z.number(),
  /** The run this version came from: compiling the same run again replaces instead of merging. */
  sessionId: z.string(),
});
export type Playbook = z.infer<typeof playbook>;

export const MAX_PLAYBOOKS = 60;
const MAX_STEPS = 40;
const KEY = 'playbooks';

export async function loadPlaybooks(kv: KV): Promise<Playbook[]> {
  const raw = await kv.get(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => { const r = playbook.safeParse(p); return r.success ? [r.data] : []; });
}
export const savePlaybooks = (kv: KV, items: Playbook[]) => kv.set(KEY, items);

/** Not used for this long, a playbook goes: the app has likely changed, and the user's habits too. */
export const UNUSED_MS = 90 * 24 * 60 * 60_000;
export const fresh = (items: Playbook[], now: number) => items.filter((p) => now - p.lastUsedAt < UNUSED_MS);
export async function pruneUnused(kv: KV, now = Date.now()) {
  const items = await loadPlaybooks(kv);
  const kept = fresh(items, now);
  if (kept.length !== items.length) await savePlaybooks(kv, kept);
}

/** Compiled from a trace, before it is merged into a stored playbook. */
export type Compiled = { app: string; steps: PlaybookStep[]; avoid: string[] };

/**
 * The taps that got the task done. Dead ends are dropped: a tap the run backed out of (the back
 * landed on the screen the tap started from) goes to `avoid`, never to the steps. Scrolls are kept
 * only when a tap followed them. A tap judged a payment ends the playbook with a handoff step.
 * [userText]: the user's own words this turn; a choice they name is theirs (`source: 'user'`).
 */
export function compile(trace: RunTrace, userText?: string): Compiled | null {
  if (trace.blind) return null;
  const kept: TraceStep[] = [];
  const avoid: string[] = [];
  let ended = false;
  for (const step of trace.steps) {
    if (ended) break;
    if (step.money) { ended = true; break; }
    if (!step.ok) continue;
    if (step.op === 'back') {
      // Unwind to the step that started on the screen the back landed on.
      const at = kept.findLastIndex((s) => s.before === step.after);
      if (at >= 0 && step.after) {
        for (const dropped of kept.splice(at)) if (dropped.op === 'tap' && dropped.label && !avoid.includes(dropped.label)) avoid.push(dropped.label);
        continue;
      }
    }
    // A tap that changed nothing did nothing, unless it picked an option (the screen's text can stay the same).
    if (step.op === 'tap' && step.changed === false && !(step.label && isChoice(step.label, step.siblings ?? []))) continue;
    kept.push(step);
  }
  const steps: PlaybookStep[] = [];
  let scroll: 'up' | 'down' | null = null;
  for (const step of kept) {
    if (step.op === 'scroll') { scroll = step.direction ?? 'down'; continue; }
    if (step.op === 'launch' && step.app) { steps.push({ op: 'launch', app: step.app }); scroll = null; continue; }
    if (step.op === 'back') { steps.push({ op: 'back' }); scroll = null; continue; }
    const label = keepLabel(step.label);
    const resourceId = step.resourceId ?? null;
    if (!label && !resourceId) { scroll = null; continue; }
    if (scroll && label) steps.push({ op: 'scroll', direction: scroll, until: label });
    scroll = null;
    if (step.op === 'tap' || step.op === 'user') {
      if (!label) continue;
      const siblings = (step.siblings ?? []).flatMap((s) => keepLabel(s) ?? []);
      const pick = isChoice(label, siblings)
        ? { group: siblings.length ? siblings : [label], picked: label, source: step.op === 'user' || mentions(userText, label) ? 'user' as const : 'agent' as const }
        : undefined;
      steps.push({ op: 'tap', label, resourceId, ...(pick ? { choice: pick } : {}) });
    } else if (step.op === 'type' && step.text) {
      const value = keepLabel(step.text);
      if (value) steps.push({ op: 'type', label, resourceId, value, submit: false });
    } else if (step.op === 'submit') {
      const last = steps.at(-1);
      if (last?.op === 'type') last.submit = true;
    } else if (step.op === 'setProgress' && label && step.value != null) {
      steps.push({ op: 'setProgress', label, value: step.value });
    }
  }
  if (trace.handedOff || ended) steps.push({ op: 'handoff' });
  const app = mostUsedApp(trace);
  if (!app || steps.filter((s) => s.op !== 'launch' && s.op !== 'handoff').length < 1) return null;
  if (steps[0]?.op !== 'launch') steps.unshift({ op: 'launch', app });
  return { app, steps: steps.slice(0, MAX_STEPS), avoid: avoid.slice(0, 8) };
}

function mostUsedApp(trace: RunTrace): string | null {
  const counts = new Map<string, number>();
  for (const s of trace.steps) if (s.app && s.ok) counts.set(s.app, (counts.get(s.app) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const id = (now: number) => `pb${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const taskKey = (p: Pick<Playbook, 'app' | 'task'>) => `${p.app} ${p.task}`;

/**
 * Store a compiled run. The same run compiled again (handoff, then end) replaces its version.
 * Otherwise the playbook of the same app and kind of task gets a new version when this run went
 * another way (a replay that stopped and was finished by the model, or a shorter path); the old
 * steps stay in `history` (≤ 3). A new kind of task adds a playbook; past the cap the least
 * recently used one goes.
 */
export function upsert(items: Playbook[], c: Compiled, o: { task: string; sessionId: string; calls: number; ms: number; replayed?: RunTrace['replayed']; now: number }): { items: Playbook[]; playbook: Playbook } {
  const thisRun = { calls: o.calls, ms: o.ms };
  const same = items.find((p) => p.sessionId === o.sessionId)
    ?? (o.replayed ? items.find((p) => p.id === o.replayed!.playbookId) : undefined)
    ?? items.find((p) => p.app === c.app && similarity(taskKey(p), `${c.app} ${o.task}`) >= 0.5);
  if (!same) {
    const created: Playbook = {
      id: id(o.now), app: c.app, task: o.task, steps: c.steps, avoid: c.avoid, version: 1, history: [],
      stats: { runs: 1, replays: 0, uiChanged: 0, first: thisRun, last: { ...thisRun, replayed: 0 }, best: thisRun },
      createdAt: o.now, updatedAt: o.now, lastUsedAt: o.now, sessionId: o.sessionId,
    };
    const next = [created, ...items].sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, MAX_PLAYBOOKS);
    return { items: next, playbook: created };
  }
  const rerun = same.sessionId === o.sessionId;
  const replayedAll = !!o.replayed && o.replayed.reached >= o.replayed.of;
  const changed = JSON.stringify(withoutChoices(same.steps)) !== JSON.stringify(withoutChoices(c.steps));
  // Choices made this time replace last time's; the path changes only when this run had to go another way.
  const steps = changed && !replayedAll ? c.steps : mergeChoices(same.steps, c.steps);
  const newVersion = changed && !replayedAll && !rerun;
  const stats = rerun ? { ...same.stats, last: { ...thisRun, replayed: o.replayed?.reached ?? 0 } } : {
    runs: same.stats.runs + 1,
    replays: same.stats.replays + (o.replayed ? 1 : 0),
    uiChanged: same.stats.uiChanged + (o.replayed && !replayedAll ? 1 : 0),
    first: same.stats.first,
    last: { ...thisRun, replayed: o.replayed?.reached ?? 0 },
    best: thisRun.calls < same.stats.best.calls ? thisRun : same.stats.best,
  };
  const updated: Playbook = {
    ...same,
    task: o.task || same.task,
    steps,
    avoid: [...new Set([...c.avoid, ...same.avoid])].slice(0, 8),
    version: newVersion ? same.version + 1 : same.version,
    history: newVersion ? [{ version: same.version, steps: same.steps, at: same.updatedAt }, ...same.history].slice(0, 3) : same.history,
    stats,
    updatedAt: o.now,
    lastUsedAt: o.now,
    sessionId: o.sessionId,
  };
  return { items: items.map((p) => (p.id === same.id ? updated : p)), playbook: updated };
}

const withoutChoices = (steps: PlaybookStep[]) => steps.map((s) => (s.op === 'tap' && s.choice ? { op: 'choice', group: s.choice.group.slice().sort() } : s));

/**
 * [base]'s path with [next]'s picks: a choice group picked again takes the new pick (and its
 * source); a pick in a group the path doesn't have yet (pickup or delivery, chosen by the user on
 * the order page) is added before the handoff.
 */
function mergeChoices(base: PlaybookStep[], next: PlaybookStep[]): PlaybookStep[] {
  const picks = next.flatMap((s) => (s.op === 'tap' && s.choice ? [s] : []));
  const sameGroup = (a: Extract<PlaybookStep, { op: 'tap' }>, b: Extract<PlaybookStep, { op: 'tap' }>) =>
    !!a.choice && !!b.choice && (a.choice.group.some((g) => b.choice!.group.includes(g)) || a.choice.group.includes(b.label) || b.choice.group.includes(a.label));
  const used = new Set<PlaybookStep>();
  const merged = base.map((s) => {
    if (s.op !== 'tap' || !s.choice) return s;
    const hit = picks.find((p) => p.op === 'tap' && sameGroup(p, s));
    if (hit) used.add(hit);
    return hit ?? s;
  });
  const added = picks.filter((p) => !used.has(p));
  if (!added.length) return merged;
  const end = merged.at(-1)?.op === 'handoff' ? merged.length - 1 : merged.length;
  return [...merged.slice(0, end), ...added, ...merged.slice(end)];
}

/** Playbooks for a goal (and app): related ones first, then recently used. */
export function rank(items: Playbook[], goal: string, app?: string, limit = 5): Playbook[] {
  return items
    .filter((p) => !app || p.app === app)
    .map((p) => ({ p, s: similarity(`${p.task} ${labels(p).join(' ')}`, goal) + (similarity(p.task, goal) > 0 ? 0.2 : 0) }))
    .filter(({ s }) => s > 0)
    .sort((a, b) => b.s - a.s || b.p.lastUsedAt - a.p.lastUsedAt)
    .slice(0, limit)
    .map(({ p }) => p);
}

const labels = (p: Playbook) => p.steps.flatMap((s) => (s.op === 'tap' ? [s.label] : []));

/** The choices of a playbook, in order: what was picked last time. */
export const choicesOf = (p: Playbook) => p.steps.flatMap((s) => (s.op === 'tap' && s.choice ? [s.choice.picked] : []));

/** The places it goes through (shops, items), without navigation words and choices: names the path in a question. */
export const pathOf = (p: Playbook) => p.steps.flatMap((s) => (s.op === 'tap' && !s.choice && !isNavigation(s.label) ? [s.label] : [])).slice(0, 8);

/**
 * Saved choices the user's request leaves open: these are worth one prefilled question. None when
 * the request says "as usual" or names every saved choice.
 */
export function openChoices(p: Playbook, request: string): string[] {
  if (AS_USUAL.test(request)) return [];
  return p.steps.flatMap((s) => (s.op === 'tap' && s.choice && !s.choice.group.some((g) => mentions(request, g)) ? [s.choice.picked] : []));
}

/** What the model sees of a playbook: names, picks and the path, never signatures or history. */
export function view(p: Playbook, detail = false) {
  const base = { id: p.id, app: p.app, task: p.task, path: pathOf(p), choices: choicesOf(p), runs: p.stats.runs, lastUsedAt: p.lastUsedAt, endsWithHandoff: p.steps.at(-1)?.op === 'handoff' };
  if (!detail) return base;
  return { ...base, steps: p.steps.length, avoid: p.avoid, version: p.version };
}
