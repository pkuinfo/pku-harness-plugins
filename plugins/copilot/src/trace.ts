import type { KV, PhoneElement, PhoneResult, PhoneSnapshot } from '@pku-harness/sdk';

import { keepLabel, siblingsOf } from './choices';
import { runTrace, type RunTrace, type TraceStep } from './playbooks';

/**
 * Records what a Copilot run does, for its playbook (playbooks.ts). Every phone tool reports its
 * call here: the element a tap acted on is looked up in the screen the model chose it from, so the
 * trace keeps labels, not refs. One trace per phone session, kept in memory and in the plugin's KV
 * after every step (an app restart mid-task keeps it); traces older than a day are dropped.
 */

const MAX_SCREENS = 24;
const MAX_AGE_MS = 24 * 60 * 60_000;
const traces = new Map<string, RunTrace>();
const screens = new Map<string, PhoneSnapshot>();
const lastScreen = new Map<string, PhoneSnapshot>();

const keyOf = (sessionId: string) => `trace:${sessionId}`;
const snapshotOf = (result: PhoneResult): PhoneSnapshot | null => ('screen' in result ? result.screen : 'elements' in result ? result : null);

/** The screen's identity: its app and first few texts. Equal signatures mean the run is back where it was. */
export function signature(screen: PhoneSnapshot | null | undefined): string {
  if (!screen) return '';
  const texts = screen.elements.flatMap((e) => (e.text.trim() && !e.editable ? [e.text.trim().slice(0, 20)] : [])).slice(0, 3);
  return `${screen.packageName ?? ''}|${texts.join('|')}`.slice(0, 120);
}

function remember(sessionId: string, screen: PhoneSnapshot | null) {
  if (!screen) return;
  screens.set(screen.snapshotId, screen);
  lastScreen.set(sessionId, screen);
  while (screens.size > MAX_SCREENS) screens.delete(screens.keys().next().value!);
}

export async function traceOf(kv: KV, sessionId: string): Promise<RunTrace> {
  const known = traces.get(sessionId);
  if (known) return known;
  const stored = runTrace.safeParse(await kv.get(keyOf(sessionId)));
  const trace = stored.success ? stored.data : { sessionId, startedAt: Date.now(), steps: [], calls: 0, handedOff: false };
  traces.set(sessionId, trace);
  return trace;
}

const INDEX = 'traces';
const indexOf = async (kv: KV) => { const raw = await kv.get<unknown>(INDEX).catch(() => undefined); return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []; };

async function save(kv: KV, trace: RunTrace) {
  const isNew = !traces.has(trace.sessionId);
  traces.set(trace.sessionId, trace);
  await kv.set(keyOf(trace.sessionId), trace).catch(() => undefined);
  if (isNew) {
    const index = await indexOf(kv);
    if (!index.includes(trace.sessionId)) await kv.set(INDEX, [...index, trace.sessionId].slice(-50)).catch(() => undefined);
  }
}

/**
 * Start a new run when [run] (the chat turn acting) differs from the trace's: the phone session
 * can stay open across chats, and one run's steps must not mix with the next one's.
 */
export async function enterRun(kv: KV, sessionId: string, run: string) {
  const trace = await traceOf(kv, sessionId);
  if (trace.run === run) return;
  if (trace.run === undefined && !trace.steps.length) { await save(kv, { ...trace, run }); return; }
  await save(kv, { sessionId, run, startedAt: Date.now(), steps: [], calls: 0, handedOff: false });
}

/** Name the task (from `start` or `end`): the playbook's title. */
export async function nameTask(kv: KV, sessionId: string, task: string | undefined) {
  const name = keepLabel(task)?.slice(0, 24);
  if (!name) return;
  const trace = await traceOf(kv, sessionId);
  await save(kv, { ...trace, task: name });
}

/** Count a tool call of this run (every Copilot call, reads included): the run's cost. */
export async function countCall(kv: KV, sessionId: string) {
  const trace = await traceOf(kv, sessionId);
  trace.calls++;
  await save(kv, trace);
}

type Op = TraceStep['op'];

/**
 * Record one phone action and its result. [args] are the tool's input (snapshotId + ref for a tap).
 * Reads (observe, wait, look) only refresh the known screens.
 */
