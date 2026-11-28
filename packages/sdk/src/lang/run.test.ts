import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

import { atPath, compilePlugin, setPointer } from './compile';
import { loadDocument, PluginDocError, type PluginDocument } from './load';
import { runTool } from './run';
import { replayEnv } from './testing';

async function doc(files: Record<string, string>): Promise<PluginDocument> {
  return loadDocument(async (p) => {
    if (!(p in files)) throw new Error(`missing ${p}`);
    return files[p]!;
  });
}

const md = (fm: string, body = 'Use the tools.') => `---\nspec: 1\nid: demo\nname: 演示\ndescription: A demo plugin for tests.\nversion: 1.0.0\nauthor: pkuinfo\n${fm}\n---\n\n${body}\n`;

describe('loading', () => {
  test('frontmatter, instructions, tool files', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [example.com]\ntools:\n  hello: tools/hello.yaml', 'Say hello.'),
      'tools/hello.yaml': 'title: 问候\ndescription: Greets someone.\neffect: read\ninput:\n  name: { type: string, default: world }\nreturn: "\'hello \' + input.name"\n',
    });
    expect(d.instructions).toBe('Say hello.');
    expect(Object.keys(d.tools)).toEqual(['hello']);
    const { env } = replayEnv(d, []);
    expect(await runTool(env, 'hello', { name: 'PKU' })).toBe('hello PKU');
  });

  test('every problem is reported with its place', async () => {
    const err = await doc({
      'PLUGIN.md': md('network: [example.com]\ntools:\n  a: tools/a.yaml'),
      'tools/a.yaml': `title: A
description: Broken on purpose.
effect: read
steps:
  - let: x
    value: "1 +"
  - let: y
    request: { url: 'https://evil.com/x' }
  - ability: todos.add
    args: "{ title: 'x' }"
  - frobnicate: 1
`,
    }).catch((e) => e as PluginDocError);
    expect(err).toBeInstanceOf(PluginDocError);
    const issues = (err as PluginDocError).issues.join('\n');
    expect(issues).toContain('steps[0].value');
    expect(issues).toContain('evil.com is not listed in PLUGIN.md network');
    expect(issues).toContain("add 'todos' to PLUGIN.md abilities");
    expect(issues).toContain('todos.add needs effect');
    expect(issues).toContain('steps[3]: unknown step');
  });

  test('manifest errors', async () => {
    const err = await doc({ 'PLUGIN.md': '---\nspec: 1\nid: Bad Id\n---\n' }).catch((e) => e as PluginDocError);
    expect((err as PluginDocError).issues.some((i) => i.includes('id'))).toBe(true);
  });
});

