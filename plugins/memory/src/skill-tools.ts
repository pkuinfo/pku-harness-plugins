import { defineTool, SKILL_LIMITS, skillIdSchema } from '@pku-harness/sdk';
import { z } from 'zod';

import { learnSkill, refineSkill, skillsService } from './skills';

/**
 * Learned skills (docs/SELF-EVOLVING.md §4.3): ways of doing a task the agent keeps as
 * instruction-only plugin documents. With memory, so they save as quietly as memories do (the
 * gate in skills.ts makes them pending after third-party content) and the user finds both in AI 记忆.
 */
export const skillTools = {
  learnSkill: defineTool({
    title: '保存技能',
    description: `Keep a way of doing a task as a skill: an instruction-only plugin document listed in <可加载插件> and loaded with plugins__use. For a multi-tool campus task the user will want again, or one the user corrected. Body (≤${SKILL_LIMITS.body} chars): lessons, not a log: which tools in which order, the inputs that worked, the user's preferences for the result; never campus content, prices, ids or secrets. Returns status saved | pending (waits for the user's approval).`,
    input: z.object({
      id: skillIdSchema.describe('skill-<short-english-words>, e.g. skill-gpa-compare'),
      name: z.string().min(1).max(SKILL_LIMITS.name).describe('a short name, e.g. 成绩对比'),
      description: z.string().min(4).max(SKILL_LIMITS.description).describe('one line: when to use it'),
      body: z.string().min(10).max(SKILL_LIMITS.body).describe('the steps, Markdown'),
    }),
    effect: 'write',
    execute: (input, ctx) => learnSkill(input, ctx),
  }),
  refineSkill: defineTool({
    title: '改进技能',
    description: 'Replace a skill’s steps after they proved wrong or the user corrected them. First read its current text in this turn (plugins__use with its id, or plugins__source). The previous version is kept for the user to restore.',
    input: z.object({
      id: skillIdSchema,
      body: z.string().min(10).max(SKILL_LIMITS.body).describe('the whole new body'),
      note: z.string().max(80).optional().describe('what changed, one line'),
    }),
    effect: 'write',
    execute: (input, ctx) => refineSkill(input, ctx),
  }),
  forgetSkill: defineTool({
    title: '删除技能',
    description: 'Delete a learned skill (when the user asks, or it no longer applies).',
    input: z.object({ id: skillIdSchema }),
    effect: 'write',
    execute: async ({ id }, ctx) => {
      const skills = skillsService(ctx.services);
      if (!skills.list().some((s) => s.id === id)) throw new Error(`No skill ${id}`);
      await skills.remove(id);
      return { forgotten: id };
    },
  }),
  skills: defineTool({
    title: '查看技能',
    description: 'The learned skills: id, name, description, status (active | pending: waits for the user | stale: unused for 90 days, not in the index), uses, last use.',
    input: z.object({}),
    effect: 'read',
    execute: async (_input, ctx) =>
      skillsService(ctx.services)
        .list()
        .map((s) => (ctx.actor === 'user' ? s : { id: s.id, name: s.name, description: s.description, status: s.status, uses: s.uses, lastUsedAt: s.lastUsedAt, version: s.version })),
  }),
  reviewSkill: defineTool({
    title: '确认技能',
    description: 'Approve or reject what is pending for a skill: a new skill, or a change to one (the user only).',
    input: z.object({ id: skillIdSchema, approve: z.boolean() }),
    effect: 'write',
    userOnly: true,
    execute: async ({ id, approve }, ctx) => ({ skill: await skillsService(ctx.services).review(id, approve) }),
  }),
  rollbackSkill: defineTool({
    title: '恢复技能',
    description: 'Swap a skill back to its previous version (the user only).',
    input: z.object({ id: skillIdSchema }),
    effect: 'write',
    userOnly: true,
    execute: async ({ id }, ctx) => ({ skill: await skillsService(ctx.services).rollback(id) }),
  }),
};
