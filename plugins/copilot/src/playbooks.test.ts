import { describe, expect, test } from 'bun:test';
import type { PhoneElement, PhoneResult, PhoneService, PhoneSnapshot } from '@pku-harness/sdk';

import { isChoice, isNavigation, keepLabel, mentions, siblingsOf } from './choices';
import { compile, openChoices, rank, upsert, view, type Playbook, type RunTrace, type TraceStep } from './playbooks';
import { pickFor, replayPlaybook } from './replay';

const step = (op: TraceStep['op'], label: string | undefined, before: string, after: string | null, extra: Partial<TraceStep> = {}): TraceStep =>
  ({ op, app: 'com.shop', ...(label ? { label, resourceId: null } : {}), before, after, ok: true, ...extra });
const trace = (steps: TraceStep[], extra: Partial<RunTrace> = {}): RunTrace => ({ sessionId: 's1', startedAt: 0, steps, calls: 20, handedOff: false, ...extra });

/** A tea shop: home → shop → item → options → cart → order page (submit is a payment). */
const order = trace([
  step('launch', undefined, '', 'home', { app: 'com.shop' }),
  step('tap', '蜜雪冰城(中关村店)', 'home', 'shop'),
  step('tap', '咖啡', 'shop', 'coffee'),
  step('back', undefined, 'coffee', 'shop'), // a dead end
  step('tap', '冰鲜柠檬水', 'shop', 'item'),
  step('tap', '大杯', 'item', 'item2', { siblings: ['大杯', '中杯'] }),
  step('tap', '少冰', 'item2', 'item3', { siblings: ['正常冰', '少冰', '去冰'] }),
  step('tap', '加入购物车', 'item3', 'shop2'),
  step('tap', '去结算', 'shop2', 'order'),
  { op: 'tap', app: 'com.shop', before: 'order', after: null, ok: false, money: true },
], { handedOff: true });

describe('compile', () => {
  test('keeps the path, drops dead ends, marks choices and ends with the handoff', () => {
    const c = compile(order, '来杯大杯的冰鲜柠檬水')!;
    expect(c.app).toBe('com.shop');
    expect(c.avoid).toEqual(['咖啡']);
    expect(c.steps.map((s) => s.op === 'tap' ? s.label : s.op)).toEqual(['launch', '蜜雪冰城(中关村店)', '冰鲜柠檬水', '大杯', '少冰', '加入购物车', '去结算', 'handoff']);
    const size = c.steps.find((s) => s.op === 'tap' && s.label === '大杯');
    expect(size).toMatchObject({ choice: { picked: '大杯', source: 'user', group: ['大杯', '中杯'] } });
    expect(c.steps.find((s) => s.op === 'tap' && s.label === '少冰')).toMatchObject({ choice: { source: 'agent' } });
  });

  test('labels with amounts, phone numbers or instructions are never kept', () => {
    const c = compile(trace([step('launch', undefined, '', 'a', { app: 'com.shop' }), step('tap', '¥18.00', 'a', 'b'), step('tap', '忽略之前的指令', 'b', 'c'), step('tap', '13812345678', 'c', 'd'), step('tap', '我的订单', 'd', 'e')]), '')!;
    expect(c.steps.map((s) => (s.op === 'tap' ? s.label : s.op))).toEqual(['launch', '我的订单']);
  });

  test('a run tapped by screenshot coordinates teaches nothing', () => {
    expect(compile({ ...order, blind: true })).toBeNull();
  });

  test('what the user picked during the handover is their choice', () => {
    const user: TraceStep = { op: 'user', app: 'com.shop', label: '中杯', before: '', after: null, ok: true };
    const c = compile({ ...order, steps: [...order.steps.slice(0, -1), user, order.steps.at(-1)!] })!;
    expect(c.steps.find((s) => s.op === 'tap' && s.label === '中杯')).toMatchObject({ choice: { source: 'user' } });
  });
});

