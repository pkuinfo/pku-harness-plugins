---
spec: 1
id: campus-access
name: 校园出入
description: 预约访客入校、查看出入校通行状态和申请记录、畅行清华授权状态；访客预约在对话里完成，出入校申请表（需上传材料）打开网页。
version: 0.1.0
author: pkuinfo
icon: shield
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/campus-access
requires: [campus-session]
# 学生信息服务 simso.pku.edu.cn (访客预约, 学生出入校) and 畅行清华 wyqqh.pku.edu.cn; protocol in pkucli
# docs/portal-services-api.md §2 and docs/portal-apps-api.md §4. The harness adapters `simso` and
# `wyqqh` hold the portal sign-in, session ids and cookies. Visitor submit needs a second factor:
# 手机令牌 comes from the `otp` ability when the authenticator is bound (submitVisitor), otherwise
# the user types the code (SMS or WeChat) and the tool is called again with it.
campus: [simso, wyqqh]
abilities: [otp, campusPage]
shared: shared.yaml
tools:
  visitors: tools/visitors.yaml
  visitorForm: tools/visitorForm.yaml
  addVisitor: tools/addVisitor.yaml
  submitVisitor: tools/submitVisitor.yaml
  cancelVisitor: tools/cancelVisitor.yaml
  entry: tools/entry.yaml
  tsinghua: tools/tsinghua.yaml
  openEntryForm: tools/openEntryForm.yaml
widgets:
  visitors: widgets/visitors.json
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 校园出入, subtitle: 访客预约、出入校、畅行清华, icon: shield }
dataSources:
  visitors: { title: 即将到访的访客, tool: visitors, ttl: 30m }
commands:
  visitor: { description: 预约访客入校, aliases: [访客, 预约访客], argHint: 访客是谁 / 哪天, prompt: '帮我预约访客入校{{input}}，先看可约的日期和校门，访客信息问我，提交前让我确认' }
i18n:
  en:
    name: Campus access
    description: Book visitors onto campus, see your gate status and 出入校 applications, and your 畅行清华 consent. Visitors are booked in the chat; the application forms that need uploads open on the web.
    tools:
      visitors: { title: My visitor appointments, summary: My visitor bookings and their review status }
      visitorForm: { title: Visitor form options, summary: Bookable dates, gates, times and rules }
      addVisitor: { title: Book a visitor, summary: Book a visitor onto campus (saved and submitted, needs a second factor) }
      submitVisitor: { title: Submit visitor booking, summary: Submit a saved visitor application with a 手机令牌 or SMS code }
      cancelVisitor: { title: Cancel a visitor booking, summary: Cancel a submitted booking that is not reviewed yet }
      entry: { title: Gate status, summary: Which gates open for me and my 出入校 applications }
      tsinghua: { title: 畅行清华 consent, summary: Whether my ID is shared with Tsinghua for entry }
      openEntryForm: { title: Open an application page, summary: Open the 出入校 application or 畅行清华 page in the browser }
    widgets:
      visitors: { title: Visitors coming, description: 'Your upcoming visitor appointments and their review state.' }
    screens: { home: { title: Campus access } }
    settings: { home: { title: Campus access, subtitle: 'Visitors, gate status, 畅行清华' } }
    dataSources:
      visitors: { title: Upcoming visitors }
    commands:
      visitor: { description: Book a visitor, argHint: Who and which day, prompt: 'Book a visitor onto campus{{input}}. Show me the bookable dates and gates first, ask me for the visitor details, and let me confirm before submitting.', aliases: [visitor] }
---

校园出入（学生信息服务 simso 和畅行清华，需要校园账号登录）。

访客预约（燕园）：
- 流程：campus-access__visitorForm（可约日期、校门、入校时间、名额规则、最近访客、我的联系方式）→ 向用户问清访客信息 → 把所有信息念给用户确认 → campus-access__addVisitor（保存并提交）。
- 绝不编造访客数据：访客姓名、证件号、手机号、事由都必须来自用户。日期、校门、时间只能选 visitorForm 给出的选项。事由要如实，不要替用户美化。
- 提交前必须让用户确认：逐项复述日期、时间、校门、访客姓名、访客手机、事由，并提醒“被预约人凭证件入校，请确认证件号准确无误”（只念证件号的前后几位给用户核对）。用户明确同意后才传 confirmed: true。
- 二次验证：绑定了「手机令牌」插件时自动完成。否则返回 status "code_required"：via "opt" 让用户从手机令牌里读 6 位动态码，via "sms"/"wx" 是短信或信息门户公众号发来的码，2 分钟内有效；拿到后调用 campus-access__submitVisitor（同一个 sqxxid，confirmed: true，带 code）。验证码一次有效，不要重复发送。
- 提交后只是进入审核，不是已经通过；用 campus-access__visitors 看审核状态。被拒时把 rejectReason 如实告诉用户。
- campus-access__cancelVisitor 只用于已提交、未审核的预约（visitors 里 cancellable 为 true）。先确认是哪一条，用户同意后再取消。已通过或被拒的不能在这里取消。
- 名额有限（每天、每月有上限，新的一天在 quotaReleaseTime 放号）；不能预约时把 closedMessage 告诉用户。

出入校：
- campus-access__entry 看我已能刷脸通行的校区、能否申请出入校和园区往返、申请时段和近期申请的审核状态。
- 出入校申请表需要上传材料：用 campus-access__openEntryForm 在浏览器打开，用户自己填写提交。不要替用户编造申请内容。

畅行清华：
- campus-access__tsinghua 只读，告诉用户是否已同意把姓名和证件号共享给清华。绝不复述证件号。要修改授权，用 campus-access__openEntryForm（target: tsinghua）打开页面，由用户自己点。
