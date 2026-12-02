import { definePlugin, defineTool } from '@pku-harness/sdk';
import { z } from 'zod';

/**
 * Feedback to the maintainers: the agent writes it up from what the user said and sends it to
 * pkuharness.com. The host signs it with this install's attested device key (pku-harness
 * src/core/feedback), so only the real app can send, and the server limits how often.
 */
export const feedbackPlugin = definePlugin({
  id: 'feedback',
  name: '反馈',
  description: '把问题、建议发给 PKU harness 的开发者。',
  version: '0.1.0',
  i18n: {
    en: {
      name: 'Feedback',
      description: 'Send a problem report or a suggestion to the PKU harness developers.',
      tools: { send: { title: 'Send feedback' } },
      scopes: { 'pkuharness.com': 'pkuharness.com (the PKU harness developers)' },
    },
  },
  icon: 'chat',
  scopes: ['pkuharness.com'],
  instructions:
    '用户想给 PKU harness 的开发者反馈问题、提建议、报 bug（"反馈一下""告诉开发者""这里有个 bug"）时用 feedback__send。根据用户的话整理成一条清楚的反馈：发生了什么、在哪个页面或功能、怎么复现、期望是什么；用用户的语言，保留原意，不要编造细节。不要放进密码、验证码、学号、姓名、余额、聊天内容等个人信息，除非用户明确要求写上；用户愿意留联系方式时才填 contact。发送前把整理好的内容给用户看一眼并得到同意（用户已经确认过这段文字时直接发）。发出后一句话告诉用户已送达；失败时如实转告原因（太频繁、手机不支持、版本太旧等），不要反复重试。',
  tools: {
    send: defineTool({
      title: '发送反馈',
      description:
        'Send one feedback to the PKU harness developers (pkuharness.com). The app adds its version, the phone model and the language; nothing else about the user. Limited to a few per hour.',
      input: z.object({
        category: z.enum(['bug', 'idea', 'question', 'other']).describe('bug: something broken; idea: a suggestion; question; other'),
        message: z.string().trim().min(2).max(4000).describe('The feedback, written up from what the user said, in their language'),
        contact: z.string().trim().max(200).optional().describe('Only if the user wants a reply and gave a way to reach them'),
      }),
      effect: 'public',
      serial: true,
      execute: async (input, ctx) => {
        const feedback = ctx.services.feedback;
        if (!feedback) throw new Error('这个版本的 PKU harness 还不能发送反馈，请更新到最新版');
        const r = await feedback.send(input);
        return { sent: true, id: r.id };
      },
    }),
  },
});