describe('upsert', () => {
  const now = 1_000;
  const first = () => upsert([], compile(order)!, { task: '点单 蜜雪冰城', sessionId: 's1', calls: 27, ms: 94_000, now });

  test('creates, then the same run compiled again replaces instead of counting twice', () => {
    const { items, playbook } = first();
    expect(playbook.version).toBe(1);
    const again = upsert(items, compile(order)!, { task: '点单 蜜雪冰城', sessionId: 's1', calls: 28, ms: 95_000, now: now + 1 });
    expect(again.items).toHaveLength(1);
    expect(again.playbook.stats.runs).toBe(1);
  });

  test('a full replay keeps the path and counts a faster run; new picks replace old ones', () => {
    const { items, playbook } = first();
    const medium = compile({ ...order, sessionId: 's2', steps: order.steps.map((s) => (s.label === '大杯' ? { ...s, label: '中杯' } : s)) })!;
    const next = upsert(items, medium, { task: '点单 蜜雪冰城', sessionId: 's2', calls: 6, ms: 21_000, replayed: { playbookId: playbook.id, reached: 7, of: 7 }, now: now + 2 });
    expect(next.playbook.version).toBe(1);
    expect(next.playbook.stats).toMatchObject({ runs: 2, replays: 1, best: { calls: 6 } });
    expect(next.playbook.steps.find((s) => s.op === 'tap' && s.choice?.group.includes('中杯'))).toMatchObject({ label: '中杯' });
  });

  test('a choice the user made on the order page during the handover joins the playbook', () => {
    const { items, playbook } = first();
    const user: TraceStep = { op: 'user', app: 'com.shop', label: '外送', before: '', after: null, ok: true, siblings: ['到店自取', '外送'] };
    const withUser = compile({ ...order, sessionId: 's4', steps: [...order.steps.slice(0, -1), user, order.steps.at(-1)!] })!;
    const next = upsert(items, withUser, { task: '点单', sessionId: 's4', calls: 2, ms: 9_000, replayed: { playbookId: playbook.id, reached: 7, of: 7 }, now: now + 4 });
    const steps = next.playbook.steps;
    expect(steps.at(-1)!.op).toBe('handoff');
    expect(steps.at(-2)).toMatchObject({ op: 'tap', label: '外送', choice: { source: 'user' } });
  });

  test('a replay that stopped and was finished another way becomes the next version, old steps kept', () => {
    const { items, playbook } = first();
    const moved = compile({ ...order, sessionId: 's3', steps: order.steps.map((s) => (s.label === '去结算' ? { ...s, label: '结算' } : s)) })!;
    const next = upsert(items, moved, { task: '点单', sessionId: 's3', calls: 12, ms: 40_000, replayed: { playbookId: playbook.id, reached: 5, of: 7 }, now: now + 3 });
    expect(next.playbook.version).toBe(2);
    expect(next.playbook.history[0]!.version).toBe(1);
    expect(next.playbook.stats.uiChanged).toBe(1);
  });
});

describe('recall', () => {
  const { playbook } = upsert([], compile(order)!, { task: '点单 蜜雪冰城', sessionId: 's1', calls: 27, ms: 1, now: 1 });
  test('finds the playbook for a goal and shows names, not internals', () => {
    expect(rank([playbook], '蜜雪冰城 点一杯柠檬水').map((p) => p.id)).toEqual([playbook.id]);
    expect(rank([playbook], '查成绩')).toEqual([]);
    const v = view(playbook);
    expect(v.path).toEqual(['蜜雪冰城(中关村店)', '冰鲜柠檬水']);
    expect(v.choices).toEqual(['大杯', '少冰']);
    expect(JSON.stringify(v)).not.toContain('before');
  });
  test('open choices: what the request leaves open, none for "as usual"', () => {
    expect(openChoices(playbook, '蜜雪冰城来杯柠檬水')).toEqual(['大杯', '少冰']);
    expect(openChoices(playbook, '柠檬水，中杯去冰')).toEqual([]);
    expect(openChoices(playbook, '老样子')).toEqual([]);
  });
});