export async function record(kv: KV, sessionId: string, op: Op | 'read', args: Record<string, unknown>, result: PhoneResult | null, extra: Partial<TraceStep> = {}) {
  const screen = result && snapshotOf(result);
  if (op === 'read') { remember(sessionId, screen); return; }
  const from = (typeof args.snapshotId === 'string' && screens.get(args.snapshotId)) || lastScreen.get(sessionId) || null;
  const element: PhoneElement | undefined = typeof args.ref === 'string' ? from?.elements.find((e) => e.ref === args.ref) : undefined;
  const failed = !!result && 'ok' in result && !result.ok;
  const step: TraceStep = {
    op,
    app: (op === 'launch' ? (args.packageName as string) : screen?.packageName ?? from?.packageName) ?? null,
    ...(element ? { label: element.text.trim().slice(0, 40), resourceId: element.resourceId?.slice(0, 60) ?? null } : {}),
    ...(element && op === 'tap' && from ? { siblings: siblingsOf(from, element) } : {}),
    ...(op === 'type' && typeof args.text === 'string' && !element?.secret ? { text: args.text.slice(0, 60) } : {}),
    ...(op === 'scroll' ? { direction: args.direction === 'up' ? 'up' as const : 'down' as const } : {}),
    ...(op === 'setProgress' && typeof args.value === 'number' ? { value: args.value } : {}),
    before: signature(from),
    after: screen ? signature(screen) : null,
    ok: !failed && !!result,
    changed: result && 'changed' in result ? result.changed ?? null : null,
    ...extra,
  };
  remember(sessionId, screen);
  const trace = await traceOf(kv, sessionId);
  trace.steps = [...trace.steps, step].slice(-400);
  await save(kv, trace);
}

/** A tap that was judged a payment (or the model handed over): the run reached its goal. */
export async function markHandoff(kv: KV, sessionId: string, money = false) {
  const trace = await traceOf(kv, sessionId);
  trace.handedOff = true;
  if (money) trace.steps = [...trace.steps, { op: 'tap', app: lastScreen.get(sessionId)?.packageName ?? null, before: signature(lastScreen.get(sessionId)), after: null, ok: false, money: true }];
  await save(kv, trace);
}

/** Labels the user tapped while handed over (native, newer APKs): their own choices. */
export async function recordUserActions(kv: KV, sessionId: string, labels: string[]) {
  if (!labels.length) return;
  const trace = await traceOf(kv, sessionId);
  const app = lastScreen.get(sessionId)?.packageName ?? null;
  // Inserted before the payment marker: the user's choices on the order page come before paying.
  const at = trace.steps.findIndex((s) => s.money);
  const user: TraceStep[] = labels.map((label) => ({ op: 'user', app, label: label.slice(0, 40), before: '', after: null, ok: true }));
  trace.steps = at >= 0 ? [...trace.steps.slice(0, at), ...user, ...trace.steps.slice(at)] : [...trace.steps, ...user];
  await save(kv, trace);
}

/** The run tapped by screenshot coordinates (an app that hides its contents): no labels to learn from. */
export async function markBlind(kv: KV, sessionId: string) {
  const trace = await traceOf(kv, sessionId);
  if (trace.blind) return;
  await save(kv, { ...trace, blind: true });
}

export async function markReplay(kv: KV, sessionId: string, replayed: NonNullable<RunTrace['replayed']>) {
  const trace = await traceOf(kv, sessionId);
  trace.replayed = replayed;
  await save(kv, trace);
}

export async function dropTrace(kv: KV, sessionId: string) {
  traces.delete(sessionId);
  lastScreen.delete(sessionId);
  await kv.delete(keyOf(sessionId)).catch(() => undefined);
  await kv.set(INDEX, (await indexOf(kv)).filter((id) => id !== sessionId)).catch(() => undefined);
}

/** Drop traces of runs that ended long ago (never compiled: the app was killed or learning is off). */
export async function pruneTraces(kv: KV, now = Date.now()) {
  for (const sessionId of await indexOf(kv)) {
    if (traces.has(sessionId)) continue;
    const t = runTrace.safeParse(await kv.get(keyOf(sessionId)));
    if (!t.success || now - t.data.startedAt > MAX_AGE_MS) await dropTrace(kv, sessionId);
  }
}

/** For tests. */
export function resetTraces() { traces.clear(); screens.clear(); lastScreen.clear(); }
