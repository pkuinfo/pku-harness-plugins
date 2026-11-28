/**
 * The plugin language in one page, for the model (`plugins.reference`) and other tools. Keep it
 * in step with pku-harness docs/PLUGIN-LANGUAGE.md; it is sent only when the agent asks for it.
 */
export const LANGUAGE_REFERENCE = `# PKU harness plugin language (spec 1)

A plugin is a folder: PLUGIN.md (YAML frontmatter = manifest, Markdown body = instructions for
the AI) + files it names (tools/*.yaml, widgets/*.json, screens/*.json). Pass them to plugins
tools as { "PLUGIN.md": "...", "tools/x.yaml": "..." }.

## PLUGIN.md frontmatter
spec: 1 · id: kebab-case · name · description (4–200) · version: 1.0.0 · author
optional: icon, homepage, shared: shared.yaml ({ constants, functions } every tool sees), campus: [card|its|treehole|blackboard|elective|cwfw|cwpay|bdkj|library|library-space|mail|rec|xiaobei|zhixue|epe|disk|simso|wyqqh|wproc|repair|directory|hospital]
(campus services called with the user's signed-in session), network: [host, *.host] (public
HTTPS hosts), abilities: [verify|otp|todos|timetable|scheduler|browser|campusPage|sms|files|crypto|cloud|captcha],
tools: { name: tools/name.yaml }, dataSources: { name: { tool, args?, ttl: 10m } },
widgets: { name: widgets/name.json }, screens, settings, commands: { name: { description, prompt: "...{{input}}" | screen: name } },
i18n: { en: { name, description, tools: { name: { title } } } }, legacy: { pluginIds, tools: { 'old.tool': tool }, widgets } (verified plugins: carry over saved ids)

## Tool file (YAML)
title (short, Chinese) · summary (one short line for people, shown before install; translate in i18n.en.tools.<name>.summary) · description (for the AI, never shown to users) · effect: read|write|money|public ·
untrusted?: true when results carry third-party text · dayScoped?: true when the result is about today (widgets never show yesterday's cache) · input: { field: { type: string|number|integer|boolean|array|object, enum?, default?, optional?, min?, max?, pattern?, trim?, description? } } ·
constants: { NAME: data } · functions: { f: "(a, b) => expr" } · steps: [...] · return: expr · limits?: { requests ≤ 200, seconds ≤ 120 }

## Steps (run in order; \`let: name\` binds the result)
- { let, value: expr }
- { let, request: { campus?: service, url, method?, query?, headers?, json? | form? | body?+contentType? | multipart?, timeout?, maxSize? }, as: json|text|html|response|sse }
  method: GET|POST (public); campus requests may also PUT|DELETE.
  sse: a text/event-stream read to its end (set timeout, up to the tool's seconds) → [{ event, id, data }], data parsed when JSON.
  campus url = path on that service; public url must be https on a network host. html → a node for select().
  authIn: form (campus): the host adds the session token to form; sign: { field, suffix?, case?: upper, exclude? } sets field = sha256 of the sorted non-empty k=v& pairs + suffix (the plugin never sees the token).
  multipart (campus POST only): { fields: { k: v } | [[k, v], ...], files: [{ field, uri, name? }] }; each uri must be a file the user picked (files.pick). The tool needs userOnly: true.
- { let, each: listExpr, concurrency?: 1–4, request | steps + return | value }  (item, index in scope; ≤ 50 items)
- { let, paginate: { start?, request (uses cursor), items: expr (page), next: expr (null stops), max ≤ 30 (number or expr) } }
- { let, poll: { request, until: expr (result, attempt), every?: 2s (0.5–30 s), max?: 1–60 (default 20), error?: "template" } }
  repeats the request until "until" holds and returns that result (a job that answers later); else fails with error.
- { let, extract: { from: expr, each: css, fields: { name: "css | text" } }, limit? }
  pipes: text, html, attr X, data X, url (absolute), num, date, match RE [group], trim, squash; "." or "" = the item
- { if: expr, then: [steps], else?: [steps] } · { check: expr, error: "template" } · { return: expr }
- { try: [steps], catch: [steps] }  (error.message in catch)
- { let?, kv: get|set|delete, key: "template", value?: expr, ttl? }  (plugin's own storage)
- { let, cache: { key, ttl: 10m, staleOnError?: true, refresh?: expr }, steps: [...], return: expr }
- { let, call: otherTool, input: expr } · { let, ability: group.op, args: expr }
Abilities: verify.treehole { request, code?, via? } (SMS/OTP second factor; returns data or
{status:'verification_required'}), verify.treeholeSendCode, otp.code, todos.list/add/update/setDone/remove,
timetable.get/upsert/remove, scheduler.list/create/update/remove, browser.open {url}, campusPage.open {service},
sms.awaitCode, files.pick (userOnly tools), captcha.clickWord { image, words, secretKey, token, title? } (userOnly tools: the user taps the
words on the picture → { pointJson, captchaVerification } or null; never solve a captcha any other way), crypto.sha256 {text}, cloud.call {fn, input}. The tool's effect must cover the ability's.

## Expressions and templates
Expression fields (value, each, if, check, return, items, next, from, call input, ability args,
functions) hold one expression: a safe JS subset — literals, objects/arrays with spread, . ?. [],
+ - * / %, == != (strict, but null == undefined), < <= > >=, && || ?? !, a ? b : c, arrow functions as arguments.
No assignment, no new, no globals. In scope: input, constants, functions, now (ms), account ({ signedIn, username }: plugins that declare campus only), bound lets,
item/index in each. Unbound names are errors (bind optional values first).
Every other string is a template: "text \${expr}"; exactly "\${expr}" keeps the value's type.
YAML: quote an expression containing ": " or starting with { [ ' " (or use a | block).

stdlib (also as methods, x.f(...)):
lists: map filter find findIndex some every flatMap reduce(l, (acc, x) => …, init) flat slice concat includes indexOf join reverse sort sortBy(l, f, desc) groupBy unique sum count min max range(a, b) chunk zip length compactRanges
objects: keys values entries fromEntries pick omit merge
regexes are strings; start with (?i) for case-insensitive. // and /* */ comments work inside expressions.
strings: str trim squash lower upper split replace(s, re, with) replaceText match(s, re, group?) matchAll matchAt (with index) test startsWith endsWith padStart clip(s, n) fmt('{a}', obj)
numbers: num(x, fallback) int round(x, digits) fixed abs floor ceil yuan(fen)
dates (Beijing time, ms): date(text) formatDate(ms, 'YYYY-MM-DD HH:mm W') addDays addMinutes daysBetween startOfDay minutesOf('HH:mm'|ms) weekday (1=Mon)
crypto: sha256(s) (hex) randomId(n = 16) (0-9a-z, for nonces)
urls/json: url(base, path) query(url, name) encode decode base64(s) unbase64(s) (UTF-8) json(text, fallback?) (fallback instead of an error when not JSON) path(v, 'a.b[0]')
html: html(text, url?) select(node, css) first(node, css) node.text node.html node.attrs attr(node, name) data(node, name) children parent tableRows(node, {header, cells}) options(select) htmlText(s) htmlLines(node|s) without(node, css) largestText(node)

## Limits per run
400 steps, 60 requests (4 in flight), 60 s (a tool's limits: may raise requests/time; call shares the budget), 2 MB per response (request.maxSize up to 8 MB), 1 MB result, 300 000 operations.

## Widgets / screens (JSON)
{ title, description?, sizes?: [sm,md,lg], secure?: { brightness? } (screens: no screenshots; payment codes), spec: { root, elements: { id: { type, props, children?, repeat?: { statePath, key }, on? } }, state? },
  bindings: { "/path": { tool: readTool, path?, ttlMinutes? | refreshSeconds? (screens: live, memory only; /refreshIn) } } }
State also has /params, /size, /t (strings) and, for campus plugins, /account { signedIn }.
Components come from the app's UI catalog (plugins.reference doesn't list them; use ui.render's
catalog). In a repeat: { "$item": "field" }, { "$template": "\${field}" }. Actions: ask {text},
open {url}, navigate {href}, callTool {tool, input}.

## Example tool
title: 空闲教室
description: Free rooms in one teaching building.
effect: read
input:
  building: { type: string, default: 二教 }
steps:
  - let: r
    request: { url: https://portal.pku.edu.cn/publicQuery/classroomQuery/retrClassRoomFree.do, query: { buildingName: '\${input.building}', time: 今天 } }
    as: json
  - check: r.success
    error: 查询失败
return: "r.rows.filter(x => x.c5 == '').map(x => ({ room: x.room, seats: num(x.cap, 0) }))"
`;