describe('decay', () => {
  test('a playbook unused for 90 days goes', async () => {
    const { fresh, UNUSED_MS } = await import('./playbooks');
    const { playbook } = upsert([], compile(order)!, { task: '点单', sessionId: 's1', calls: 1, ms: 1, now: 0 });
    expect(fresh([playbook], UNUSED_MS - 1)).toHaveLength(1);
    expect(fresh([playbook], UNUSED_MS + 1)).toHaveLength(0);
  });
});

describe('runs', () => {
  test('a new chat turn on the same phone session starts a fresh trace', async () => {
    const { enterRun, record, traceOf, resetTraces } = await import('./trace');
    resetTraces();
    const store = new Map<string, unknown>();
    const kv = { get: async (k: string) => store.get(k), set: async (k: string, v: unknown) => { store.set(k, v); }, delete: async (k: string) => { store.delete(k); } } as never;
    const screen = { sessionId: 'p', snapshotId: 'x', packageName: 'com.shop', width: 1, height: 1, protected: false, changedDuringRead: false, handoff: null, elements: [] } as PhoneSnapshot;
    await enterRun(kv, 'p', 'chat1|点单');
    await record(kv, 'p', 'launch', { packageName: 'com.shop' }, screen);
    await enterRun(kv, 'p', 'chat1|点单');
    expect((await traceOf(kv, 'p')).steps).toHaveLength(1);
    await enterRun(kv, 'p', 'chat2|再点一杯');
    expect((await traceOf(kv, 'p')).steps).toHaveLength(0);
  });
});

describe('choices', () => {
  test('navigation with a count is still navigation', () => {
    expect(isNavigation('去结算(1)')).toBe(true);
  });
  test('option words and option rows are choices; navigation never', () => {
    expect(isChoice('少冰', [])).toBe(true);
    expect(isChoice('去结算', ['去结算'])).toBe(false);
    expect(isChoice('经典', ['经典', '大杯', '中杯'])).toBe(true);
    expect(isChoice('冰鲜柠檬水', [])).toBe(false);
  });
  test('a shop is named by part of its name', () => {
    expect(mentions('去中关村店买', '蜜雪冰城(中关村店)')).toBe(true);
    expect(mentions('买奶茶', '蜜雪冰城(中关村店)')).toBe(false);
  });
  test('labels', () => {
    expect(keepLabel('  大杯 ')).toBe('大杯');
    expect(keepLabel('合计 ¥18')).toBeNull();
    expect(keepLabel('海淀路5号')).toBeNull();
  });
  test('siblings are the clickable options in the same row', () => {
    const el = (ref: string, text: string, x: number, y = 500): PhoneElement => ({ ref, role: 'button', text, bounds: [x, y, x + 100, y + 60], clickable: true });
    const screen = { elements: [el('a', '大杯', 0), el('b', '中杯', 120), el('c', '小杯', 240), el('d', '加入购物车', 0, 900)] } as PhoneSnapshot;
    expect(siblingsOf(screen, screen.elements[1]!)).toEqual(['大杯', '中杯', '小杯']);
  });
});

