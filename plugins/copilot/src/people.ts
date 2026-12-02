import type { KV } from '@pku-harness/sdk';
import { z } from 'zod';

/**
 * Contacts Copilot has messaged or called for the user, per app: how often, how recently, and the
 * names voice input got wrong for them (陈玉东 → 陈昱东). The next request picks the person the user
 * usually means before searching, and a misheard name already corrected once resolves at once
 * (docs/SELF-EVOLVING.md). Stored on this phone only, under the "Remember routes and choices"
 * switch. Pure except load/save.
 */

export const contact = z.object({
  app: z.string(),
  name: z.string().min(1).max(40),
  count: z.number().int().min(1),
  lastAt: z.number(),
  /** Names the user said (as transcribed) that meant this contact. */
  heard: z.array(z.string().max(40)).max(8).default([]),
});
export type Contact = z.infer<typeof contact>;

export const MAX_CONTACTS = 80;
const KEY = 'copilot.contacts';
/** Older than this without a message, a contact goes. */
export const STALE_MS = 180 * 24 * 60 * 60_000;
const DAY = 24 * 60 * 60_000;

export async function loadContacts(kv: KV): Promise<Contact[]> {
  const raw = await kv.get(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p) => { const r = contact.safeParse(p); return r.success ? [r.data] : []; });
}
export const saveContacts = (kv: KV, items: Contact[]) => kv.set(KEY, items);

/** Frequent and recent first: each use counts, halving every two weeks without one. */
export const score = (c: Contact, now: number) => c.count * 0.5 ** ((now - c.lastAt) / (14 * DAY));

export function ranked(items: Contact[], now: number, app?: string): Contact[] {
  return items.filter((c) => (!app || c.app === app) && now - c.lastAt < STALE_MS).sort((a, b) => score(b, now) - score(a, now));
}

/** Record the people one finished task reached; `heard` is what the user said when it differed. */
export function remember(items: Contact[], people: { app: string; name: string; heard?: string }[], now: number): Contact[] {
  let next = [...items];
  for (const p of people) {
    const app = p.app;
    const name = p.name.trim();
    if (!name) continue;
    const heard = p.heard?.trim();
    const i = next.findIndex((c) => c.app === app && c.name === name);
    const prev = i >= 0 ? next[i] : { app, name, count: 0, lastAt: now, heard: [] };
    const updated: Contact = {
      ...prev,
      count: prev.count + 1,
      lastAt: now,
      heard: heard && heard !== name && !prev.heard.includes(heard) ? [heard, ...prev.heard].slice(0, 8) : prev.heard,
    };
    next = [updated, ...next.filter((_, j) => j !== i)];
  }
  return ranked(next, now).slice(0, MAX_CONTACTS);
}

export function forget(items: Contact[], name: string, app?: string): Contact[] {
  return items.filter((c) => !(c.name === name.trim() && (!app || c.app === app)));
}

const ago = (ms: number) => (ms < DAY ? '今天' : `${Math.round(ms / DAY)} 天前`);

/** One line per contact for status and the chat agent's context. */
export function view(c: Contact, now: number) {
  return `${c.name}（${c.app === 'com.tencent.mm' ? '微信' : c.app}，${c.count} 次，最近${ago(now - c.lastAt)}${c.heard.length ? `；曾被听成 ${c.heard.join('、')}` : ''}）`;
}
