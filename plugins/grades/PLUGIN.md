---
spec: 1
id: grades
name: 成绩
description: 查询各学期成绩和绩点（GPA），以及英语四六级成绩。
version: 0.3.0
author: pkuinfo
icon: medal
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/grades
requires: [campus-session, network]
# Scores and GPA via the treehole course API (pkucli crates/treehole/src/api.rs get_scores,
# display.rs print_scores). Read-only. Shares treehole's course-data token with course-sync:
# verifying in either unlocks both until the server expires it.
# CET-4/6 comes from 学生信息服务 (simso.pku.edu.cn, portlet ecCet46Score; docs/portal-services-api.md §2.4),
# which needs no second factor.
campus: [treehole, simso]
abilities: [verify]
tools:
  listScores: tools/listScores.yaml
  gpa: tools/gpa.yaml
  sendCode: tools/sendCode.yaml
  cet: tools/cet.yaml
widgets:
  gpa: widgets/gpa.json
i18n:
  en:
    name: Grades
    description: Your grades and GPA, semester by semester, and your CET-4/6 scores.
    tools: { listScores: { title: Check grades, summary: Your grades by semester }, gpa: { title: Check GPA, summary: Your overall GPA and credits }, sendCode: { title: Send verification code, summary: Text a treehole verification code to your phone }, cet: { title: CET scores, summary: Your CET-4 and CET-6 results } }
    widgets: { gpa: { title: Overall GPA, description: 'Your overall GPA and total credits; hidden until you tap, since grades are private.' } }
---

成绩和绩点是隐私：只在用户明确问起时才调用 grades 的工具或提及具体分数，不要主动在其他回答、总结或看板建议里带出成绩。
- 问某学期/某门课的分数用 grades__listScores（可传 semester，如 "25-26-1" 或 "2025-2026-1"）；只问绩点用 grades__gpa。
- 已在「手机令牌」插件绑定时，成绩二次验证会自动完成，不必问用户。
- 返回 status "verification_required" 时：kind "login" 只能用短信；kind "course" 可用手机令牌（OTP）或短信。用 ui__render 给用户一个输入验证码的表单（发短信前先调用 grades__sendCode），拿到验证码后再调用原工具并传 code 和 method。
- 四六级成绩用 grades__cet（来自考试中心，不需要二次验证）；只说用户问到的场次，提醒“成绩仅供参考，最终以证书为准”。
- GPA 以学校返回的为准（4 分制）；gpa 为 null 表示学校没给出，不要自己估算冒充官方数字。
