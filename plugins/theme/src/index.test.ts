import { describe, expect, test } from 'bun:test';

import { merged } from './index';

describe('merged', () => {
  const base = { name: 'Old', colors: { dark: { accent: '#111111', bg: '#000000' } }, backdrop: { dark: { kind: 'color' as const, color: '#000000' } } };

  test('changes colours per token and keeps the rest', () => {
    const next = merged(base, { colors: { dark: { accent: '#5AA9E6' }, light: { accent: '#1F5F99' } } });
    expect(next.colors).toEqual({ dark: { accent: '#5AA9E6', bg: '#000000' }, light: { accent: '#1F5F99' } });
    expect(next.backdrop).toEqual(base.backdrop);
    expect(base.colors.dark.accent).toBe('#111111');
  });

  test('null removes a backdrop, replace starts from the built-in look', () => {
    expect(merged(base, { backdrop: { dark: null } }).backdrop).toEqual({});
    expect(merged(base, { replace: true, colors: { light: { accent: '#1F5F99' } } })).toEqual({ colors: { light: { accent: '#1F5F99' } } });
  });
});