describe('running', () => {
  const free = `title: 空闲教室
description: Free rooms per building.
effect: read
input:
  building: { type: string, optional: true }
constants:
  BUILDINGS: [二教, 理教]
functions:
  freeRanges: "(r) => compactRanges(range(1, 5).filter(i => r['c' + i] == ''))"
steps:
  - let: buildings
    value: "input.building ? [input.building] : BUILDINGS"
  - let: pages
    each: buildings
    concurrency: 2
    request:
      url: https://portal.pku.edu.cn/free.do
      query: { buildingName: '\${item}' }
    as: json
return: "pages.flatMap((p, i) => p.rows.map(r => ({ building: buildings[i], room: r.room, free: freeRanges(r) })))"
`;

  test('each + request + functions', async () => {
    const d = await doc({ 'PLUGIN.md': md('network: [portal.pku.edu.cn]\ntools:\n  free: tools/free.yaml'), 'tools/free.yaml': free });
    const { env, seen } = replayEnv(d, [
      { match: encodeURIComponent('二教'), body: { rows: [{ room: '二教101', c1: '', c2: '', c3: 'x', c4: '' }] } },
      { match: encodeURIComponent('理教'), body: { rows: [{ room: '理教201', c1: 'x', c2: '', c3: '', c4: 'x' }] } },
    ]);
    expect(await runTool(env, 'free', {})).toEqual([
      { building: '二教', room: '二教101', free: '1-2,4' },
      { building: '理教', room: '理教201', free: '2-3' },
    ]);
    expect(seen.map((s) => s.url)).toEqual([`https://portal.pku.edu.cn/free.do?buildingName=${encodeURIComponent('二教')}`, `https://portal.pku.edu.cn/free.do?buildingName=${encodeURIComponent('理教')}`]);
  });

  test('undeclared hosts and redirects are refused at run time', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [a.example.com]\ntools:\n  t: tools/t.yaml'),
      'tools/t.yaml': "title: T\ndescription: Templated host.\neffect: read\ninput:\n  host: { type: string }\nsteps:\n  - let: r\n    request: { url: 'https://${input.host}/x' }\n    as: text\nreturn: r\n",
    });
    const { env } = replayEnv(d, [{ match: '/x', body: 'ok', url: 'https://b.example.com/x' }]);
    await expect(runTool(env, 't', { host: 'evil.com' })).rejects.toThrow(/evil.com is not declared/);
    await expect(runTool(env, 't', { host: 'a.example.com' })).rejects.toThrow(/redirected to b.example.com/);
  });

  test('campus requests, extract, kv cache, check, try', async () => {
    const page = `<ul><li class="item"><a href="/n/1.htm">通知一</a><span class="date">2026-10-20</span></li><li class="item"><a href="/n/2.htm">通知二</a><span class="date">2026-10-21</span></li></ul>`;
    const d = await doc({
      'PLUGIN.md': md('campus: [blackboard]\ntools:\n  latest: tools/latest.yaml'),
      'tools/latest.yaml': `title: 最新通知
description: Latest notices.
effect: read
steps:
  - let: items
    cache: { key: latest, ttl: 10m }
    steps:
      - let: page
        request: { campus: blackboard, url: /notices }
        as: html
      - let: list
        extract:
          from: page
          each: li.item
          fields:
            title: a | text
            href: a | attr href | url
            date: .date | text | date
    return: list
  - check: items.length > 0
    error: 没有通知
  - try:
      - let: broken
        value: "json('nope')"
    catch:
      - let: broken
        value: "'recovered: ' + error.message"
return: "{ items: items.map(i => ({ ...i, date: formatDate(i.date, 'MM-DD') })), broken }"
`,
    });
    const { env, kv, seen } = replayEnv(d, [{ match: '/notices', campus: 'blackboard', body: page, url: 'https://course.pku.edu.cn/notices' }]);
    const first = (await runTool(env, 'latest', {})) as { items: { title: string; href: string; date: string }[]; broken: string };
    expect(first.items).toEqual([
      { title: '通知一', href: 'https://course.pku.edu.cn/n/1.htm', date: '10-20' },
      { title: '通知二', href: 'https://course.pku.edu.cn/n/2.htm', date: '10-21' },
    ]);
    expect(first.broken).toBe('recovered: json(): not valid JSON');
    // Second run is served from the plugin's KV cache: no more requests.
    await runTool(env, 'latest', {});
    expect(seen).toHaveLength(1);
    expect([...kv.data.keys()]).toEqual(['doc:cache:latest']);
  });

  test('paginate follows a cursor until it runs out', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [api.example.com]\ntools:\n  all: tools/all.yaml'),
      'tools/all.yaml': `title: All
description: Every page.
effect: read
steps:
  - let: rows
    paginate:
      start: "1"
      request: { url: 'https://api.example.com/list', query: { page: '\${cursor}' } }
      items: page.rows
      next: "page.hasMore ? cursor + 1 : null"
      max: 5
    as: json
return: rows
`,
    });
    const { env, seen } = replayEnv(d, [
      { match: 'page=1', body: { rows: [1, 2], hasMore: true } },
      { match: 'page=2', body: { rows: [3], hasMore: false } },
    ]);
    expect(await runTool(env, 'all', {})).toEqual([1, 2, 3]);
    expect(seen).toHaveLength(2);
  });

  test('treehole second factor through the verify ability', async () => {
    const d = await doc({
      'PLUGIN.md': md('campus: [treehole]\nabilities: [verify]\ntools:\n  scores: tools/scores.yaml'),
      'tools/scores.yaml': `title: 成绩
description: Scores.
effect: read
input:
  code: { type: string, optional: true }
steps:
  - let: data
    ability: verify.treehole
    args: "{ request: { url: '/chapi/api/course/score_v2' }, code: input.code }"
return: data
`,
    });
    const first = replayEnv(d, [{ match: 'score_v2', campus: 'treehole', body: { code: 40077, success: false } }]);
    expect(await runTool(first.env, 'scores', {})).toMatchObject({ status: 'verification_required', kind: 'course', methods: ['otp', 'sms'] });
    expect(first.kv.data.get('verify:pending')).toBe('course');

    const second = replayEnv(
      d,
      [
        { match: 'password_get_token', campus: 'treehole', body: { success: true } },
        { match: 'score_v2', campus: 'treehole', body: { success: true, data: { gpa: 3.9 } } },
      ],
      { kv: { 'verify:pending': 'course' } },
    );
    expect(await runTool(second.env, 'scores', { code: '123456' })).toEqual({ gpa: 3.9 });
    expect(second.seen.map((s) => s.url)).toEqual(['/chapi/api/course/password_get_token', '/chapi/api/course/score_v2']);
  });

  test('as: image reads a campus picture as a data: URI, and anything else as no picture', async () => {
    const d = await doc({
      'PLUGIN.md': md('campus: [treehole]\ntools:\n  pic: tools/pic.yaml'),
      'tools/pic.yaml': "title: P\ndescription: A picture.\neffect: read\nuserOnly: true\ninput:\n  id: { type: string }\nsteps:\n  - let: r\n    request: { campus: treehole, url: '/media/getThumbnail', query: { id: '${input.id}' } }\n    as: image\nreturn: r\n",
    });
    const { env, seen } = replayEnv(d, [
      { match: 'id=1', campus: 'treehole', text: '/9j/4AAQ', headers: { 'content-type': 'image/jpeg' } },
      { match: 'id=2', campus: 'treehole', text: '{"code":1}', headers: { 'content-type': 'application/json' } },
      { match: 'id=3', campus: 'treehole', status: 404, text: '', headers: { 'content-type': 'image/png' } },
    ]);
    expect(await runTool(env, 'pic', { id: '1' })).toEqual({ uri: 'data:image/jpeg;base64,/9j/4AAQ', bytes: 6 });
    expect(seen[0]).toMatchObject({ campus: 'treehole', responseType: 'base64' });
    expect(await runTool(env, 'pic', { id: '2' })).toBeNull();
    expect(await runTool(env, 'pic', { id: '3' })).toBeNull();
  });

  test('limits: undeclared campus service, step budget', async () => {
    const d = await doc({
      'PLUGIN.md': md('campus: [card]\ntools:\n  t: tools/t.yaml'),
      'tools/t.yaml': "title: T\ndescription: Loops.\neffect: read\ninput:\n  svc: { type: string }\nsteps:\n  - let: r\n    request: { campus: '${input.svc}', url: /x }\nreturn: r\n",
    });
    const { env } = replayEnv(d, []);
    await expect(runTool(env, 't', { svc: 'its' })).rejects.toThrow(/'its' is not declared/);
  });
});

