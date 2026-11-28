/**
 * 校园服务: what recorded tests (tests/*.yaml) can't show, the requests the tools send. SECURITY:
 * the repair history call answers for any personId a client sends, so no tool of this plugin may
 * ever put a person id (or a name) into a request: the app's adapter fills them from the session.
 * Replays only: nothing here touches the network.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadDocument } from '../packages/sdk/src';
import { inputZod } from '../packages/sdk/src/lang/compile';
import { runTool as run } from '../packages/sdk/src/lang/run';
import { replayEnv, type Recorded } from '../packages/sdk/src/lang/testing';

const dir = join(import.meta.dir, 'campus-services');
const doc = await loadDocument(async (p) => readFileSync(join(dir, p), 'utf8'));
// Validate and default the input as the app does before a tool runs.
const runTool = async (env: Parameters<typeof run>[0], tool: string, input: Record<string, unknown>) => run(env, tool, inputZod(doc.tools[tool]?.input).parse(input) as Record<string, unknown>);
const fixture = (f: string) => readFileSync(join(dir, 'tests', f), 'utf8');

describe('campus-services: requests', () => {
  test('repairs: the history call carries no personId', async () => {
    const r = replayEnv(doc, [{ match: 'retrPrivateSheets.do', campus: 'repair', text: fixture('sheets-empty.json') }]);
    await runTool(r.env, 'repairs', {});
    const req = r.seen[0]!;
    expect([req.campus, req.method, req.url]).toEqual(['repair', 'POST', '/bxsp2020/ctrl/sheet/retrPrivateSheets.do?status=all']);
    expect(req.url.toLowerCase()).not.toContain('personid');
    expect(req.body ?? '').not.toContain('personId');
  });

  test('repairs: the input cannot carry a personId', async () => {
    // An unknown field is dropped by the input schema, so it never reaches the request.
    const r = replayEnv(doc, [{ match: 'retrPrivateSheets.do', campus: 'repair', text: fixture('sheets-empty.json') }]);
    await runTool(r.env, 'repairs', { status: 'all', personId: '2400012345' });
    expect(r.seen[0]!.url).not.toContain('2400012345');
    expect(r.seen[0]!.body ?? '').not.toContain('2400012345');
  });

  test('repair: only the four user-written fields, urlencoded; no identity', async () => {
    const r = replayEnv(doc, [{ match: 'submitPersonalApply.do', campus: 'repair', body: { success: true } }]);
    await runTool(r.env, 'repair', { phone: '13800000000', address: '理科1号楼 304 室', description: '走廊的灯不亮了', otherPhone: '010-62751234' });
    const req = r.seen[0]!;
    expect([req.campus, req.method, req.url]).toEqual(['repair', 'POST', '/bxsp2020/ctrl/sheet/submitPersonalApply.do']);
    expect(Object.fromEntries(new URLSearchParams(req.body))).toEqual({
      applyCellphone: '13800000000',
      applyContactphone: '010-62751234',
      applyAddress: '理科1号楼 304 室',
      applyContent: '走廊的灯不亮了',
    });
    expect(req.multipart).toBeUndefined();
    expect(req.body).not.toMatch(/applyPersonId|applyName|applyResource/);
  });

  test('repair: refuses what the page refuses, before sending anything', async () => {
    const r = replayEnv(doc, []);
    for (const bad of [{ phone: '', address: '一教', description: 'x坏了' }, { phone: '13800000000', address: '一教', description: '字'.repeat(201) }]) {
      await expect(runTool(r.env, 'repair', bad)).rejects.toThrow();
    }
    expect(r.seen).toHaveLength(0);
  });

  test('findPerson: JSON body as the page sends it', async () => {
    const r = replayEnv(doc, [
      { match: 'retrDeptList.do', campus: 'directory', text: fixture('depts.json') },
      { match: 'personQuery/query.do', campus: 'directory', text: fixture('query-physics.json') },
    ]);
    await runTool(r.env, 'findPerson', { name: '张', unit: '物理学院', category: '博士生' });
    const [depts, query] = r.seen;
    expect([depts!.method, depts!.url]).toEqual(['GET', '/publicQuery/ctrl/common/util/retrDeptList.do']);
    expect([query!.campus, query!.method, query!.url]).toEqual(['directory', 'POST', '/publicQuery/ctrl/common/personQuery/query.do']);
    expect(JSON.parse(query!.body!)).toEqual({ nameAbbr: '', deptId: '00004', deptName: '物理学院', name: '张', personType: '博士生' });
  });

  test('findPerson: the answer drops person ids', async () => {
    const r = replayEnv(doc, [{ match: 'query.do', campus: 'directory', text: fixture('query-physics.json') }]);
    const out = (await runTool(r.env, 'findPerson', { name: '张' })) as { people: Record<string, unknown>[] };
    expect(JSON.stringify(out)).not.toContain('personId');
    expect(Object.keys(out.people[0]!).sort()).toEqual(['category', 'name', 'unit']);
  });

  test('effects: only repair writes', () => {
    expect(doc.tools.repair!.effect).toBe('write');
    expect(doc.tools.repairs!.effect).toBe('read');
    expect(doc.tools.findPerson!.effect).toBe('read');
  });
});
