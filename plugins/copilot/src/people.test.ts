import { describe, expect, test } from 'bun:test';

import { forget, MAX_CONTACTS, ranked, remember, STALE_MS, view } from './people';

const DAY = 24 * 60 * 60_000;
const WX = 'com.tencent.mm';

describe('contacts', () => {
  test('counts each message and keeps the misheard names', () => {
    let items = remember([], [{ app: WX, name: '陈昱东', heard: '陈玉东' }], 0);
    items = remember(items, [{ app: WX, name: '陈昱东' }], DAY);
    items = remember(items, [{ app: WX, name: '陈昱东', heard: '陈玉东' }], 2 * DAY);
    expect(items).toEqual([{ app: WX, name: '陈昱东', count: 3, lastAt: 2 * DAY, heard: ['陈玉东'] }]);
    expect(view(items[0], 2 * DAY)).toBe('陈昱东（微信，3 次，最近今天；曾被听成 陈玉东）');
  });

  test('a heard name equal to the real one is not a correction', () => {
    expect(remember([], [{ app: WX, name: '张薇', heard: ' 张薇 ' }], 0)[0].heard).toEqual([]);
  });

  test('usual and recent first; old contacts drop out', () => {
    let items = remember([], [{ app: WX, name: '老朋友' }], 0);
    for (let i = 0; i < 5; i++) items = remember(items, [{ app: WX, name: '室友' }], i * DAY);
    items = remember(items, [{ app: WX, name: '新同学' }], 30 * DAY);
    // 室友: 5 uses a month ago still beats one use today; 老朋友 is long faded.
    expect(ranked(items, 30 * DAY).map((c) => c.name)).toEqual(['室友', '新同学', '老朋友']);
    expect(ranked(items, STALE_MS + 10 * DAY).map((c) => c.name)).toEqual(['新同学']);
    expect(ranked(items, 30 * DAY, 'com.tencent.mobileqq')).toEqual([]);
  });

  test('bounded, and forget removes one', () => {
    let items = remember([], Array.from({ length: MAX_CONTACTS + 5 }, (_, i) => ({ app: WX, name: `人${i}` })), 0);
    expect(items).toHaveLength(MAX_CONTACTS);
    items = forget(items, '人3');
    expect(items.some((c) => c.name === '人3')).toBe(false);
  });
});
