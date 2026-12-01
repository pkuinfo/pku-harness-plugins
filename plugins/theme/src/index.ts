import { definePlugin, defineTool, type AppearanceService, type AppearanceValue, type ToolContext } from '@pku-harness/sdk';
import { z } from 'zod';

import { PRESETS } from './presets';

/**
 * 主题乐园 · Theme park: the user restyles the app by asking, as in DeepSeek Harness's creator
 * mode. The agent reads the colour tokens, writes light and dark values, picks a backdrop (a
 * colour, a gradient or the user's own photo), applies a ready-made preset, or resets. The host
 * (sdk appearance.ts) checks contrast and refuses an unreadable theme, saying why.
 */

const color = z.string().trim().min(4).max(40).describe('#rrggbb, #rgb, #rrggbbaa or rgba(r, g, b, a)');
const tokens = z.record(z.string(), color).describe('token → colour (tokens from theme__look)');
const backdrop = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('color'), color }),
  z.object({ kind: z.literal('gradient'), colors: z.array(color).min(2).max(4), angle: z.number().min(0).max(360).optional().describe('degrees, 180 = top to bottom') }),
]);

export const inputs = {
  look: z.object({}),
  apply: z.object({
    name: z.string().trim().max(30).optional().describe('a short name for this look'),
    colors: z.object({ light: tokens.optional(), dark: tokens.optional() }).optional(),
    backdrop: z
      .object({ light: backdrop.nullable().optional(), dark: backdrop.nullable().optional() })
      .optional()
      .describe('null removes that theme’s backdrop (back to the plain background); a photo is set with theme__photo'),
    replace: z.boolean().optional().describe('true: start from the built-in look instead of changing the current one'),
  }),
  preset: z.object({ id: z.enum(Object.keys(PRESETS) as [string, ...string[]]) }),
  photo: z.object({
    themes: z.array(z.enum(['light', 'dark'])).min(1).optional().describe('which themes show it (default both)'),
    dim: z.number().min(0).max(0.8).optional().describe('how much of the theme background lies over the photo, 0–0.8 (default 0.35), for readable text'),
  }),
  reset: z.object({}),
};

function service(ctx: ToolContext): AppearanceService {
  const s = ctx.services.appearance;
  if (!s) throw new Error('This app version can’t change its look; update PKU harness.');
  return s;
}

/** [base] with [change] on top: colours merge per token, a backdrop entry replaces (null removes). */
export function merged(base: AppearanceValue, change: z.infer<typeof inputs.apply>): AppearanceValue {
  const next: AppearanceValue = change.replace ? {} : structuredClone(base);
  if (change.name !== undefined) next.name = change.name;
  for (const theme of ['light', 'dark'] as const) {
    const c = change.colors?.[theme];
    if (c) next.colors = { ...next.colors, [theme]: { ...next.colors?.[theme], ...c } };
    const b = change.backdrop?.[theme];
    if (b === null) {
      if (next.backdrop) delete next.backdrop[theme];
    } else if (b) next.backdrop = { ...next.backdrop, [theme]: b };
  }
  return next;
}

