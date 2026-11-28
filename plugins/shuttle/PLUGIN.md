---
spec: 1
id: shuttle
name: 校车
description: 燕园—新燕园（昌平）通勤班车：时刻表、下一班车，以及在班车预约系统里查余座、预约和取消；另有新燕园—地铁北安河快速公交时刻表。
version: 0.3.0
author: pkuinfo
icon: bus
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/shuttle
# The timetables (next, timetable) are static data inside the tools: PKU publishes them only as an
# image / notice text, source URL and date are in each line's `source`. Seats, bookings, booking and
# cancelling go through the 新燕园班车预约 system (wproc.pku.edu.cn); signing in to it runs through
# 网上办事大厅 (process.pku.edu.cn), which answers only on the campus network.
requires: [campus-session, campus-network]
campus: [wproc]
shared: shared.yaml
tools:
  next: tools/next.yaml
  timetable: tools/timetable.yaml
  seats: tools/seats.yaml
  myBookings: tools/myBookings.yaml
  book: tools/book.yaml
  cancel: tools/cancel.yaml
screens:
  home: screens/home.json
settings:
  - { screen: home, title: 校车, subtitle: 余座、班车预约, icon: bus }
widgets:
  next: widgets/next.json
dataSources:
  next: { title: 下一班校车, tool: next, args: { count: 2 }, ttl: 1m }
commands:
  # Was answered on the phone without the model (quickAnswer); a document command is a prompt, so
  # the agent answers with shuttle__next.
  shuttle: { description: 下一班校车, aliases: [校车, 班车], argHint: 如 燕园到新燕园, prompt: '查一下下一班校车{{input}}' }
i18n:
  en:
    name: Shuttle bus
    description: 'Yanyuan–Xinyanyuan (Changping) commuter shuttle: timetable, the next departure, and seats left, booking and cancelling in the shuttle reservation system; plus the Xinyanyuan–Bei’anhe metro express bus timetable.'
    tools:
      next: { title: Next shuttle, summary: Next shuttle between Yanyuan and the new campus }
      timetable: { title: Shuttle timetable, summary: The full shuttle timetable }
      seats: { title: Shuttle seats, summary: Seats left on each departure in the booking system }
      myBookings: { title: My shuttle bookings, summary: The shuttles I have booked }
      book: { title: Book a shuttle, summary: Book a departure in the reservation system (free) }
      cancel: { title: Cancel a shuttle booking, summary: Cancel one of my shuttle bookings }
    screens: { home: { title: Shuttle } }
    settings: { home: { title: Shuttle, subtitle: Seats left and bookings } }
    widgets: { next: { title: Next shuttle, description: 'The next Yanyuan ⇄ Xinyanyuan commuter shuttles both ways with a countdown, refreshed every minute from the built-in timetable (no network needed).' } }
    commands: { shuttle: { description: Next shuttle, argHint: e.g. Yanyuan to Xinyanyuan, aliases: [bus], prompt: 'When is the next shuttle{{input}}' } }
    dataSources: { next: { title: Next shuttle } }
---

校车（静态时刻表，来自学校公布的图片/通知，附来源和日期）：
- shuttle__next：下一班车。用户说"去昌平/新校区的车""回本部"时换算成 from/to（燕园/本部, 新燕园/昌平, 200号, 肖家河, 西二旗, 阳坊, 北安河(地铁)）。周六日自动用周末表；法定节假日、寒暑假要传 dayType "holiday"（拿不准时可先用 calendar__officialCalendar 查节假日）。
- shuttle__timetable：整张时刻表、上车地点、预约规则和数据来源。
- 通勤班车免费但必须提前预约、登车扫码签到；北安河快速公交是公交公司运营、收费、无需预约。

预约（新燕园班车预约系统，需要校园账号；首次登录要在校园网内，不在校园网时会提示）：
- shuttle__seats：每个班次还剩多少座（默认今天、燕园→新燕园 resourceId 7 和新燕园→燕园 4；6/2/5/3 是经 200号、肖家河、西二旗的线路，13/14 是新燕园↔200号）。可提前 7 天预约；total 为 0 的班次不发车。
- shuttle__book：真的会预约。流程：问清路线、日期、时间 → 用 seats 看有没有座 → 向用户复述"X 月 X 日 HH:mm 从 A 到 B"并等用户确认 → 再调用 book（resourceId + date + time）。一次只订一班，不要替用户自作主张订多班。预约成功后告诉用户要在乘车时扫码签到，5 次爽约将不能预约。
- shuttle__myBookings：用户已有的预约（用于查看、取消前确认）。
- shuttle__cancel：取消预约。先用 myBookings 找到那条（appointmentId = 行的 id，dataIds = 行的 hall_appointment_data_id，或 period_list 里每个时段的 data_id），向用户确认是哪一条后再取消。
- 登录失败并提示"只能在校园网内访问"时，请用户连上校园网（PKU / PKU Secure，不要开代理或 VPN）后再试；预约系统要求二次验证时，请用户到办事大厅网页完成。
- 时刻表是 2022-09-16 发布的版本，回答时说明"以预约系统为准"；用户要提醒时可以用提醒工具在发车前提醒。