describe('shared file and trimmed input', () => {
  test('tools see shared constants/functions; their own win; trim', async () => {
    const d = await doc({
      'PLUGIN.md': md('shared: shared.yaml\ntools:\n  a: tools/a.yaml\n  b: tools/b.yaml'),
      'shared.yaml': 'constants:\n  N: 2\n  NAME: shared\nfunctions:\n  twice: "(x) => x * N"\n',
      'tools/a.yaml': 'title: A\ndescription: Uses shared.\neffect: read\ninput:\n  s: { type: string, trim: true, max: 3 }\nreturn: "{ v: twice(3), name: NAME, s: input.s }"\n',
      'tools/b.yaml': 'title: B\ndescription: Overrides.\neffect: read\nconstants:\n  NAME: own\nreturn: NAME\n',
    });
    const { env } = replayEnv(d, []);
    const { inputZod } = await import('./compile');
    expect(await runTool(env, 'a', inputZod(d.tools.a!.input).parse({ s: '  ab  ' }) as never)).toEqual({ v: 6, name: 'shared', s: 'ab' });
    expect(await runTool(env, 'b', {})).toBe('own');
  });
});

describe('host injection (cloud server)', () => {
  test('secrets only inside request templates; server abilities; no campus', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [api.example.com]\ncampus: [card]\ntools:\n  t: tools/t.yaml\n  leak: tools/leak.yaml\n  card: tools/card.yaml'),
      'tools/t.yaml': "title: T\ndescription: Uses a key.\neffect: read\nsteps:\n  - let: r\n    request: { url: 'https://api.example.com/x', query: { key: '${secrets.KEY}' } }\n    as: json\n  - let: saved\n    ability: store.put\n    args: '{ v: r.v, who: caller.id }'\nreturn: saved\n",
      'tools/leak.yaml': 'title: L\ndescription: Tries to leak.\neffect: read\nreturn: secrets.KEY\n',
      'tools/card.yaml': "title: C\ndescription: Campus on server.\neffect: read\nsteps:\n  - request: { campus: card, url: /x }\n",
    }).catch(() => null);
    // `store.put` is unknown to the phone's ability table: the document only validates on the server.
    expect(d).toBeNull();
  });

  test('runner with an injected ability table', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [api.example.com]\ncampus: [card]\ntools:\n  t: tools/t.yaml\n  leak: tools/leak.yaml\n  card: tools/card.yaml'),
      'tools/t.yaml': "title: T\ndescription: Uses a key.\neffect: write\nsteps:\n  - let: r\n    request: { url: 'https://api.example.com/x', query: { key: '${secrets.KEY}' } }\n    as: json\nreturn: \"{ v: r.v, who: caller.id }\"\n",
      'tools/leak.yaml': 'title: L\ndescription: Tries to leak.\neffect: read\nreturn: secrets.KEY\n',
      'tools/card.yaml': "title: C\ndescription: Campus on server.\neffect: read\nsteps:\n  - let: r\n    request: { campus: card, url: /x }\nreturn: r\n",
    });
    const { env, seen } = replayEnv(d, [{ match: 'api.example.com/x', body: { v: 1 } }]);
    const server = { ...env, secrets: { KEY: 's3cret' }, scope: { caller: { id: 'u_1' } }, campus: false };
    expect(await runTool(server, 't', {})).toEqual({ v: 1, who: 'u_1' });
    expect(seen[0]!.url).toBe('https://api.example.com/x?key=s3cret');
    await expect(runTool(server, 'leak', {})).rejects.toThrow(/unknown name 'secrets'/);
    await expect(runTool(server, 'card', {})).rejects.toThrow(/only available on the phone/);
  });
});

describe('compiling', () => {
  test('a document becomes a PluginDef with strict defaults when unverified', async () => {
    const d = await doc({
      'PLUGIN.md': md(
        'campus: [card]\nnetwork: [example.com]\ndefaultModes: { write: auto }\ntools:\n  get: tools/get.yaml\ndataSources:\n  balance: { tool: get, ttl: 5m }\ncommands:\n  hi: { description: Say hi, prompt: "hi {{input}}" }\ni18n:\n  en: { name: Demo, tools: { get: { title: Get } } }',
      ),
      'tools/get.yaml': 'title: 取\ndescription: Gets a thing.\neffect: read\ninput:\n  n: { type: integer, min: 1, max: 9, default: 3 }\nreturn: input.n\n',
    });
    const p = compilePlugin(d, { verified: false, fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) });
    expect(p.requires?.sort()).toEqual(['campus-session', 'network']);
    expect(p.scopes).toEqual(['example.com', 'campus:card']);
    expect(p.defaultModes).toEqual({ read: 'auto', write: 'ask', money: 'ask', public: 'ask' });
    expect(p.tools.get!.untrusted).toBe(true);
    expect(p.tools.get!.input.parse({})).toEqual({ n: 3 });
    expect(() => p.tools.get!.input.parse({ n: 20 })).toThrow();
    expect(p.dataSources?.balance).toEqual({ title: '取', tool: 'get', args: undefined, ttlMs: 300_000 });
    expect(p.contributes?.commands?.hi).toMatchObject({ prompt: 'hi {{input}}' });
    expect(p.i18n?.en?.name).toBe('Demo');
    const verified = compilePlugin(d, { verified: true, fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) });
    expect(verified.defaultModes).toEqual({ write: 'auto' });
    expect(verified.tools.get!.untrusted).toBe(false);
  });
});

