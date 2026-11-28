/**
 * The shuttle booking writes, which recorded tests (tests/*.yaml) can't show: the exact requests
 * book and cancel send. They mirror the wproc page's JS (chunk-181af70a launch handler,
 * chunk-54437226 cancleReservation, both through chunk-common 6128 $appFetch = qs.stringify), and
 * are only ever replayed here: nothing in this test touches the network.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadDocument } from '../packages/sdk/src';
import { runTool } from '../packages/sdk/src/lang/run';
import { replayEnv, type Recorded } from '../packages/sdk/src/lang/testing';

const dir = join(import.meta.dir, 'shuttle');
const doc = await loadDocument(async (p) => readFileSync(join(dir, p), 'utf8'));
const fixture = (f: string) => readFileSync(join(dir, 'tests', f), 'utf8');
const NOW = Date.parse('2026-11-28T06:00:00+08:00');

describe('shuttle: book', () => {
  const responses: Recorded[] = [
    { match: 'resource-info-margin', campus: 'wproc', text: fixture('margin-7.json') },
    { match: '/site/reservation/launch', campus: 'wproc', body: { e: 0, m: '操作成功', d: { appointment_id: 4711 } } },
  ];

  test('launch form: resource_id, empty code / remarks / position_data, data = the page\'s JSON array', async () => {
    const r = replayEnv(doc, responses, { now: NOW });
    await runTool(r.env, 'book', { resourceId: 7, date: '2026-11-28', time: '07:00' });
    expect(r.seen).toHaveLength(2);
    const [grid, launch] = r.seen;
    expect(grid!.method).toBe('GET');
    expect(grid!.url).toBe('/site/reservation/resource-info-margin?resource_id=7&start_time=2026-11-28&end_time=2026-11-28');
    expect([launch!.campus, launch!.url, launch!.method]).toEqual(['wproc', '/site/reservation/launch', 'POST']);
    const sent = Object.fromEntries(new URLSearchParams(launch!.body));
    expect(sent).toEqual({
      resource_id: '7',
      code: '',
      remarks: '',
      data: '[{"date":"2026-11-28","period":39,"sub_resource_id":0}]',
      position_data: '',
    });
    // Empty fields go out as `key=` like qs.stringify's null / '' do; deduct_num (undefined on the page) is absent.
    expect(launch!.body).toContain('position_data=');
    expect(launch!.body).not.toContain('deduct_num');
    // The data field parses as the page's array and carries the grid's time_id, never the clock time.
    expect(JSON.parse(sent.data!)).toEqual([{ date: '2026-11-28', period: 39, sub_resource_id: 0 }]);
    expect(launch!.multipart).toBeUndefined();
  });

  test('nothing is sent when the departure is full, gone or missing', async () => {
    for (const time of ['17:30', '10:10']) {
      const r = replayEnv(doc, responses.slice(0, 1), { now: NOW });
      await expect(runTool(r.env, 'book', { resourceId: 7, date: '2026-11-28', time })).rejects.toThrow();
      expect(r.seen.filter((s) => s.url.includes('/launch'))).toHaveLength(0);
    }
  });

  test('is a write tool (the app asks before it runs)', () => {
    expect(doc.tools.book!.effect).toBe('write');
    expect(doc.tools.cancel!.effect).toBe('write');
  });
});

describe('shuttle: cancel', () => {
  test('form: appointment_id and data_id[i] (qs array format)', async () => {
    const r = replayEnv(doc, [{ match: '/single-time-cancel', campus: 'wproc', body: { e: 0, m: '操作成功' } }], { now: NOW });
    await runTool(r.env, 'cancel', { appointmentId: '4711', dataIds: ['9001', '9002'] });
    const req = r.seen[0]!;
    expect([req.campus, req.url, req.method]).toEqual(['wproc', '/site/reservation/single-time-cancel', 'POST']);
    expect(req.body).toBe('appointment_id=4711&data_id%5B0%5D=9001&data_id%5B1%5D=9002');
  });
});

describe('shuttle: only the wproc service', () => {
  test('every request of the new tools goes to campus wproc', async () => {
    const r = replayEnv(
      doc,
      [
        { match: 'resource-info-margin', campus: 'wproc', text: fixture('margin-7.json') },
        { match: 'my-list-time', campus: 'wproc', text: fixture('mine-rows.json') },
      ],
      { now: NOW },
    );
    await runTool(r.env, 'seats', { routes: [7] });
    await runTool(r.env, 'myBookings', {});
    expect(r.seen.every((s) => s.campus === 'wproc')).toBe(true);
    expect(r.unused()).toHaveLength(0);
  });
});
