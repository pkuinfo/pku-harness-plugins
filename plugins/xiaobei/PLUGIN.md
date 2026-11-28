---
spec: 1
id: xiaobei
name: 小北
description: 校园问答助手小北（学生手册、办事流程、部门与地点）和小北智学（课程资料 AI 助教）：提问、查看和加入公开课程。
version: 0.2.0
author: pkuinfo
icon: help
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/xiaobei
requires: []
# 小北 (xb.pku.edu.cn, "langbase") and 小北智学 (zx.pku.edu.cn) are the portal's AI apps; protocol
# in pkucli docs/portal-apps-api.md §1.3 and §2. The harness adapters `xiaobei` and `zhixue` hold
# the sign-in, cookies, tokens and CSRF header. Answers take 20-40 s: the tools wait for them.
campus: [xiaobei, zhixue]
shared: shared.yaml
tools:
  ask: tools/ask.yaml
  presets: tools/presets.yaml
  courses: tools/courses.yaml
  joinCourse: tools/joinCourse.yaml
  leaveCourse: tools/leaveCourse.yaml
  askTutor: tools/askTutor.yaml
widgets:
  presets: widgets/presets.json
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 小北, subtitle: 推荐问题、直接提问、智学课程, icon: help }
commands:
  xiaobei: { description: 问小北, aliases: [小北, 校园问答], argHint: 想问的校园问题, prompt: '用小北查一下：{{input}}' }
  tutor: { description: 问小北智学, aliases: [助教, 智学], argHint: 课程和问题, prompt: '用小北智学回答：{{input}}' }
i18n:
  en:
    name: Xiaobei
    description: "Xiaobei, the campus Q&A assistant (student handbooks, procedures, offices, places), and Xiaobei Zhixue, the course-material AI tutor: ask questions, browse and join public courses."
    tools:
      ask: { title: Ask Xiaobei, summary: Ask the campus Q&A assistant about rules, procedures, offices and places }
      presets: { title: Suggested questions, summary: Xiaobei's suggested questions by category }
      courses: { title: Zhixue courses, summary: 'Courses you joined, assist, or can join in Xiaobei Zhixue' }
      joinCourse: { title: Join a course, summary: Join a public Xiaobei Zhixue course }
      leaveCourse: { title: Leave a course, summary: Leave a Xiaobei Zhixue course }
      askTutor: { title: Ask the tutor, summary: Ask Xiaobei Zhixue a question, optionally within a course }
    screens: { home: { title: Xiaobei } }
    settings: { home: { title: Xiaobei, subtitle: "Suggested questions, ask directly, Zhixue courses" } }
    widgets:
      presets: { title: Ask Xiaobei, description: "Three of Xiaobei's suggested campus questions; tap one and the assistant asks it." }
    commands:
      xiaobei: { description: Ask Xiaobei, argHint: Your campus question, aliases: [xiaobei, campus-qa], prompt: 'Look this up with Xiaobei: {{input}}' }
      tutor: { description: Ask the tutor, argHint: Course and question, aliases: [tutor], prompt: 'Answer this with Xiaobei Zhixue: {{input}}' }
---

小北（学校门户里的 AI 应用，需要校园账号登录）：
- xiaobei__ask：向小北提问学校的官方信息和办事流程（学生手册、研究生手册、图书馆、财务、计算中心、保卫等规定，部门办公室、地点、办理步骤）。回答来自学校知识库，一次要 20–40 秒，调用前先告诉用户"正在问小北，大约需要半分钟"。
- 回答里的 sources 是引用的官方页面：转述时带上来源链接，不要编造 sources 里没有的内容；小北没答上来就如实说。
- 默认问完会删除这次对话，不污染用户的小北历史；只有用户要求保留时才传 keep: true。
- xiaobei__presets 列出小北的推荐问题，用户不知道问什么时给灵感。
- 本插件覆盖不到的数据优先用我们自己的插件：食堂菜单和人数 → canteen，课表 → timetable，校园卡和网费 → wallet，教学网 → courses，研讨室 → room-booking，等等。小北只用于官方规定、流程和"在哪办"这类问题。

小北智学（课程资料 AI 助教）：
- xiaobei__courses：我加入的课程、我担任助教的课程和可加入的公开课程（可用 query 按课名、教师、院系、标签筛选）。
- xiaobei__askTutor：向助教提问。传 courseId（来自 courses）时，助教只根据该课程已上传的资料回答，要先加入该课；不传则是通用问答。一次最长约两分钟。model 默认 DeepSeek-V4-Flash，用户要深度推理再用 DeepSeek-R1。
- xiaobei__joinCourse / xiaobei__leaveCourse 只在用户明确要求时使用，不要替用户自行加入或退出课程。
