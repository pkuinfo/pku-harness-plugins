/**
 * The sports plugin's write requests, byte for byte (recorded tests only compare results). Each
 * body mirrors the 智慧场馆 PC page's JavaScript (venue bundles chunk-1114c466: captcha + submit,
 * chunk-a384c9a6: pay, chunk-276e65d0: cancel; chingo.*.js emitAjax drops null/undefined and keeps
 * ""). Nothing here talks to the real site: responses are replayed and the captcha is stubbed.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadDocument, parseTest } from '../packages/sdk/src';
import { runTool } from '../packages/sdk/src/lang/run';
import { replayEnv, type Recorded } from '../packages/sdk/src/lang/testing';

const dir = join(import.meta.dir, 'sports');
const doc = await loadDocument(async (p) => readFileSync(join(dir, p), 'utf8'));

/** Replay tests/<name>.yaml with its captcha answers, recording what the captcha and browser got. */
async function replay(name: string) {
  const t = parseTest(readFileSync(join(dir, 'tests', name), 'utf8'), name);
  const responses: Recorded[] = (t.responses ?? []).map((r) => (r.file ? { ...r, text: readFileSync(join(dir, 'tests', r.file), 'utf8') } : r));
  const answers = [...(t.captcha ?? [])];
  const asked: Record<string, unknown>[] = [];
  const opened: string[] = [];
  const now = Date.parse('2026-11-28T18:30:00+08:00');
  const services = {
    captcha: { clickWord: async (q: Record<string, unknown>) => (asked.push(q), answers.shift() ?? null) },
    browser: { open: async (url: string) => (opened.push(url), { opened: true }) },
  };
  const r = replayEnv(doc, responses, { now, kv: t.kv, services: services as never });
  const result = await runTool(r.env, t.tool, t.input ?? {});
  const posts = r.seen.filter((s) => s.method === 'POST').map((s) => ({ path: s.url.split('?')[0], form: Object.fromEntries(new URLSearchParams(s.body ?? '')), body: s.body }));
  return { result, seen: r.seen, posts, asked, opened, unused: r.unused() };
}

