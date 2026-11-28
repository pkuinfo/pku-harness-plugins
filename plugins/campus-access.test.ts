/**
 * campus-access: what recorded tests (tests/*.yaml) can't show: the exact requests of the write
 * flow (mirrors sadEpiVisitorAppt.B_LbqaP9.js) and that nothing is sent without the user's
 * confirmation. All replayed; nothing here reaches the real service.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadDocument } from '../packages/sdk/src';
import { runTool } from '../packages/sdk/src/lang/run';
import { replayEnv, type Recorded } from '../packages/sdk/src/lang/testing';

const dir = join(import.meta.dir, 'campus-access');
const doc = await loadDocument(async (p) => readFileSync(join(dir, p), 'utf8'));
const fx = (f: string) => readFileSync(join(dir, 'tests', f), 'utf8');
const rec = (match: string, file: string): Recorded => ({ match, campus: 'simso', text: fx(file) }) as Recorded;

const INPUT = { date: '2026-11-29', time: '09:30', gate: '南门', reason: '父母探望', visitorName: '测试二', visitorPhone: '13800000002', idNumber: 'E12345678', confirmed: true };
const PRE = () => [rec('/getSqzt', 'getSqzt.json'), rec('/getJqyyrList', 'getJqyyrList.json'), rec('/getLxfs', 'getLxfs.json'), rec('/saveSqxx', 'save-ok.json')];

describe('campus-access requests', () => {
  test('addVisitor saves the form as the page does, then submits with the 手机令牌 code', async () => {
    const { env, seen } = replayEnv(doc, [...PRE(), rec('/sendEcyzCode', 'ecyz-opt.json'), rec('/submitSqxx', 'ok.json')], { services: { campus: { otp: async () => ({ code: '123456', remainingSeconds: 20 }) } } as never });
    await runTool(env, 'addVisitor', INPUT);
    const save = seen.find((r) => r.url.includes('/saveSqxx'))!;
    expect(save.method).toBe('POST');
    expect(JSON.parse(save.body!)).toEqual({ lxdh: '13900000000', yyrq: '20261129', yysj: '09:30', yyxm: '南门', yysy: '父母探望', byyrxm: '测试二', byyrzjh: 'E12345678', byyrlxdh: '13800000002' });
    const writes = seen.filter((r) => /saveSqxx|sendEcyzCode|submitSqxx|cancelSubmit/.test(r.url)).map((r) => r.url.replace(/^.*epiVisitorAppt/, ''));
    expect(writes).toEqual(['/saveSqxx', '/sendEcyzCode?sqxxid=b1', '/submitSqxx?sqxxid=b1&code=123456']);
  });

  test('byz needs no code; an SMS asks the user and sends no submit', async () => {
    const byz = replayEnv(doc, [...PRE(), rec('/sendEcyzCode', 'ecyz-byz.json'), rec('/submitSqxx', 'ok.json')]);
    await runTool(byz.env, 'addVisitor', INPUT);
    expect(byz.seen.at(-1)!.url).toMatch(/submitSqxx\?sqxxid=b1$/);
    const sms = replayEnv(doc, [...PRE(), rec('/sendEcyzCode', 'ecyz-sms.json')]);
    await runTool(sms.env, 'addVisitor', INPUT);
    expect(sms.seen.some((r) => r.url.includes('/submitSqxx'))).toBe(false);
  });

  test('without confirmed nothing is requested', async () => {
    for (const [tool, input] of [['addVisitor', { ...INPUT, confirmed: false }], ['submitVisitor', { sqxxid: 'b1', confirmed: false, code: '123456' }], ['cancelVisitor', { sqxxid: 'a2', confirmed: false }]] as const) {
      const { env, seen } = replayEnv(doc, []);
      await expect(runTool(env, tool, input)).rejects.toThrow('需要用户确认');
      expect(seen).toEqual([]);
    }
  });

  test('cancelVisitor checks the application first and only then cancels', async () => {
    const { env, seen } = replayEnv(doc, [rec('/getSqxx', 'getSqxx-submitted.json'), rec('/cancelSubmit', 'ok.json')]);
    await runTool(env, 'cancelVisitor', { sqxxid: 'a2', confirmed: true });
    expect(seen.map((r) => r.url.replace(/^.*epiVisitorAppt/, ''))).toEqual(['/getSqxx?sqxxid=a2', '/cancelSubmit?sqxxid=a2']);
  });

  test('tsinghua is GET only and never returns the page', async () => {
    const { env, seen } = replayEnv(doc, [{ match: '/', campus: 'wyqqh', text: fx('wyqqh-agreed.html') } as Recorded]);
    const r = await runTool(env, 'tsinghua', {});
    expect(seen.every((q) => q.method === 'GET')).toBe(true);
    expect(JSON.stringify(r)).not.toContain('110101');
  });
});