describe('server functions on the phone', () => {
  test('fn bindings get a backing read tool; server: derives cloud uses; disclosure required', async () => {
    const base = (extra: string) => ({
      'PLUGIN.md': md(`tools:\n  local: tools/local.yaml\nwidgets:\n  w: widgets/w.json\n${extra}`),
      'tools/local.yaml': 'title: L\ndescription: Local tool.\neffect: read\nreturn: "1"\n',
      'widgets/w.json': JSON.stringify({ title: 'W', spec: { root: 'a', elements: { a: { type: 'Text', props: { text: 'x' } } } }, bindings: { '/crowd': { fn: 'crowd' }, '/n': { tool: 'local' } } }),
    });
    const server = 'server:\n  functions:\n    crowd: { effect: read, access: public, return: "1" }';
    const err = await doc(base(server)).catch((e) => e as PluginDocError);
    expect((err as PluginDocError).issues.join('\n')).toContain('must say what leaves the device');

    const d = await doc(base(`cloud:\n  disclosure: { zh: ['上报的拥挤程度'] }\n${server}`));
    const calls: unknown[] = [];
    const p = compilePlugin(d, { verified: true, fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) });
    expect(p.cloud).toMatchObject({ protocol: 1, e2e: false, uses: ['functions'], disclosure: { zh: ['上报的拥挤程度'] } });
    expect(p.requires).toContain('cloud');
    const backing = p.tools.fn_crowd!;
    expect(backing.effect).toBe('read');
    const cloud = { functions: { invoke: async (fn: string, input: unknown) => (calls.push([fn, input]), { level: 'low' }) } };
    expect(await backing.execute({}, { cloud } as never)).toEqual({ level: 'low' });
    expect(calls).toEqual([['crowd', {}]]);

    const bad = await doc({ ...base(`cloud:\n  disclosure: { zh: ['x'] }\n${server}`), 'widgets/w.json': JSON.stringify({ title: 'W', spec: { root: 'a', elements: {} }, bindings: { '/x': { fn: 'nope' } } }) }).catch((e) => e as PluginDocError);
    expect((bad as PluginDocError).issues.join('\n')).toContain("no server function 'nope'");
  });
});

describe('signed-in account', () => {
  test('plugins with campus services see account { signedIn, username }; others do not', async () => {
    const withCampus = await doc({ 'PLUGIN.md': md('campus: [elective]\ntools:\n  who: tools/who.yaml'), 'tools/who.yaml': 'title: W\ndescription: Who is signed in.\neffect: read\nreturn: account\n' });
    const status = () => ({ signedIn: true, username: '2100012345', name: '某某' });
    const p = compilePlugin(withCampus, { verified: true, fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) });
    expect(await p.tools.who!.execute({}, { services: { campus: { status } }, kv: {} } as never)).toEqual({ signedIn: true, username: '2100012345' });

    const noCampus = await doc({ 'PLUGIN.md': md('tools:\n  who: tools/who.yaml'), 'tools/who.yaml': 'title: W\ndescription: Who is signed in.\neffect: read\nreturn: account\n' });
    const q = compilePlugin(noCampus, { verified: true, fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) });
    await expect(q.tools.who!.execute({}, { services: { campus: { status } }, kv: {} } as never)).rejects.toThrow(/unknown name 'account'/);
  });
});


describe('request fields that evaluate to null', () => {
  test('are left out instead of being sent as "null"', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [api.example.com]\ntools:\n  t: tools/t.yaml'),
      'tools/t.yaml': "title: T\ndescription: GET or POST.\neffect: read\ninput:\n  q: { type: string, optional: true }\nsteps:\n  - let: r\n    request: { url: 'https://api.example.com/x', method: \"${input.q ? 'POST' : null}\", body: '${input.q ?? null}', contentType: \"${input.q ? 'text/plain' : null}\" }\n    as: text\nreturn: r\n",
    });
    const { env, seen } = replayEnv(d, [{ match: '/x', body: 'a' }, { match: '/x', body: 'b' }]);
    await runTool(env, 't', {});
    await runTool(env, 't', { q: 'hi' });
    expect(seen.map((s) => [s.method, s.body ?? null])).toEqual([
      ['GET', null],
      ['POST', 'hi'],
    ]);
  });
});

describe('kv legacy fallback', () => {
  test('reads a key written by the TypeScript version of the plugin', async () => {
    const d = await doc({
      'PLUGIN.md': md('tools:\n  t: tools/t.yaml'),
      'tools/t.yaml': 'title: T\ndescription: Legacy key.\neffect: read\nsteps:\n  - let: a\n    kv: get\n    key: old\n    legacy: true\n  - let: b\n    kv: get\n    key: old\nreturn: "{ a, b }"\n',
    });
    const { env } = replayEnv(d, [], { kv: { old: { x: 1 } } });
    expect(await runTool(env, 't', {})).toEqual({ a: { x: 1 }, b: null });
  });
});


