---
spec: 1
id: campus-services
name: 校园服务
description: 后勤报修（提交报修单、查处理进度）和人员查询（按姓名或单位查在校人员）。
version: 0.1.0
author: pkuinfo
icon: house
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/campus-services
requires: [campus-session]
campus: [repair, directory]
shared: shared.yaml
tools:
  repairs: tools/repairs.yaml
  repair: tools/repair.yaml
  findPerson: tools/findPerson.yaml
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 校园服务, subtitle: 报修、人员查询, icon: house }
commands:
  repair: { description: 报修, aliases: [报修, 维修], argHint: 哪里坏了（可空）, prompt: '我要报修{{input}}。先问清楚我的手机号、详细地址和问题描述，给我看过确认后再提交' }
  person: { description: 查人员, aliases: [查人, 人员查询], argHint: 姓名 / 单位, prompt: '帮我在北大人员查询里找{{input}}' }
i18n:
  en:
    name: Campus services
    description: Facilities repair requests (file one, follow its progress) and the university people directory (search by name or unit).
    tools:
      repairs: { title: My repair requests, summary: Repair requests I filed and how they are going }
      repair: { title: File a repair request, summary: File a repair request with Facilities }
      findPerson: { title: Find a person, summary: Search the directory by name or unit (name, unit, category) }
    screens: { home: { title: Campus services } }
    settings: { home: { title: Campus services, subtitle: Repairs and people search } }
    commands:
      repair: { description: Report a repair, argHint: What is broken (optional), prompt: 'I need to report a repair{{input}}. Ask me for my phone number, the exact address and what is wrong, show them to me and file it only after I confirm', aliases: [repair] }
      person: { description: Find a person, argHint: Name / unit, prompt: 'Look {{input}} up in the university directory', aliases: [directory] }
---

校园服务（需要校园账号登录）：

报修（校园环境与后勤报修平台）：
- campus-services__repairs：用户自己提交过的报修单和进度。只能看到自己的。
- campus-services__repair：真的会向后勤提交一张报修单（用户的学号和姓名由系统自动带上）。流程：问清手机号（必填）、详细地址（楼栋/楼层/房间）、问题描述（最多 200 字，写清楚坏了什么、现象）→ 把这三项原文给用户看 → 用户确认"提交"后才调用。不要替用户编造手机号或地址，也不要在用户没确认前提交。提交成功后建议用 repairs 查进度；紧急情况（漏水、漏电、燃气）请同时电话联系后勤，不要只等线上处理。
- 网络故障报修不在这里（网络报修只能打电话）；万柳、200号校区的报修是另外的入口，本插件提交的是主校区平台。

人员查询：
- campus-services__findPerson：按姓名和/或单位（如"物理学院"）查，可选类别（在职、博士生等）。学生账号只能看到姓名、单位、类别，看不到电话和办公室；不要承诺能查到联系方式。重名很多时，请用户补充单位或类别再查；结果最多返回 30 条，total 是总数。
- 这是通讯录性质的数据：只回答用户问到的人，不要批量整理或导出名单。