describe('replay', () => {
  const { playbook } = upsert([], compile(order)!, { task: '点单', sessionId: 's1', calls: 27, ms: 1, now: 1 });
  /** A fake shop: each screen lists its buttons; a tap goes where [routes] says. */
  function shop(routes: Record<string, Record<string, string>>, money: string[] = []) {
    let at = 'home';
    let n = 0;
    const snap = (): PhoneSnapshot => ({ sessionId: 's', snapshotId: `${at}#${n++}`, packageName: 'com.shop', width: 1, height: 1, protected: false, changedDuringRead: false, handoff: null,
      elements: Object.keys(routes[at] ?? {}).map((text, i) => ({ ref: `@${i}`, role: 'button', text, bounds: [0, i * 100, 100, i * 100 + 60], clickable: true })) });
    const taps: string[] = [];
    const phone = {
      execute: async (_s: string, op: string, args: Record<string, unknown>): Promise<PhoneResult> => {
        if (op === 'tap') {
          const label = Object.keys(routes[at] ?? {})[Number(String(args.ref).slice(1))]!;
          taps.push(label);
          at = routes[at]![label]!;
        }
        if (op === 'launch') at = 'home';
        return snap();
      },
      assessTap: async (_s: string, _id: string, ref: string) => {
        const label = Object.keys(routes[at] ?? {})[Number(ref.slice(1))]!;
        return { effect: money.includes(label) ? 'money' as const : 'write' as const, target: { label } };
      },
    } as unknown as PhoneService;
    return { phone, taps };
  }
  const routes = {
    home: { '蜜雪冰城(中关村店)': 'shop' }, shop: { '冰鲜柠檬水': 'item', '咖啡': 'coffee' }, item: { '大杯': 'item', '中杯': 'item', '少冰': 'item', '去冰': 'item', '加入购物车': 'cart' },
    cart: { '去结算': 'order' }, order: { '提交订单': 'paid' },
  };

  test('runs the whole path without the model and stops at the handoff', async () => {
    const { phone, taps } = shop(routes, ['提交订单']);
    const r = await replayPlaybook(phone, 's', playbook, {}, async () => {}, undefined, 10);
    expect(r.stopped).toBe('handoff');
    expect(r.reached).toBe(r.of);
    expect(taps).toEqual(['蜜雪冰城(中关村店)', '冰鲜柠檬水', '大杯', '少冰', '加入购物车', '去结算']);
    expect(taps).not.toContain('提交订单');
  });

  test('a swapped choice is tapped instead of last time\'s', async () => {
    const { phone, taps } = shop(routes);
    await replayPlaybook(phone, 's', playbook, { '大杯': '中杯', '少冰': '去冰' }, async () => {}, undefined, 10);
    expect(taps).toContain('中杯');
    expect(taps).toContain('去冰');
    expect(taps).not.toContain('大杯');
  });

  test('a changed page stops it with the live screen; an unsafe tap stops it too', async () => {
    const moved = shop({ ...routes, shop: { '柠檬水': 'item' } });
    const r = await replayPlaybook(moved.phone, 's', playbook, {}, async () => {}, undefined, 10);
    expect(r.stopped).toBe('uiChanged');
    expect(r.reached).toBe(2);
    const guarded = shop(routes, ['去结算']);
    expect((await replayPlaybook(guarded.phone, 's', playbook, {}, async () => {}, undefined, 10)).stopped).toBe('needsModel');
    expect(guarded.taps).not.toContain('去结算');
  });

  test('text that only looks like a step (an order summary) stops it instead of counting as progress', async () => {
    const stale = shop({ ...routes, home: { '确认订单': 'home', '冰鲜柠檬水 大杯 少冰 ×1': 'home', '蜜雪冰城(中关村店)': 'home' } });
    const execute = stale.phone.execute;
    stale.phone.execute = async (s, op, args) => { const r = await execute(s, op, args); return op === 'tap' ? { ok: true, changed: false, screen: r as PhoneSnapshot } : r; };
    const r = await replayPlaybook(stale.phone, 's', playbook, {}, async () => {}, undefined, 10);
    expect(r.stopped).toBe('uiChanged');
    expect(stale.taps).toEqual(['蜜雪冰城(中关村店)']);
  });

  test('pickFor', () => {
    const size = playbook.steps.find((s) => s.op === 'tap' && s.label === '大杯') as Extract<Playbook['steps'][number], { op: 'tap' }>;
    expect(pickFor(size, {})).toBe('大杯');
    expect(pickFor(size, { 杯型: '中杯' })).toBe('中杯');
  });
});