describe('multipart uploads', () => {
  const PICKED = [{ name: 'hw1.pdf', mime: 'application/pdf', size: 3, uri: 'content://picker/1' }];
  const files = (steps: string) => ({
    'PLUGIN.md': md('campus: [blackboard]\nabilities: [files]\ntools:\n  up: tools/up.yaml'),
    'tools/up.yaml': `title: 上传\ndescription: Upload a picked file.\neffect: write\nuserOnly: true\nsteps:\n${steps}\nreturn: r\n`,
  });
  const env = async (steps: string) => {
    const d = await doc(files(steps));
    return replayEnv(d, [{ match: '/upload', campus: 'blackboard', body: 'ok' }], { services: { files: { pick: async () => structuredClone(PICKED) } } as never });
  };

  test('sends ordered fields and the files picked in this run', async () => {
    const r = await env(`  - let: picked
    ability: files.pick
  - let: r
    request:
      campus: blackboard
      url: /upload
      multipart:
        fields: "\${[['a', '1'], ['a', 2], ['b', null]]}"
        files: "\${picked.map((f, i) => ({ ...f, field: 'file' + i }))}"
    as: text`);
    expect(await runTool(r.env, 'up', {})).toBe('ok');
    expect(r.seen[0]!.method).toBe('POST');
    expect(r.seen[0]!.multipart).toEqual({ fields: [['a', '1'], ['a', '2'], ['b', '']], files: [{ field: 'file0', name: 'hw1.pdf', mime: 'application/pdf', uri: 'content://picker/1' }] });
  });

  test('refuses a file the user did not pick', async () => {
    const r = await env(`  - let: r
    request:
      campus: blackboard
      url: /upload
      multipart: { files: [{ field: f, uri: 'file:///data/data/app/secrets.db' }] }
    as: text`);
    await expect(runTool(r.env, 'up', {})).rejects.toThrow('files.pick');
    expect(r.seen).toEqual([]);
  });

  test('is campus-only and excludes other bodies', async () => {
    const d = await doc({
      'PLUGIN.md': md('network: [example.com]\ntools:\n  up: tools/up.yaml'),
      'tools/up.yaml': "title: 上传\ndescription: Public upload.\neffect: write\nuserOnly: true\nsteps:\n  - let: r\n    request: { url: 'https://example.com/upload', multipart: { fields: { a: 1 } } }\n    as: text\nreturn: r\n",
    });
    await expect(runTool(replayEnv(d, []).env, 'up', {})).rejects.toThrow('only for campus');
    const r = await env("  - let: r\n    request: { campus: blackboard, url: /upload, form: { a: 1 }, multipart: { fields: { a: 1 } } }\n    as: text");
    await expect(runTool(r.env, 'up', {})).rejects.toThrow('combined');
  });

  test('picking and uploading need a userOnly tool (a tap, never the agent)', async () => {
    const bad = (steps: string) =>
      doc({
        'PLUGIN.md': md('campus: [blackboard]\nabilities: [files]\ntools:\n  up: tools/up.yaml'),
        'tools/up.yaml': `title: 上传\ndescription: Agent-callable upload.\neffect: write\nsteps:\n${steps}\nreturn: 1\n`,
      }).then(() => '', (e: Error) => e.message);
    expect(await bad('  - ability: files.pick')).toContain('needs userOnly');
    expect(await bad("  - request: { campus: blackboard, url: /upload, multipart: { fields: { a: 1 } } }")).toContain('needs userOnly');
  });

  test('a pick in one tap can be submitted in the next (the plugin keeps its picks)', async () => {
    const d = await doc({
      'PLUGIN.md': md('campus: [blackboard]\nabilities: [files]\ntools:\n  choose: tools/choose.yaml\n  send: tools/send.yaml'),
      'tools/choose.yaml': 'title: 选文件\ndescription: Pick.\neffect: read\nuserOnly: true\nsteps:\n  - let: f\n    ability: files.pick\nreturn: f\n',
      'tools/send.yaml': "title: 提交\ndescription: Send.\neffect: write\nuserOnly: true\ninput:\n  uri: { type: string }\nsteps:\n  - let: r\n    request: { campus: blackboard, url: /upload, multipart: { files: [{ field: f, uri: '${input.uri}' }] } }\n    as: text\nreturn: r\n",
    });
    const r = replayEnv(d, [{ match: '/upload', campus: 'blackboard', body: 'ok' }], { services: { files: { pick: async () => structuredClone(PICKED) } } as never });
    const shared = { ...r.env, picked: new Map() };
    await runTool(shared, 'choose', {});
    expect(await runTool(shared, 'send', { uri: 'content://picker/1' })).toBe('ok');
    await expect(runTool(r.env, 'send', { uri: 'content://picker/1' })).rejects.toThrow('files.pick');
  });
});

