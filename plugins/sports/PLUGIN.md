---
spec: 1
id: sports
name: 体育场馆
description: 智慧场馆：羽毛球、篮球、乒乓球、网球、游泳等场地的余量，场馆实时人数，我的预约和场馆通知。
version: 0.2.0
author: pkuinfo
icon: sport
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/sports
campus: [epe]
abilities: [browser]
shared: shared.yaml
tools:
  crowd: tools/crowd.yaml
  sites: tools/sites.yaml
  slots: tools/slots.yaml
  orders: tools/orders.yaml
  notices: tools/notices.yaml
  open: tools/open.yaml
widgets:
  crowd: widgets/crowd.json
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 体育场馆, subtitle: 羽毛球空场、场馆人数、通知, icon: sport }
dataSources:
  crowd: { title: 场馆人数, tool: crowd, ttl: 2m }
commands:
  badminton: { description: 订羽毛球场, aliases: [羽毛球, 订场], argHint: 哪天 / 几点（可空）, prompt: '帮我看看羽毛球场的余量{{input}}，邱德拔和五四都看' }
i18n:
  en:
    name: Sports venues
    description: 'Smart venues: free courts for badminton, basketball, table tennis, tennis, swimming and more, live venue crowds, my bookings and venue notices.'
    tools:
      crowd: { title: Venue crowds, summary: How many people are in each venue now }
      sites: { title: Bookable sites, summary: Where a sport can be booked }
      slots: { title: Free courts, summary: Free courts and times for a site on a day }
      orders: { title: My bookings, summary: My venue bookings }
      notices: { title: Venue notices, summary: Closures and changed opening hours }
      open: { title: Book, summary: Open the booking page to book and pass the captcha }
    widgets:
      crowd: { title: Venue crowds, description: 'People in the pool, gym halls and 五四 right now, refreshed every 2 minutes.' }
    screens: { home: { title: Sports venues } }
    settings: { home: { title: Sports venues, subtitle: 'Free badminton courts, crowds, notices' } }
    dataSources:
      crowd: { title: Venue crowds }
    commands:
      badminton: { description: Book a badminton court, argHint: Day / time (optional), prompt: 'Check free badminton courts{{input}}, at both 邱德拔 and 五四', aliases: [badminton] }
---

体育场馆（智慧场馆，需要校园账号登录）：
- 订场流程：sports__sites（运动名 → 场地 siteId，如羽毛球：邱德拔体育馆-羽毛球场、五四体育中心-羽毛球馆）→ sports__slots（某天每个时段还空着的场地号）→ 用户选好后 sports__open 打开预约页，由用户自己选场、过验证码、提交。不要说"已帮你订好"。
- 新的一天在 opensAt（通常 12:00）放出，可提前 advanceDays 天；热门时段（晚上的羽毛球）很快约满，告诉用户放号时间。
- 推荐时间前看 sports__notices（临时关闭、开放时间调整）；sports__crowd 是游泳馆、健身厅等的实时人数。
- sports__orders 是用户的预约记录。
