import { definePlugin, defineTool } from '@pku-harness/sdk';
import { z } from 'zod';

/**
 * One tool: a screenshot of what the user sees now, taken with the system screenshot API (through
 * Copilot's accessibility service, no Copilot task needed) and saved to the gallery
 * (Pictures/Screenshots). The image is not shown to the model.
 */
export const screenshotPlugin = definePlugin({
  id: 'screenshot',
  name: '截屏',
  description: '截下当前屏幕，保存到相册。',
  version: '0.1.0',
  i18n: {
    en: {
      name: 'Screenshot',
      description: 'Take a screenshot of the current screen and save it to the gallery.',
      tools: { take: { title: 'Take a screenshot' } },
      scopes: { 相册: 'Your gallery' },
    },
  },
  icon: 'image',
  requires: ['phone-control'],
  scopes: ['相册'],
  instructions:
    '用户要截屏、截图、保存当前屏幕时用 screenshot__take。截下的是用户此刻看到的屏幕（PKU harness 自己在前台时就是这个应用），存进相册的 Pictures/Screenshots，你看不到图片内容。用户想截别的应用时，给 delaySeconds（例如 5）留出切换的时间。完成后一句话告诉用户已存到相册；失败时如实转告原因。',
  tools: {
    take: defineTool({
      title: '截屏',
      description:
        "Take a screenshot of the user's screen now (or after delaySeconds, so they can switch apps) with the system screenshot API and save it to the gallery (Pictures/Screenshots). Returns the file name, album and size; you don't see the image. Fails on screens that block screenshots.",
      input: z.object({ delaySeconds: z.number().int().min(0).max(10).optional() }),
      effect: 'write',
      serial: true,
      execute: async ({ delaySeconds }, ctx) => {
        const phone = ctx.services.phone;
        if (typeof phone.saveScreenshot !== 'function') throw new Error('这个版本的 PKU harness 不能截屏，请更新应用');
        if (delaySeconds) await new Promise((r) => setTimeout(r, delaySeconds * 1000));
        ctx.signal?.throwIfAborted();
        const shot = await phone.saveScreenshot();
        return { saved: true, name: shot.name, album: shot.album, width: shot.width, height: shot.height };
      },
    }),
  },
});
