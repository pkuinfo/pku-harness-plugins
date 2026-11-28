import type { AppearanceValue } from '@pku-harness/sdk';

/**
 * Ready-made looks, each with light and dark colours and a backdrop. The host checks contrast
 * when one is applied; the app's tests (src/theme/appearance.test.ts) check every preset too.
 */
export const PRESETS: Record<string, { title: string; titleEn: string; appearance: AppearanceValue }> = {
  weiming: {
    title: '未名湖',
    titleEn: 'Weiming Lake',
    appearance: {
      name: '未名湖',
      colors: {
        dark: {
          bg: '#0F1720', surface: '#16212C', surface2: '#1C2A37', surface3: '#243443', elevated: '#1A2632',
          accent: '#5AA9E6', accentMuted: 'rgba(90, 169, 230, 0.16)', onAccent: '#08121C',
          brand: '#1F5F99', onBrand: '#FFFFFF', glow: 'rgba(90, 169, 230, 0.45)',
        },
        light: {
          bg: '#F4F8FB', surface: '#EAF1F6', surface2: '#E0EAF2', surface3: '#D3E1EC', elevated: '#FFFFFF',
          accent: '#1F5F99', accentMuted: 'rgba(31, 95, 153, 0.10)', onAccent: '#FFFFFF',
          brand: '#1F5F99', onBrand: '#FFFFFF', glow: 'rgba(31, 95, 153, 0.30)',
        },
      },
      backdrop: {
        dark: { kind: 'gradient', colors: ['#0F1720', '#13283A'] },
        light: { kind: 'gradient', colors: ['#F4F8FB', '#DCEAF5'] },
      },
    },
  },
  pine: {
    title: '燕园松',
    titleEn: 'Yanyuan Pine',
    appearance: {
      name: '燕园松',
      colors: {
        dark: {
          bg: '#111611', surface: '#182019', surface2: '#1F2A20', surface3: '#283628', elevated: '#1C251D',
          accent: '#7CC08A', accentMuted: 'rgba(124, 192, 138, 0.16)', onAccent: '#0B160D',
          brand: '#2F6B3C', onBrand: '#FFFFFF', glow: 'rgba(124, 192, 138, 0.40)',
        },
        light: {
          bg: '#F5F7F2', surface: '#ECF0E8', surface2: '#E2E8DC', surface3: '#D5DDCD', elevated: '#FFFFFF',
          accent: '#2F6B3C', accentMuted: 'rgba(47, 107, 60, 0.10)', onAccent: '#FFFFFF',
          brand: '#2F6B3C', onBrand: '#FFFFFF', glow: 'rgba(47, 107, 60, 0.28)',
        },
      },
      backdrop: {
        dark: { kind: 'gradient', colors: ['#111611', '#1A2A1C'] },
        light: { kind: 'gradient', colors: ['#F5F7F2', '#E1EBDA'] },
      },
    },
  },
  boya: {
    title: '博雅金',
    titleEn: 'Boya Gold',
    appearance: {
      name: '博雅金',
      colors: {
        dark: {
          bg: '#16130F', surface: '#1F1A14', surface2: '#28211A', surface3: '#332A21', elevated: '#231D16',
          accent: '#E0B36A', accentMuted: 'rgba(224, 179, 106, 0.16)', onAccent: '#1A1206',
          brand: '#8A5A2B', onBrand: '#FFFFFF', glow: 'rgba(224, 179, 106, 0.40)',
        },
        light: {
          bg: '#FAF7F2', surface: '#F3EEE6', surface2: '#EBE4D8', surface3: '#E0D6C6', elevated: '#FFFFFF',
          accent: '#895E43', accentMuted: 'rgba(137, 94, 67, 0.10)', onAccent: '#FFFFFF',
          brand: '#895E43', onBrand: '#FFFFFF', glow: 'rgba(137, 94, 67, 0.28)',
        },
      },
      backdrop: {
        dark: { kind: 'gradient', colors: ['#16130F', '#2A2014'] },
        light: { kind: 'gradient', colors: ['#FAF7F2', '#EFE3CF'] },
      },
    },
  },
  sakura: {
    title: '樱花',
    titleEn: 'Sakura',
    appearance: {
      name: '樱花',
      colors: {
        dark: {
          bg: '#181215', surface: '#21181C', surface2: '#2A1F24', surface3: '#35272D', elevated: '#251B20',
          accent: '#F29CB7', accentMuted: 'rgba(242, 156, 183, 0.16)', onAccent: '#2A0A14',
          brand: '#B83A64', onBrand: '#FFFFFF', glow: 'rgba(242, 156, 183, 0.40)',
        },
        light: {
          bg: '#FCF6F8', surface: '#F6ECF0', surface2: '#F0E1E7', surface3: '#E7D2DB', elevated: '#FFFFFF',
          accent: '#B83A64', accentMuted: 'rgba(184, 58, 100, 0.10)', onAccent: '#FFFFFF',
          brand: '#B83A64', onBrand: '#FFFFFF', glow: 'rgba(184, 58, 100, 0.28)',
        },
      },
      backdrop: {
        dark: { kind: 'gradient', colors: ['#181215', '#2B1820'] },
        light: { kind: 'gradient', colors: ['#FCF6F8', '#F6DDE6'] },
      },
    },
  },
  midnight: {
    title: '午夜',
    titleEn: 'Midnight',
    appearance: {
      name: '午夜',
      colors: {
        dark: { bg: '#000000', surface: '#0D0D0D', surface2: '#161616', surface3: '#202020', elevated: '#121212' },
      },
      backdrop: { dark: { kind: 'color', color: '#000000' } },
    },
  },
};
