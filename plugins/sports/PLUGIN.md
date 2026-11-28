---
spec: 1
id: sports
name: 体育场馆
description: 智慧场馆：羽毛球、篮球、乒乓球、网球、游泳等场地的余量和预约（验证码你自己点），场馆实时人数，我的预约和场馆通知。
version: 0.3.0
author: pkuinfo
icon: sport
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/sports
campus: [epe]
abilities: [browser, captcha]
shared: shared.yaml
tools:
  crowd: tools/crowd.yaml
  sites: tools/sites.yaml
  slots: tools/slots.yaml
  orders: tools/orders.yaml
  book: tools/book.yaml
  cancel: tools/cancel.yaml
  notices: tools/notices.yaml
  open: tools/open.yaml
widgets:
  crowd: widgets/crowd.json
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 体育场馆, subtitle: 羽毛球空场和预约、场馆人数、通知, icon: sport }
dataSources:
  crowd: { title: 场馆人数, tool: crowd, ttl: 2m }
commands:
  badminton: { description: 订羽毛球场, aliases: [羽毛球, 订场], argHint: 哪天 / 几点（可空）, prompt: '帮我看看羽毛球场的余量{{input}}，邱德拔和五四都看' }
i18n:
  en:
    name: Sports venues
    description: 'Smart venues: free courts and booking (you solve the captcha) for badminton, basketball, table tennis, tennis, swimming and more, live venue crowds, my bookings and venue notices.'
    tools:
      crowd: { title: Venue crowds, summary: How many people are in each venue now }
      sites: { title: Bookable sites, summary: Where a sport can be booked }
      slots: { title: Free courts, summary: Free courts and times for a site on a day }
      orders: { title: My bookings, summary: My venue bookings }
      book: { title: Book a court, summary: 'Book the chosen court and time: you solve the captcha, paid courts are paid in the browser' }
      cancel: { title: Cancel a booking, summary: 'Cancel a venue booking (read the cancel notice first, then confirm)' }
      notices: { title: Venue notices, summary: Closures and changed opening hours }
      open: { title: Booking page, summary: Open the site's booking page in the browser }
    widgets:
      crowd: { title: Venue crowds, description: 'People in the pool, gym halls and 五四 right now, refreshed every 2 minutes.' }
    screens: { home: { title: Sports venues } }
    settings: { home: { title: Sports venues, subtitle: 'Free badminton courts and booking, crowds, notices' } }
    dataSources:
      crowd: { title: Venue crowds }
    commands:
      badminton: { description: Book a badminton court, argHint: Day / time (optional), prompt: 'Check free badminton courts{{input}}, at both 邱德拔 and 五四', aliases: [badminton] }
---

体育场馆（智慧场馆，需要校园账号登录）：
- 订场流程：sports__sites（运动名 → 场地 siteId，如羽毛球：邱德拔体育馆-羽毛球场、五四体育中心-羽毛球馆）→ sports__slots（某天每个时段还空着的场地号、费用 fee、是否收费 paid）→ 用户选定后由用户本人预约。
- 预约只能由用户点：sports__book 是 userOnly 工具，你不能直接调用。你可以把预约准备好：用 ui.render 渲染一张确认卡（场馆 · 场地 · 日期 · 场号 · 时段 · 费用），放一个 Button，on.press 为 { action: callTool, params: { tool: sports.book, input: { siteId, date, court, time }, resultPath: /booked, errorPath: /bookError } }；也可以让用户在「体育场馆」页面里点空场预约。
- 预约时智慧场馆会出点选验证码，由用户自己在应用里依次点字；你从不识别、猜测或代点验证码。
- 工具返回 booked: true 之前，绝不要说"已订好"。cancelled: true 表示用户关了验证码，没有预约。收费场地返回后订单是待付款：付款页会在浏览器打开，由用户自己付，payBy 前没付会自动取消；不要说已付款。
- 用户没决定时 sports__open 打开网页预约页作备用。
- 取消：sports__orders 找到 orderId → sports__cancel（不带 confirm）拿到订单和取消须知 tip 给用户看 → 用户同意后再带 confirm: true 调用。已付款要退款的预约只能在网页里办（返回 needsRefund 和 refundUrl）。
- 新的一天在 opensAt（通常 12:00）放出，可提前 advanceDays 天；热门时段（晚上的羽毛球）很快约满，告诉用户放号时间。
- 推荐时间前看 sports__notices（临时关闭、开放时间调整）；sports__crowd 是游泳馆、健身厅等的实时人数。
- sports__orders 是用户的预约记录（payStatus 付款状态、status 订单状态、cancellable 能否直接取消）。