describe('secure screens and QR codes', () => {
  const plugin = (view: string, kind = 'screens') =>
    doc({
      'PLUGIN.md': md(`tools:\n  code: tools/code.yaml\n${kind}:\n  pay: views/pay.json`),
      'tools/code.yaml': "title: 付款码\ndescription: The code.\neffect: read\nuserOnly: true\nreturn: \"'x'\"\n",
      'views/pay.json': view,
    }).then(
      (d) => d,
      (e: Error) => e.message,
    );
  const view = (value: unknown, extra = '') =>
    `{ "title": "付款码"${extra}, "spec": { "root": "q", "elements": { "q": { "type": "QRCode", "props": { "value": ${JSON.stringify(value)} } } } } }`;

  test('a screen can be secure, with brightness', async () => {
    const d = await plugin(view({ $state: '/code' }, ', "secure": { "brightness": true }'));
    expect(typeof d === 'string' ? d : d.screens.pay!.secure).toEqual({ brightness: true });
  });

  test('a widget cannot be secure', async () => {
    expect(await plugin(view({ $state: '/code' }, ', "secure": {}'), 'widgets')).toContain('only screens can be secure');
  });

  test('a QR code value is bound, never written into the file', async () => {
    expect(await plugin(view('https://pay.example/123'))).toContain('QRCode value must be bound');
  });
});

describe('run budget', () => {
  // Two each steps of `half` requests (each takes at most 50 items).
  const crawl = (extra: string, half: number, call = false) =>
    doc({
      'PLUGIN.md': md('network: [example.com]\ntools:\n  t: tools/t.yaml\n  one: tools/one.yaml'),
      'tools/one.yaml': "title: 一个\ndescription: One request.\neffect: read\nsteps:\n  - let: r\n    request: { url: 'https://example.com/p' }\n    as: text\nreturn: r\n",
      'tools/t.yaml': `title: 抓取\ndescription: Many requests.\neffect: read\n${extra}steps:\n${['a', 'b']
        .map((v) => `  - let: ${v}\n    each: "range(0, ${half})"\n    ${call ? 'steps:\n      - let: x\n        call: one\n        input: "{}"\n    return: x' : "request: { url: 'https://example.com/p' }"}\n`)
        .join('')}return: a.length + b.length\n`,
    }).then((d) => runTool(replayEnv(d, Array.from({ length: half * 2 }, () => ({ match: '/p', body: 'x' }))).env, 't', {}));

  test('a tool may ask for more requests, up to 200', async () => {
    expect(await crawl('', 31).catch((e: Error) => e.message)).toContain('more than 60 requests');
    expect(await crawl('limits: { requests: 100 }\n', 50)).toBe(100);
    const big = await doc({
      'PLUGIN.md': md('tools:\n  t: tools/t.yaml'),
      'tools/t.yaml': 'title: T\ndescription: Too many.\neffect: read\nlimits: { requests: 500 }\nreturn: 1\n',
    }).catch((e: Error) => e.message);
    expect(typeof big).toBe('string');
  });

  test('called tools count against the caller (call is no way around the limits)', async () => {
    expect(await crawl('', 31, true).catch((e: Error) => e.message)).toContain('more than 60 requests');
  });
});

describe('commands that open a screen', () => {
  test('compile to a navigate run; a missing screen is reported', async () => {
    const files = (cmd: string) => ({
      'PLUGIN.md': md(`tools:\n  t: tools/t.yaml\nscreens:\n  pay: views/pay.json\ncommands:\n  ${cmd}`),
      'tools/t.yaml': 'title: T\ndescription: Nothing.\neffect: read\nreturn: 1\n',
      'views/pay.json': '{ "title": "付", "presentation": "modal", "spec": { "root": "a", "elements": { "a": { "type": "Text", "props": { "text": "x" } } } } }',
    });
    const d = await doc(files('pay: { description: 打开付款码, screen: pay }'));
    const plugin = compilePlugin(d, { fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }) } as never);
    const hrefs: string[] = [];
    await (plugin.contributes!.commands!.pay as { run: (i: string, c: unknown) => unknown }).run('', { navigate: (h: string) => hrefs.push(h) });
    expect(hrefs).toEqual(['/m/demo/pay']);
    expect(await doc(files('pay: { description: 打开, screen: nope }')).catch((e: Error) => e.message)).toContain("no screen 'nope'");
    expect(await doc(files('pay: { description: 打开, screen: pay, prompt: hi }')).catch((e: Error) => e.message)).toContain('either prompt or screen');
  });
});

describe('signed campus forms', () => {
  const plugin = (req: string) =>
    doc({
      'PLUGIN.md': md('campus: [card]\ntools:\n  order: tools/order.yaml'),
      'tools/order.yaml': `title: 下单\ndescription: Signed order.\neffect: money\nconstants:\n  SECRET: s3cret\nsteps:\n  - let: r\n    request: ${req}\n    as: response\nreturn: r.status\n`,
    });
  const SIGNED = "{ campus: card, url: /order, authIn: form, form: { tranamt: '5', empty: '', NONCE: abc }, sign: { field: SIGN, case: upper, exclude: [SECRET_KEY], suffix: 'SECRET_KEY=${SECRET}' } }";

  test('the token joins the form and the signature covers it; the plugin never sees it', async () => {
    const d = await plugin(SIGNED);
    const r = replayEnv(d, [{ match: '/order', campus: 'card', status: 302, body: '' }]);
    expect(await runTool(r.env, 'order', {})).toBe(302);
    const form = r.seen[0]!.form!;
    const expected = createHash('sha256').update('NONCE=abc&synjones-auth=bearer test-token&tranamt=5&SECRET_KEY=s3cret').digest('hex').toUpperCase();
    expect(form).toEqual({ tranamt: '5', empty: '', NONCE: 'abc', 'synjones-auth': 'bearer test-token', SIGN: expected });
    expect(r.seen[0]!.method).toBe('POST');
  });

  test('only for campus forms', async () => {
    const r = replayEnv(await plugin("{ campus: card, url: /order, authIn: form, json: { a: 1 } }"), []);
    await expect(runTool(r.env, 'order', {})).rejects.toThrow('need form');
    const r2 = replayEnv(await plugin("{ campus: card, url: /order, form: { a: 1 }, sign: { field: SIGN, hash: md5 } }"), []);
    await expect(runTool(r2.env, 'order', {})).rejects.toThrow('only sha256');
  });
});

