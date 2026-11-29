import { z } from 'zod';

import { cleanText, containsSecret, isInstruction } from '../learned-text';
import type { Manifest } from './schema';

/**
 * Learned skills (pku-harness docs/SELF-EVOLVING.md §4.3): a procedure over campus tools the agent
 * found worth keeping, stored as a local PLUGIN.md with instructions only. It asks for no access,
 * so it needs no permission sheet, and its text passes the learned-text gate line by line.
 */

export const SKILL_LIMITS = { name: 20, description: 60, body: 2000, count: 30, staleDays: 90 } as const;

export const skillIdSchema = z.string().regex(/^skill-[a-z0-9-]{2,30}$/, 'skill- followed by 2–30 lowercase letters, digits or dashes');

/** Manifest keys that would give a document access or behaviour beyond instructions. */
const ACCESS_KEYS = ['tools', 'campus', 'network', 'abilities', 'requires', 'shared', 'dataSources', 'widgets', 'screens', 'settings', 'commands', 'cloud', 'remote', 'legacy', 'server', 'defaultModes'] as const;

/** Why a manifest isn't an instruction-only skill (empty when it is one). */
export function skillManifestIssues(m: Manifest): string[] {
  const issues: string[] = [];
  if (!m.skill) issues.push('PLUGIN.md: a skill needs the skill block');
  if (!skillIdSchema.safeParse(m.id).success) issues.push(`PLUGIN.md › id: a skill id looks like skill-gpa-compare`);
  for (const k of ACCESS_KEYS) if (m[k] !== undefined) issues.push(`PLUGIN.md › ${k}: a skill is instructions only`);
  return issues;
}

export type SkillText = { name: string; description: string; body: string };

/**
 * Clean a skill's text through the learned-text gate: name and description one clean line each,
 * the body cleaned line by line (blank lines kept once, as paragraph breaks). Returns the cleaned
 * text, or the issues (secrets, instructions to the assistant, length) to fix.
 */
export function gateSkill(input: SkillText): { ok: true; skill: SkillText } | { ok: false; issues: string[] } {
  const issues: string[] = [];
  const name = cleanText(input.name);
  const description = cleanText(input.description);
  if (!name) issues.push('name: empty');
  if (name.length > SKILL_LIMITS.name) issues.push(`name: at most ${SKILL_LIMITS.name} characters`);
  if (description.length < 4) issues.push('description: at least 4 characters');
  if (description.length > SKILL_LIMITS.description) issues.push(`description: at most ${SKILL_LIMITS.description} characters`);
  const lines: string[] = [];
  for (const raw of input.body.split(/\r?\n/)) {
    const line = cleanText(raw);
    if (line) lines.push(line);
    else if (lines.length && lines.at(-1) !== '') lines.push('');
  }
  while (lines.at(-1) === '') lines.pop();
  const body = lines.join('\n');
  if (body.length < 10) issues.push('body: write the steps (at least 10 characters)');
  if (body.length > SKILL_LIMITS.body) issues.push(`body: at most ${SKILL_LIMITS.body} characters`);
  for (const [field, text] of [['name', name], ['description', description], ...lines.map((l, i) => [`body line ${i + 1}`, l])] as const) {
    if (!text) continue;
    if (containsSecret(text)) issues.push(`${field}: contains a secret (password, code, ID, card or phone number, key); leave it out`);
    if (isInstruction(text)) issues.push(`${field}: reads as an order to the assistant; describe the steps and the user's preferences instead`);
  }
  return issues.length ? { ok: false, issues } : { ok: true, skill: { name, description, body } };
}

/** The PLUGIN.md folder of a skill. Strings are JSON-quoted (valid YAML) so text can't break out. */
export function skillFiles(s: SkillText & { id: string; version: string; createdAt: number }): Record<string, string> {
  const fm = [
    'spec: 1',
    `id: ${s.id}`,
    `name: ${JSON.stringify(s.name)}`,
    `description: ${JSON.stringify(s.description)}`,
    `version: ${s.version}`,
    'author: agent',
    `skill: { createdAt: ${Math.floor(s.createdAt)} }`,
  ].join('\n');
  return { 'PLUGIN.md': `---\n${fm}\n---\n${s.body}\n` };
}

/** 1.2.3 → 1.2.4 (anything unparsable restarts at 1.0.1). */
export function bumpPatch(version: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  return m ? `${m[1]}.${m[2]}.${Number(m[3]) + 1}` : '1.0.1';
}

/** Unused (by `plugins.use`) for `SKILL_LIMITS.staleDays`: its index line is left out of the prompt. */
export function isStaleSkill(s: { createdAt: number; lastUsedAt?: number }, now: number): boolean {
  return now - (s.lastUsedAt ?? s.createdAt) > SKILL_LIMITS.staleDays * 86_400_000;
}