describe('sports.book', () => {
  test('free court: captcha check, submit and confirm bodies', async () => {
    const r = await replay('book-free.yaml');
    expect(r.unused).toEqual([]);
    // getPicture: GET /api/captcha/get { captchaType, clientUid, ts } (the adapter adds nocache and signs).
    expect(r.seen[1]!.url).toBe(`/api/captcha/get?captchaType=clickWord&clientUid=point-11111111-2222-4333-8444-555555555555&ts=${Date.parse('2026-11-28T18:30:00+08:00')}`);
    // The user is shown the captured picture and words, with the captcha's own key and token.
    expect(r.asked).toEqual([
      {
        image: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        words: ['旁', '直', '题'],
        secretKey: 'FASjBGKhkaYRs3Yw',
        token: '6dc2a7164f744bb6ae95c34ae165d07d',
        title: '邱德拔体育馆 · 羽毛球场 · 1号 08:00–09:00',
      },
    ]);
    expect(r.posts.map((p) => p.path)).toEqual(['/api/captcha/check', '/api/reservation/order/submit', '/api/venue/finances/order/pay']);
    // canvasClick → /api/captcha/check { captchaType, pointJson, token }
    expect(r.posts[0]!.body).toBe('captchaType=clickWord&pointJson=CIPHER-POINTS&token=6dc2a7164f744bb6ae95c34ae165d07d');
    // verifySuccess: Object.assign({ captchaVerification, captchaToken }, submitForm). Free → no orderPrice;
    // orderPin left empty for the app's adapter; phone from orderParamView.
    expect(r.posts[1]!.body).toBe(
      'captchaVerification=CIPHER-VERIFY&captchaToken=6dc2a7164f744bb6ae95c34ae165d07d' +
        `&reservationOrderJson=${encodeURIComponent('[{"spaceId":"155","timeId":"19431"}]')}` +
        '&reservationDate=2026-11-29&reservationType=-1&orderPin=&venueSiteId=60&phone=13800000000',
    );
    // Pay step with payFee 0: payType null (left out), isApp 0.
    expect(r.posts[2]!.body).toBe('venueTradeNo=T2026112900001&isApp=0');
    expect(r.opened).toEqual([]);
  });

  test('paid court: price, buddies, payType 1 and the payment page in the browser', async () => {
    const r = await replay('book-paid.yaml');
    const submit = r.posts.find((p) => p.path === '/api/reservation/order/submit')!;
    expect(submit.form).toEqual({
      captchaVerification: 'CIPHER-VERIFY',
      captchaToken: '6dc2a7164f744bb6ae95c34ae165d07d',
      reservationOrderJson: '[{"spaceId":"155","timeId":"19431"}]',
      reservationDate: '2026-11-29',
      reservationType: '-1',
      orderPrice: '20',
      orderPin: '',
      venueSiteId: '60',
      phone: '13800000000',
      // Saved buddy 31001 by id; the temporary one (id -1) by uid.
      buddyUids: '2100000002',
      buddyIds: '31001',
    });
    expect(r.posts.find((p) => p.path === '/api/venue/finances/order/pay')!.body).toBe('payType=1&venueTradeNo=T2026112900002&isApp=0');
    expect(r.opened).toEqual(['https://bdcard.pku.edu.cn/pay/cashier?orderNo=X1']);
  });

  test('a cancelled captcha sends no check and no order', async () => {
    const r = await replay('book-cancelled.yaml');
    expect(r.posts).toEqual([]);
    expect(r.result).toEqual({ booked: false, cancelled: true, message: '已取消，没有预约' });
  });

  test('a missed captcha gets a new picture; the second answer is the one submitted', async () => {
    const r = await replay('book-retry.yaml');
    expect(r.asked.map((q) => q.token)).toEqual(['6dc2a7164f744bb6ae95c34ae165d07d', 'second-token']);
    expect(r.asked[1]!.title).toBe('没通过，换一张再点 · 邱德拔体育馆 · 羽毛球场 · 1号 08:00–09:00');
    expect(r.posts.map((p): string | null => p.form.pointJson ?? p.form.captchaVerification ?? null)).toEqual(['MISS', 'HIT', 'HIT-V', null]);
    expect(r.posts[2]!.form.captchaToken).toBe('second-token');
  });

  test('a new client id is made once and kept', async () => {
    const t = parseTest(readFileSync(join(dir, 'tests', 'book-cancelled.yaml'), 'utf8'), 'x');
    const responses: Recorded[] = (t.responses ?? []).map((x) => (x.file ? { ...x, text: readFileSync(join(dir, 'tests', x.file), 'utf8') } : x));
    const r = replayEnv(doc, responses, { services: { captcha: { clickWord: async () => null } } as never });
    await runTool(r.env, 'book', t.input ?? {});
    const kept = ((await r.kv.get<{ v: string }>('doc:captchaClientUid')) ?? { v: '' }).v;
    expect(kept).toMatch(/^point-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(r.seen[1]!.url).toContain(`clientUid=${kept}&`);
  });
});

describe('sports.cancel', () => {
  test('preview sends nothing; confirm posts venueTradeNo and an empty remark', async () => {
    expect((await replay('cancel-preview.yaml')).posts).toEqual([]);
    const r = await replay('cancel-confirm.yaml');
    expect(r.posts).toEqual([{ path: '/api/venue/finances/order/cancel', form: { venueTradeNo: 'T2026112900002', remark: '' }, body: 'venueTradeNo=T2026112900002&remark=' }]);
  });

  test('a paid order is never cancelled here (refund page)', async () => {
    expect((await replay('cancel-refund.yaml')).posts).toEqual([]);
  });
});