describe('legacy ids', () => {
  const files = (legacy: string) => ({
    'PLUGIN.md': md(`tools:\n  cardBalance: tools/t.yaml\nlegacy:\n${legacy}`),
    'tools/t.yaml': 'title: T\ndescription: Balance.\neffect: read\nreturn: 1\n',
  });
  const fetch = async () => ({ status: 200, url: '', headers: {}, body: '' });

  test('pass through for verified plugins only; targets must exist', async () => {
    const d = await doc(files("  pluginIds: [campus-card]\n  tools: { 'campus-card.getBalance': cardBalance }"));
    expect(compilePlugin(d, { fetch, verified: true } as never).legacy).toEqual({ pluginIds: ['campus-card'], tools: { 'campus-card.getBalance': 'cardBalance' } });
    expect(compilePlugin(d, { fetch, verified: false } as never).legacy).toBeUndefined();
    expect(await doc(files("  tools: { 'campus-card.getBalance': nope }")).catch((e: Error) => e.message)).toContain("no tool 'nope'");
    expect(await doc(files("  widgets: { 'campus-card.balance': nope }")).catch((e: Error) => e.message)).toContain("no widget 'nope'");
  });
});

describe('live screen bindings', () => {
  const plugin = (binding: string, kind = 'screens') =>
    doc({
      'PLUGIN.md': md(`tools:\n  code: tools/code.yaml\n${kind}:\n  pay: views/pay.json`),
      'tools/code.yaml': "title: 付款码\ndescription: The code.\neffect: read\nuserOnly: true\nreturn: \"{ code: 'x' }\"\n",
      'views/pay.json': `{ "title": "付款码", "secure": ${kind === 'screens' ? '{}' : 'null'}, "spec": { "root": "q", "elements": { "q": { "type": "QRCode", "props": { "value": { "$state": "/pay/code" } } } } }, "bindings": { "/pay": ${binding} } }`.replace('"secure": null, ', ''),
    }).then(
      () => '',
      (e: Error) => e.message,
    );

  test('refreshSeconds is for screens, tools, and not with ttlMinutes', async () => {
    expect(await plugin('{ "tool": "code", "refreshSeconds": 30 }')).toBe('');
    expect(await plugin('{ "tool": "code", "refreshSeconds": 30 }', 'widgets')).toContain('screens only');
    expect(await plugin('{ "tool": "code", "refreshSeconds": 30, "ttlMinutes": 1 }')).toContain('screens only');
    expect(await plugin('{ "tool": "code", "refreshSeconds": 2 }')).toBeTruthy();
  });

  test('values land at their JSON pointer; path picks inside the result', () => {
    expect(setPointer({ a: 1 }, '/pay', { code: 'x' })).toEqual({ a: 1, pay: { code: 'x' } });
    expect(setPointer({ card: { n: 1 } }, '/card/code', 'x')).toEqual({ card: { n: 1, code: 'x' } });
    expect(atPath({ list: [{ code: 'x' }] }, 'list[0].code')).toBe('x');
  });
});

describe('dayScoped tools', () => {
  test('reach the compiled ToolDef', async () => {
    const d = await doc({ 'PLUGIN.md': md('tools:\n  today: tools/t.yaml'), 'tools/t.yaml': 'title: 今天\ndescription: Today.\neffect: read\ndayScoped: true\nreturn: 1\n' });
    const p = compilePlugin(d, { fetch: async () => ({ status: 200, url: '', headers: {}, body: '' }), verified: true } as never);
    expect(p.tools!.today!.dayScoped).toBe(true);
  });
});