export const themePlugin = definePlugin({
  id: 'theme',
  name: '主题乐园',
  description: '用一句话改 App 的样子：颜色、主题色、背景（纯色、渐变或你的照片），也有现成的主题，随时一键恢复。',
  version: '0.1.0',
  i18n: {
    en: {
      name: 'Theme park',
      description: 'Restyle the app by asking: colours, the accent, the backdrop (a colour, a gradient or your photo), ready-made looks, and a one-tap reset.',
      tools: {
        look: { title: 'Current look' },
        apply: { title: 'Change the look' },
        preset: { title: 'Use a ready-made look' },
        photo: { title: 'Photo backdrop' },
        reset: { title: 'Back to the original look' },
      },
    },
  },
  icon: 'palette',
  // Always on: its reset is how a user gets out of a broken or ugly look with one sentence.
  core: true,
  scopes: [],
  instructions: `用户想改 App 的外观（颜色、主题色、背景、「换个风格」「做个樱花主题」「用我的照片当背景」）时用这个插件。
- 先 theme__look：当前外观、正在显示亮色还是暗色、每个颜色令牌管什么、内置默认值、现成主题。
- theme__apply 改颜色和背景：colors 按 light/dark 分别给令牌的颜色，两套都要给（用户在系统里切换亮暗色时都好看）；默认在当前外观上改，replace: true 从原始外观开始。背景 backdrop 可以是纯色或 2–4 色渐变；null 去掉背景。
- 文字必须看得清：App 会检查对比度，不够时拒绝并说明哪一对颜色不行，按提示调深或调浅再试。深色主题里 bg/surface 用深色、text 用浅色；浅色主题反过来。brand 是主按钮的底色，onBrand 是上面的字。
- theme__preset 套用现成主题（未名湖、燕园松、博雅金、樱花、午夜），之后还能用 theme__apply 微调。
- 用户自己的照片当背景用 theme__photo：会打开系统相册让用户自己选；dim 让文字更清楚（默认 0.35）。
- 改完用一句话说明改了什么。
- 用户说恢复默认外观、改回原样、样子坏了、看不清、太丑了时，直接调用 theme__reset，不用先确认也不用先 theme__look：颜色、背景和深浅色都回到默认。之后一句话告诉用户已恢复，以后也可以发 /恢复外观 自己恢复（不经过 AI）。
- 现在还不能换桌面图标和字体，用户问到时如实说明。
Use this plugin when the user wants to change how the app looks. Read theme__look first; set colours for both light and dark with theme__apply (the app refuses unreadable contrast and says which pair failed: adjust and retry); ready-made looks via theme__preset; the user's own photo as the backdrop via theme__photo (they pick it); when the user asks for the default look back (or says it looks broken, unreadable or ugly), call theme__reset right away without asking or reading first: colours, backdrop and light/dark all return to default; /reset-look does the same without the AI. The launcher icon and fonts can't be changed yet.`,
  tools: {
    look: defineTool({
      title: '查看当前外观',
      description:
        'The current look: { appearance: { name?, colors?: { light?, dark? }, backdrop? }, showing: "light"|"dark", tokens: { token: what it colours }, defaults: { light, dark } (built-in colour of every token), presets: [{ id, title }] }.',
      input: inputs.look,
      effect: 'read',
      execute: async (_input, ctx) => ({
        ...(await service(ctx).get()),
        presets: Object.entries(PRESETS).map(([id, p]) => ({ id, title: p.title, titleEn: p.titleEn })),
      }),
    }),
    apply: defineTool({
      title: '修改外观',
      description:
        'Change colours (per theme, token → colour) and/or the backdrop. Merges into the current look unless replace is true. Refused with the reason when text would be hard to read (contrast) or a value isn’t a colour; nothing changes then.',
      input: inputs.apply,
      effect: 'write',
      execute: async (input, ctx) => {
        const s = service(ctx);
        const next = merged((await s.get()).appearance, input);
        await s.set(next);
        return { applied: next };
      },
    }),
    preset: defineTool({
      title: '使用现成主题',
      description: `Apply a ready-made look (light and dark colours and a backdrop): ${Object.entries(PRESETS).map(([id, p]) => `${id} (${p.title} / ${p.titleEn})`).join(', ')}. Replaces the current look.`,
      input: inputs.preset,
      effect: 'write',
      execute: async ({ id }, ctx) => {
        await service(ctx).set(PRESETS[id].appearance);
        return { applied: id, name: PRESETS[id].title };
      },
    }),
    photo: defineTool({
      title: '照片背景',
      description:
        'Let the user pick one of their photos as the backdrop behind every tab (opens the system photo picker; only the user chooses). Returns { applied: false } when they cancel.',
      input: inputs.photo,
      effect: 'write',
      execute: async ({ themes, dim }, ctx) => {
        const s = service(ctx);
        const picked = await s.pickBackdropImage();
        if (!picked) return { applied: false, reason: 'The user didn’t pick a photo.' };
        const current = (await s.get()).appearance;
        const image = { kind: 'image' as const, uri: picked.uri, dim: dim ?? 0.35 };
        const backdrop = { ...current.backdrop };
        for (const t of themes ?? ['light', 'dark']) backdrop[t as 'light' | 'dark'] = image;
        await s.set({ ...current, backdrop });
        return { applied: true, themes: themes ?? ['light', 'dark'], dim: image.dim };
      },
    }),
    reset: defineTool({
      title: '恢复原始外观',
      description: 'Back to the default look whatever was changed: built-in colours, no backdrop, light/dark following the system. Call it right away when the user asks for the default look back or says the app looks broken, unreadable or ugly.',
      input: inputs.reset,
      effect: 'write',
      execute: async (_input, ctx) => service(ctx).reset(),
    }),
  },
});

export { PRESETS };
