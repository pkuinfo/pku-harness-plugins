import { bumpPatch, cleanText, containsSecret, gateSkill, isInstruction, SKILL_LIMITS, skillFiles, type HostServices, type ToolContext } from '@pku-harness/sdk';

/**
 * Learned skills (pku-harness docs/SELF-EVOLVING.md §4.3): the rules behind plugins.learnSkill /
 * refineSkill. Text passes the learned-text gate; a write after the agent read third-party content
 * waits for the user unless the user's own message asked for it; a change needs the skill's current
 * text read in the same turn.
 */

/** The user's message asks to keep the way it was done ("记住这个做法", "下次也这样"). */
const ASKS_TO_KEEP = /记住这个(做法|流程|步骤|方法)|下次(也|还|就)(这样|这么|照这个)|以后(也|都|就)(这样|这么|照这个)|照这个(来|做)|存成技能|\bsave (this|it) as a skill\b|\b(do it|the same) (this way|like this) next time\b|\bnext time,? (do it|the same)\b/i;

export function asksToKeep(userText: string | undefined): boolean {
  return !!userText && ASKS_TO_KEEP.test(userText);
}

/** active: the user's own tap or request, or an untainted turn; otherwise pending until approved. */
export function skillStatus(ctx: Pick<ToolContext, 'actor' | 'turn'>): 'active' | 'pending' {
  if (ctx.actor === 'user') return 'active';
  const t = ctx.turn;
  if (!t) return 'pending';
  return !t.tainted || t.userAsked || asksToKeep(t.userText) ? 'active' : 'pending';
}

type Call = { tool: string; input: unknown };

/**
 * Read before write: in this turn the agent loaded the skill's current text (`plugins.use` with its
 * id, or `plugins.source`) after its last change to it. A change needs a fresh read.
 */
export function readThisTurn(calls: readonly Call[] | undefined, id: string): boolean {
  let read = false;
  for (const c of calls ?? []) {
    const input = (c.input ?? {}) as { id?: unknown; ids?: unknown };
    if (c.tool === 'plugins.source' && input.id === id) read = true;
    else if (c.tool === 'plugins.use' && Array.isArray(input.ids) && input.ids.includes(id)) read = true;
    else if (c.tool === 'plugins.refineSkill' && input.id === id) read = false;
  }
  return read;
}

export function skillsService(services: HostServices): NonNullable<HostServices['skills']> {
  if (!services.skills) throw new Error('这个 App 版本还不能保存技能');
  return services.skills;
}

const fail = (issues: string[]) => new Error(`Not saved: ${issues.join('; ')}`);

const PENDING_NOTE = 'Waits for the user to approve it in 设置 → AI 记忆 (Settings → AI memory) before it takes effect; tell them so.';

export async function learnSkill(input: { id: string; name: string; description: string; body: string }, ctx: Pick<ToolContext, 'actor' | 'turn' | 'services'>) {
  const skills = skillsService(ctx.services);
  const all = skills.list();
  if (all.some((s) => s.id === input.id)) throw new Error(`${input.id} already exists: read it with plugins__use { ids: ["${input.id}"] }, then plugins__refineSkill.`);
  if (ctx.services.registry.describe(input.id)) throw new Error(`${input.id} is taken by an installed plugin; pick another id.`);
  if (all.length >= SKILL_LIMITS.count) throw new Error(`At most ${SKILL_LIMITS.count} skills: forget one that is no longer used first (plugins__skills, plugins__forgetSkill).`);
  const gated = gateSkill(input);
  if (!gated.ok) throw fail(gated.issues);
  const status = skillStatus(ctx);
  const files = skillFiles({ ...gated.skill, id: input.id, version: '1.0.0', createdAt: Date.now() });
  const saved = await skills.save({ id: input.id, files, status });
  return saved.status === 'pending' ? { status: 'pending', id: saved.id, note: PENDING_NOTE } : { status: 'saved', id: saved.id, version: saved.version };
}

export async function refineSkill(input: { id: string; body: string; note?: string }, ctx: Pick<ToolContext, 'actor' | 'turn' | 'services'>) {
  const skills = skillsService(ctx.services);
  const cur = skills.list().find((s) => s.id === input.id);
  if (!cur) throw new Error(`No skill ${input.id}; plugins__skills lists them.`);
  if (ctx.actor !== 'user' && !readThisTurn(ctx.turn?.calls, input.id))
    throw new Error(`Read the skill's current text in this turn first: plugins__use { ids: ["${input.id}"] } (or plugins__source { id: "${input.id}" }), then refine it.`);
  const gated = gateSkill({ name: cur.name, description: cur.description, body: input.body });
  if (!gated.ok) throw fail(gated.issues);
  const note = input.note ? cleanText(input.note).slice(0, 80) : undefined;
  if (note && (containsSecret(note) || isInstruction(note))) throw fail(['note: one plain line about what changed']);
  const status = skillStatus(ctx);
  const files = skillFiles({ ...gated.skill, id: cur.id, version: bumpPatch(cur.version), createdAt: cur.createdAt });
  const saved = await skills.save({ id: cur.id, files, status, note });
  return status === 'pending' ? { status: 'pending', id: saved.id, note: PENDING_NOTE } : { status: 'saved', id: saved.id, version: saved.version };
}