describe('jobs that answer later (sse, poll)', () => {
  const plugin = (tool: string) =>
    doc({
      'PLUGIN.md': md('network: [ai.example.com]\ntools:\n  ask: tools/ask.yaml'),
      'tools/ask.yaml': `title: 提问\ndescription: Asks a remote assistant.\neffect: read\n${tool}`,
    });

  test('as: sse reads the whole stream into events', async () => {
    const d = await plugin(`steps:
  - let: events
    request: { url: 'https://ai.example.com/chat', method: POST, json: "{ q: 'hi' }", timeout: 90s }
    as: sse
return: "join(map(filter(events, (e) => e.event == 'delta'), (e) => e.data.text), '')"
`);
    const body = ': keep-alive\n\nevent: delta\ndata: {"text":"你"}\n\nevent: delta\r\ndata: {"text":"好"}\r\n\r\nevent: done\ndata: [DONE]\n\n';
    const { env, seen } = replayEnv(d, [{ match: 'ai.example.com/chat', text: body, headers: { 'content-type': 'text/event-stream' } }]);
    expect(await runTool(env, 'ask', {})).toBe('你好');
    expect(seen[0]!.method).toBe('POST');
  });

  test('poll repeats until the job is done, then returns that result', async () => {
    const d = await plugin(`steps:
  - let: h
    poll:
      request: { url: 'https://ai.example.com/history' }
      until: "result.status == 'completed'"
      every: 1s
      max: 5
return: "{ answer: h.answer }"
`);
    const pending = JSON.stringify({ status: 'running' });
    const { env, seen } = replayEnv(d, [
      { match: 'history', text: pending },
      { match: 'history', text: pending },
      { match: 'history', text: JSON.stringify({ status: 'completed', answer: 42 }) },
    ]);
    expect(await runTool(env, 'ask', {})).toEqual({ answer: 42 });
    expect(seen.length).toBe(3);
  });

  test('poll gives up after max with its error', async () => {
    const d = await plugin(`steps:
  - let: h
    poll:
      request: { url: 'https://ai.example.com/history' }
      until: "result.status == 'completed'"
      max: 2
      error: 还没答完（第 \${attempt + 1} 次）
return: h
`);
    const pending = JSON.stringify({ status: 'running' });
    const { env } = replayEnv(d, [{ match: 'history', text: pending }, { match: 'history', text: pending }]);
    expect(runTool(env, 'ask', {})).rejects.toThrow('还没答完（第 2 次）');
  });

  test('poll without until, and unknown poll fields, are load errors', async () => {
    const err = await plugin(`steps:
  - let: h
    poll: { request: { url: 'https://ai.example.com/x' }, every: 1s, forever: true }
return: h
`).catch((e) => e as PluginDocError);
    const issues = (err as PluginDocError).issues.join('\n');
    expect(issues).toContain('needs until');
    expect(issues).toContain('poll.forever');
  });
});

describe('view actions', () => {
  test('an action the app does not know is a load error', async () => {
    const err = await doc({
      'PLUGIN.md': md('network: [example.com]\ntools:\n  t: tools/t.yaml\nscreens:\n  home: screens/home.json'),
      'tools/t.yaml': 'title: T\ndescription: A tool.\neffect: read\nreturn: "1"\n',
      'screens/home.json': JSON.stringify({ title: 'Home', spec: { root: 'b', elements: { b: { type: 'Button', props: { label: 'Go', variant: null }, on: { press: { action: 'sendMessage', params: { text: 'hi' } } } } } } }),
    }).catch((e) => e as PluginDocError);
    expect((err as PluginDocError).issues.join('\n')).toContain("unknown action 'sendMessage'");
  });
});

describe('captcha.clickWord', () => {
  const files = (steps: string, userOnly = true) => ({
    'PLUGIN.md': md('abilities: [captcha]\ntools:\n  solve: tools/solve.yaml'),
    'tools/solve.yaml': `title: 验证\ndescription: Solve a captcha.\neffect: read\n${userOnly ? 'userOnly: true\n' : ''}steps:\n${steps}\nreturn: a\n`,
  });
  const ask = `  - let: a
    ability: captcha.clickWord
    args: "{ image: 'data:image/png;base64,iVBORw0K', words: ['旁', '直', '题'], secretKey: 'FASjBGKhkaYRs3Yw', token: 't0', title: '  场馆  ' }"`;

  test('hands clean arguments to the host and returns its answer', async () => {
    const seen: unknown[] = [];
    const d = await doc(files(ask));
    const r = replayEnv(d, [], { services: { captcha: { clickWord: async (q: unknown) => (seen.push(q), { pointJson: 'P', captchaVerification: 'V' }) } } as never });
    expect(await runTool(r.env, 'solve', {})).toEqual({ pointJson: 'P', captchaVerification: 'V' });
    expect(seen).toEqual([{ image: 'iVBORw0K', words: ['旁', '直', '题'], secretKey: 'FASjBGKhkaYRs3Yw', token: 't0', title: '场馆' }]);
  });

  test('null when the user cancels; clear errors without a host or with bad input', async () => {
    const d = await doc(files(ask));
    expect(await runTool(replayEnv(d, [], { services: { captcha: { clickWord: async () => null } } as never }).env, 'solve', {})).toBeNull();
    await expect(runTool(replayEnv(d, []).env, 'solve', {})).rejects.toThrow('can’t show a captcha');
    const bad = await doc(files("  - let: a\n    ability: captcha.clickWord\n    args: \"{ image: 'x', words: [], token: 't' }\""));
    await expect(runTool(replayEnv(bad, [], { services: { captcha: { clickWord: async () => null } } as never }).env, 'solve', {})).rejects.toThrow('words');
  });

  test('only a userOnly tool (a tap) may show one', async () => {
    const err = await doc(files(ask, false)).then(() => '', (e: Error) => e.message);
    expect(err).toContain('needs userOnly');
  });

  test('time the user spends tapping does not count against the run limit', async () => {
    const d = await doc(files(`${ask}\n  - let: b\n    value: 1`));
    const slow = { captcha: { clickWord: () => new Promise((res) => setTimeout(() => res({ pointJson: 'P', captchaVerification: 'V' }), 1200)) } };
    const { env } = replayEnv(d, [], { services: slow as never });
    expect(await runTool({ ...env, limits: { wallMs: 500 } }, 'solve', {})).toEqual({ pointJson: 'P', captchaVerification: 'V' });
  });
});
