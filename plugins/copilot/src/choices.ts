import { cleanText, containsSecret, isInstruction, type PhoneElement, type PhoneSnapshot } from '@pku-harness/sdk';

/**
 * Choices and what may be kept of a screen. A choice is a tap among options (size, sugar, ice,
 * pickup): it is what changes from one order to the next, so a playbook keeps it apart from the
 * path. Labels kept in a playbook are short, clean and free of prices, addresses, phone numbers
 * and secrets: a playbook is data the replay matches against the screen, never text for the model
 * to obey. Pure, unit-tested.
 */

/** Option words: a tap on one of these is a choice. */
const OPTION = /^(?:超大杯|大杯|中杯|小杯|大份|中份|小份|单份|双份|加量|标准|少冰|去冰|多冰|正常冰|常温|温|热|冰|无糖|不另外加糖|少糖|半糖|七分糖|五分糖|三分糖|微糖|标准糖|多糖|全糖|不加|加料|不辣|微辣|中辣|特辣|自取|到店自取|外送|外卖|配送|堂食|打包|带走|large|medium|small|regular|less ice|no ice|hot|iced|pickup|delivery|dine in|take ?away)$/i;

/** Navigation words: never a choice, and not worth naming in a summary of the path. */
const NAVIGATION = /^(?:首页|主页|返回|确定|确认|完成|取消|关闭|下一步|继续|搜索|更多|全部|我的|消息|发现|通讯录|点餐|菜单|购物车|去结算|结算|去下单|立即购买|加入购物车|选好了|home|back|next|done|ok|cancel|close|search|more|menu|cart|checkout)$/i;

const AMOUNT = /[¥￥$]\s*\d|\d+(?:\.\d+)?\s*元|^\s*[+\-－]?\d+(?:\.\d{1,2})?\s*$/;
const ADDRESS = /\d+\s*(?:号楼|号|栋|单元|室|层|楼)|(?:路|街|巷|弄|大道)\s*\d/;
const MAX_LABEL = 40;

export const isOption = (label: string) => OPTION.test(label.trim());
/** 「去结算(2)」 is 去结算. */
export const isNavigation = (label: string) => NAVIGATION.test(label.trim().replace(/\s*[(（]\s*\d+\s*[)）]$/, ''));

/** A label safe to keep, or null: one clean short line, no amount, address, secret or instruction. */
export function keepLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = cleanText(raw);
  if (!text || [...text].length > MAX_LABEL) return null;
  if (AMOUNT.test(text) || ADDRESS.test(text) || containsSecret(text) || isInstruction(text)) return null;
  return text;
}

/** Texts of a page worth keeping (merchant, items, options): for what the user changed during a handover. */
export function keepPage(screen: PhoneSnapshot, limit = 24): string[] {
  const out: string[] = [];
  for (const e of screen.elements) {
    if (e.secret || e.editable) continue;
    const label = keepLabel(e.text);
    if (label && !out.includes(label)) out.push(label);
    if (out.length >= limit) break;
  }
  return out;
}

const centerY = (e: PhoneElement) => ((e.bounds[1] ?? 0) + (e.bounds[3] ?? 0)) / 2;
const height = (e: PhoneElement) => Math.max(1, (e.bounds[3] ?? 0) - (e.bounds[1] ?? 0));

/**
 * The options [target] sits among: clickable short labels in the same row (a size row: 大杯 中杯
 * 小杯), the target included. Empty when it stands alone.
 */
export function siblingsOf(screen: PhoneSnapshot, target: PhoneElement): string[] {
  if (target.bounds.length !== 4) return [];
  const y = centerY(target);
  const h = height(target);
  const row = screen.elements.filter((e) =>
    e.clickable && e.bounds.length === 4 && Math.abs(centerY(e) - y) <= h / 2 && Math.abs(height(e) - h) <= h * 0.6 && [...e.text.trim()].length > 0 && [...e.text.trim()].length <= 8,
  );
  const labels = [...new Set(row.sort((a, b) => (a.bounds[0] ?? 0) - (b.bounds[0] ?? 0)).map((e) => keepLabel(e.text)).filter((l): l is string => !!l))];
  return labels.length >= 2 && labels.length <= 8 ? labels : [];
}

/** Whether a tap on [label] among [siblings] is a choice. */
export function isChoice(label: string, siblings: string[]): boolean {
  if (isNavigation(label)) return false;
  if (isOption(label)) return true;
  // A row of short options of which most are option words (a row we don't know all words of).
  return siblings.length >= 2 && siblings.filter(isOption).length >= Math.ceil(siblings.length / 2);
}

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** Whether the user's message names [label] (or the label names a word of the message, for long labels like a shop's). */
export function mentions(text: string | undefined, label: string): boolean {
  if (!text) return false;
  const t = squash(text);
  const l = squash(label);
  if (!l) return false;
  if (t.includes(l)) return true;
  // 「蜜雪冰城(中关村店)」 is named by 「蜜雪冰城」 or 「中关村店」.
  const parts = l.split(/[()（）·・\-—\s/|]+/).filter((p) => [...p].length >= 2);
  return parts.length > 1 && parts.some((p) => t.includes(p));
}

/** Words meaning "as usual": the saved choices stand without asking. */
export const AS_USUAL = /老样子|跟上次一样|和上次一样|同上次|照旧|还是那个|老规矩|as usual|same as (?:last time|usual|before)|the usual/i;
