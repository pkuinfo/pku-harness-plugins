---
spec: 1
id: health
name: 校医院
description: 校医院：i看牙口腔科预约（项目、医生余号、可约时段、预约和取消），以及我的体检、检验、检查报告（在手机上打开 PDF）。只能在校园网内使用。
version: 0.1.0
author: pkuinfo
icon: medical
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/health
# Both apps live on the campus IP 222.29.72.252 over plain HTTP (PKU's choice) and answer only on
# the campus network. The app's adapter signs in through the portal, keeps the i看牙 session and the
# reports' 手机令牌 / SMS check to itself, and opens report PDFs in the phone's viewer.
requires: [campus-session, campus-network]
campus: [hospital]
shared: shared.yaml
tools:
  dentalDepartments: tools/dentalDepartments.yaml
  dentalDoctors: tools/dentalDoctors.yaml
  dentalSlots: tools/dentalSlots.yaml
  myAppointments: tools/myAppointments.yaml
  bookDental: tools/bookDental.yaml
  cancelDental: tools/cancelDental.yaml
  reports: tools/reports.yaml
  report: tools/report.yaml
screens:
  home: screens/home.json
  doctors: screens/doctors.json
widgets:
  appointments: widgets/appointments.json
dataSources:
  appointments: { title: 牙科预约, tool: myAppointments, ttl: 30m }
settings:
  - { screen: home, title: 校医院, subtitle: 口腔科预约、体检和检验报告, icon: medical }
commands:
  dentist: { description: 约牙医, aliases: [看牙, 牙科, 洗牙], argHint: 项目 / 哪天（可空）, prompt: '帮我看看校医院口腔科（i看牙）现在能约的号{{input}}' }
i18n:
  en:
    name: University Hospital
    description: 'University Hospital: i看牙 dental booking (projects, doctors with numbers left, free times, book and cancel) and my check-up, lab and exam reports (opened as PDFs on the phone). Campus network only.'
    tools:
      dentalDepartments: { title: Dental projects, summary: Which dental projects have numbers now }
      dentalDoctors: { title: Dentists, summary: Dentists for a project and numbers left }
      dentalSlots: { title: Free times, summary: Free visit times of one dentist }
      myAppointments: { title: My dental appointments, summary: My i看牙 appointments }
      bookDental: { title: Book a dentist, summary: Book a dental visit in i看牙 (really books) }
      cancelDental: { title: Cancel a dental appointment, summary: Cancel an i看牙 appointment (really cancels) }
      reports: { title: Hospital reports, summary: 'My check-up, lab and exam reports (dates and kinds)' }
      report: { title: Open report, summary: Open a hospital report on the phone (PDF) }
    screens: { home: { title: University Hospital }, doctors: { title: '{name}' } }
    widgets: { appointments: { title: Dental appointments, description: 'My upcoming i看牙 dental appointments, refreshed every 30 minutes.' } }
    dataSources: { appointments: { title: Dental appointments } }
    settings: { home: { title: University Hospital, subtitle: 'Dental booking, check-up and lab reports' } }
    commands:
      dentist: { description: Book a dentist, argHint: Project / day (optional), aliases: [dentist], prompt: 'Check which dental numbers I can book at the University Hospital (i看牙) right now{{input}}' }
---

校医院（222.29.72.252，只能在校园网内访问；需要校园账号）。

i看牙（口腔科预约）：
- 流程：health__dentalDepartments（项目和有没有号，need 是项目编号；patient 里是本人和已登记的孩子）→ health__dentalDoctors(need)（有余号的医生、医事服务费、简介）→ health__dentalSlots(need, doctor)（可约的开始时间，每个有 yyxh）。
- health__bookDental 真的会预约。调用前必须向用户复述「项目、医生、日期、时间（以及给哪个孩子约）」，等用户明确说「好/确认」再调用；一次只约一个号，不要自作主张替用户挑医生或时间。儿童口腔（need 29）要传 child（patient.children 里的编号）。
- 预约成功后提醒：这是看诊开始时间，务必准时；医事服务费到院支付；退号需在就诊前 4 小时以上；爽约会暂停一个月的网上预约。每周只能约一个初诊号，下周同一天的号每天 09:00 放出；用户想抢号可以帮他设个 08:59 的提醒。
- health__myAppointments 是用户的预约记录；health__cancelDental 真的会取消：先用 myAppointments 找到那一条（cancellable 为 true），向用户确认「哪个项目、哪位医生、什么时间」后再取消。
- 正畸复诊、服用特殊药物等情况，按项目 note 让用户打电话 62754203。

体检 / 检验 / 检查报告：
- health__reports(kind: health 体检 | lab 检验 | exam 检查) 只返回报告的日期和类型，不返回内容。体检按年份（years 是有报告的年份），检验/检查按日期范围（默认近 6 个月，最早 2022-09-01）。
- 报告内容属于用户的医疗隐私：你看不到也打不开。用户要看哪份，就请他在「校医院」页面（/p/health/home）点那份报告，PDF 会在他手机上打开。不要猜测或编造报告里的结果。
- 第一次查报告时 App 会自动用手机令牌通过校医院的二次验证；没绑定手机令牌时会弹出短信验证码输入框，请用户在 App 里填写，不要让用户把验证码发给你。

登录失败并提示只能在校园网内访问时，请用户连上校园网（PKU / PKU Secure，不要开代理或 VPN）后再试。
