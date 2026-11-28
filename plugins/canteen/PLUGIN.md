---
spec: 1
id: canteen
name: 食堂
description: 今天各食堂的菜单（饭小北菜品库：口味、十佳、评分），实时就餐人数、开闭餐时间、现在还开着的食堂和餐饮中心通知。
version: 0.3.0
author: pkuinfo
icon: food
homepage: https://github.com/pkuinfo/pku-harness-plugins/tree/main/plugins/canteen
requires: [network]
network: [portal.pku.edu.cn, cyzx.pku.edu.cn]
# 饭小北 (rec.pku.edu.cn) menus need the campus sign-in; crowd, hours and notices stay public.
campus: [rec]
shared: shared.yaml
tools:
  crowd: tools/crowd.yaml
  openNow: tools/openNow.yaml
  hours: tools/hours.yaml
  notices: tools/notices.yaml
  menu: tools/menu.yaml
  dish: tools/dish.yaml
  picks: tools/picks.yaml
  top: tools/top.yaml
  favorite: tools/favorite.yaml
  rate: tools/rate.yaml
  overview: tools/overview.yaml
widgets:
  crowd: widgets/crowd.json
  best: widgets/best.json
screens:
  today: screens/today.json
  menu: screens/menu.json
  dish: screens/dish.json
settings:
  - { screen: today, title: 食堂, subtitle: 今日菜单、拥挤度、十佳, icon: food }
dataSources:
  crowd: { title: 食堂就餐人数, tool: crowd, ttl: 2m }
commands:
  menu: { description: 今天吃什么, aliases: [菜单, 今日菜单], argHint: 想吃什么 / 口味 / 食堂（可空）, prompt: '看看今天的菜单，帮我挑几道{{input}}：考虑现在开着、人少的食堂和评分' }
  canteen: { description: 现在去哪个食堂, aliases: [食堂, 吃饭], argHint: 想吃什么 / 在哪（可空）, prompt: '现在哪些食堂还开着、人少？帮我挑一个{{input}}' }
i18n:
  en:
    name: Canteens
    description: "Today's dishes in every canteen (the Dining Center recipe library: taste, 十佳, ratings), live diner counts, opening hours, which canteens are open now, and Dining Center notices."
    tools:
      crowd: { title: Canteen crowds, summary: How busy each canteen is right now }
      openNow: { title: Open now, summary: Canteens open right now }
      hours: { title: Opening hours, summary: Canteen opening hours }
      notices: { title: Dining Center notices, summary: Latest Dining Center notices }
      menu: { title: Today's menu, summary: 'Dishes on today''s menus, filtered by dish, meal, canteen, taste or 十佳' }
      dish: { title: Dish details, summary: 'Everything about one dish: tags, nutrition, rating spread' }
      picks: { title: Picks for this meal, summary: The Dining Center app's own picks for the current meal }
      top: { title: Top dishes, summary: 'Monthly leaderboard and today''s 十佳菜肴' }
      favorite: { title: Favourite a dish, summary: Add or remove a dish from favourites }
      rate: { title: Rate a dish, summary: Give a dish 1–5 stars (public) }
      overview: { title: Canteen overview, summary: 'Crowds, open now, today''s dish count, 十佳 and picks' }
    screens: { today: { title: Canteens }, menu: { title: Menu }, dish: { title: Dish } }
    settings: { today: { title: Canteens, subtitle: "Today's menu, crowds, 十佳" } }
    widgets:
      crowd: { title: Canteen crowds, description: 'Live diner counts and crowding at each canteen, least busy first, refreshed every 2 minutes.' }
      best: { title: "Today's 十佳", description: "The best-rated 十佳菜肴 on today's menus." }
    commands:
      menu: { prompt: "Look at today's menu and pick a few dishes for me{{input}}, preferring open, quiet canteens and good ratings", description: "What to eat today", argHint: What / taste / canteen (optional), aliases: [menu, dishes] }
      canteen: { prompt: 'Which canteens are open and not crowded right now? Pick one for me{{input}}', description: Where to eat right now, argHint: What or where (optional), aliases: [eat, food] }
    dataSources:
      crowd: { title: Canteen diner counts }
---

食堂（公开数据，无需登录）：
- canteen__crowd：实时就餐人数（diners/seats、percent、level），问"哪里人少""学五挤不挤"时用；数据来自门户的公开查询，约每分钟更新。
- canteen__openNow：现在（或指定时间）还开着的食堂和档口，以及多久后闭餐；canteen__hours：完整开闭餐时间表。
- 开闭餐时间表是餐饮中心 2022-09-09 发布的版本，结果里的 updates 是之后的停业/恢复通知（如勺园停业改造），回答时以 updates 为准并说明"以食堂现场为准"；周末和节假日可能有差异（见 notes）。
- canteen__notices：餐饮中心最新通知（假期安排、停业）。推荐食堂时结合"开着 + 人少"。

菜单（饭小北菜品库，需要校园账号登录；数据来自餐饮中心食谱库，每天三千多道）：
- canteen__menu：今天的菜，按菜名 query、餐别 meal、食堂 canteen（名字即可）、辣度、荤素、口味、只看十佳 honored、只看收藏 favorites 筛选，sort 可按评分。结果很多时先缩小条件，不要一页页翻完。
- 推荐"吃什么"时自己挑，不要只转述 canteen__picks：先按用户口味/忌口用 canteen__menu 筛，再结合 canteen__openNow（现在开着、离闭餐还有多久）和 canteen__crowd（人少），优先评分高、十佳、收藏过的菜，说明食堂、档口和理由。
- canteen__dish 看一道菜的完整标签和评分分布；canteen__top 是月度好评榜和今天的十佳菜肴。
- canteen__favorite（收藏）和 canteen__rate（评分，会公开计入均分）只在用户明确要求时用。

