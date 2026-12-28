# Changes

## 0.9.5 — 修复角色遮挡蒙版闪烁

- 修复 `0.9.4` 角色遮挡蒙版改用 `blob:` URL 并在替换前提前释放旧 URL，导致 Chromium 下角色每隔约 80ms 闪隐的问题；保留 `256px` 分辨率上限与异步 `toBlob` 编码，改为输出内联 `data:image/png;base64,...` 蒙版。

## 0.9.4 — 工具拆分、存档自愈与后台减负

- 将原先单一的 `coo_home` 工具拆分为 `coo_home_inspect`、`coo_home_act`、`coo_home_garden_plan`、`coo_home_commerce` 与桌面专属的 `coo_home_offer` 五个职责聚焦的工具，消除只读查询与心愿答复中的冗余空参数，并精简重复提示词。
- 简化桌面主动汇报模块，将菜园成熟提醒、日常近况与每日心愿拆分为独立选题流程，移除跨天 `outbox` 状态账本，保留免打扰时段、冷却和每日额度保护。
- 存档加载改为宽进严出自愈清洗：沿用格式 8 存档并兼容旧档迁移，遇到旧坐标、旧作息或历史成交记录变化时自动安全恢复，不再因配表调整阻断读档；精简原生 `ENVIRONMENT.md` 存储层与常规保存写盘开销。
- 缓存静态路网最短路计算与模型配置元数据，降低 WebSocket 已连接时的后台读盘与空闲面板快照广播频率；角色遮挡蒙版上限调整为 `256px` 并改为异步编码，音效代理改为有序并发队列。

## 0.9.3 — 家园窗口适配

- 修复了 Coopanion 默认窗口下家园底部被截断的问题。打开家园就能看到完整的生活状态卡、暂停和自主生活开关，以及右下角的墙面按钮。
- 调整窗口大小或退出全屏时，街区会随可用空间重新布局。较矮的窗口里，状态卡和聊天面板会收紧间距，给街景和消息多留些空间。

## 0.9.2 — 暖桌下的榻榻米

- 客厅六张、卧室八张、书房四张。每张榻榻米都有交错的草纹和靛蓝菱纹布边。客厅用木框收边，餐厨和走廊保留木地板。
- 默认客厅露出榻榻米。点暖桌旁的坐垫就能试铺「松叶青」或「樱吹雪」，已经买过的可以直接换回。
- 校正了 Coo 在暖桌旁坐下、读书和喝茶的位置。铺上或收起织毯，Coo 都坐在坐垫中央。

## 0.9.1 — 灯下的家

- 客厅换上青海波被炉、织锦靠垫和一对和纸吊灯。坐到餐桌旁，能看到影音柜背面的金色芦苇屏风和窗边的茶器架。
- 和室添了月景圆屏与梅枝被面。试着开关床头灯，枕边、木柜和榻榻米上的光会一起变化。
- 书桌旁有盆松和画笔，厨房添了碗架与藤篮，浴室换成木浴桶。玄关台阶和屋后缘侧也亮起了暖灯。
- 保留原有房间布局、角色路线、旧存档和已购的家具款式。默认装修无需购买。

## 0.9.0 — 四季街角与 Coo 的小心愿

- 开启自主生活和桌面汇报后，Coo 在空闲时偶尔会说自己想做什么。直接在桌面聊天里答应或婉拒。每天最多一次，暂时不答也不会催促。
- 重新布置和室、客厅和书房。点七件家具的“更换款式”，可以在原位预览 14 款新设计。确认后用家园金币购买并立即换上，已购款免费切换。
- 生活手账收录两天近况、兴趣进度、图鉴与七款明信片。园艺、料理、阅读和绘画各有五级。可以把画好的作品固定在走廊。
- 季节和节日跟随本地日期，天气可选晴、雨、雪。圣诞有厚雪、圣诞树、花环和挂灯，新年有门松、灯笼和镜饼。也可以固定喜欢的夜景。
- 精简家具菜单、悬停提示和模型动作目录。衣柜用于换款，走廊相框用于挑选作品。保留旧存档中的生活、菜园和钱包进度。

## 0.8.2 — 桌宠查询家园

- 修复桌宠用 `action` 传入家园操作时，查目录会提示“请选择有效的家园操作”的问题。查询状态、安排家具动作和种菜等调用也兼容这种写法。
- 同一次调用换用 `operation` 重试时沿用原回执。两个字段同时指定不同操作时，家园会提示冲突并保留当前任务。

## 0.8.1 — 家具名称

- 家具在菜单和任务提示里使用日常叫法，例如床、沙发、书桌。同类家具需要区分时，名称会带上房间或位置。

## 0.8.0 — 晚间相约与街角明信片

- Coo can invite you to watch TV from desktop chat on a quiet evening. Accepting sends Coo to the living-room sofa. Declining leaves the evening free.
- Finishing a drawing at the study desk displays a postcard of the neighborhood in the hallway. The latest finished piece survives interruptions and restarts.

- Chain harvests, sales, shopping, cooking and meals across real locations. The life panel shows upcoming steps. The plot detail window can send Coo to collect several ripe beds in one trip. Additional garden plans account for work Coo has already accepted.
- Cook four dishes from all eight crops. The backpack shows the portions each recipe can make and any missing ingredients. Coo can eat at the table after cooking.
- Pick a book from either shelf and continue from the last completed chapter. Check today's or yesterday's journal for household activities, crop yields and settled transactions.
- Desktop harvest invitations refer to the original crop cycle. Queued news survives reconnects and respects quiet hours. Home chat keeps previous exchanges when tool responses are large.
- Reuse the character's occlusion mask while the camera, character and surrounding geometry are still.

## 0.7.0 — daily routines

- Coo follows local-time routines for breakfast, study, lunch, afternoon tea, dinner and bedtime. Each step uses the scene's furniture and saved activity clock, including when the panel is closed.
- Night sleep lasts until 07:00 local time. Manual instructions take priority. The desktop companion can share completed routine activities through the existing home news setting.

## 0.6.0 — desktop home stories

- Share crop news and completed home activities with the desktop companion even when Home is closed and AI planning is off.
- Batch ripening crops, respect local quiet hours and the daily wake budget, and keep two days of compact activity records for questions.

## 0.5.1 — marketplace introduction

- Expand the Chinese and English marketplace descriptions with a guide to home life, gardening, shopping, tea and chat.

## 0.5.0 — shopping and teahouse visits

- Add a one-time 100-coin welcome balance, unlimited free spring-onion seeds and progressively priced seed packets for seven other crops.
- Buy ten foods and drinks or seeds, sell harvested crops, and complete transactions by physically entering the existing convenience store and reaching its counter.
- Enter the existing teahouse, use either cushion, and enjoy sencha, hojicha or matcha with sweets; retain free basic household meals and tea.
- Extend the backpack with seeds and food, and consume one purchased item at the home dining table.
- Reserve funds and inventory for tasks; settle only on completion, release on cancellation and retain idempotent receipts across retries and restarts. Autonomous behavior cannot spend, sell or consume paid supplies.
- Migrate recorded crop quantities once into mutable save-format-5 inventory, preserving planting progress and lifetime harvest totals.
- Reuse the existing zebra crossing, entrances, interiors and art; add automatic doors and building-aware cutaway without extra animation loops or camera jumps.
- Expose commerce through strict Responses-compatible tools and add a native home.wallet environment variable.

## 0.4.0 — first public release

- Align seated and lying figures to each furniture support surface using the visible artwork bounds; keep a small clearance and preserve foreground occlusion.
- Use concrete activity labels such as looking at the computer, switching on the television and opening the wardrobe.
- Highlight the hovered interactive object with a local outline, without adding a full-screen rendering pass.
- Replace custom settings screens with native Coopanion Configuration and Environment Prompt pages, including live template variables; keep the prompt out of the desktop conversation.
- Add a harvest backpack with eight crop icons and persistent quantities derived from completed harvests. No selling, shopping or cooking economy yet.
- Publish illustrated documentation and fresh authorized Lulu activity screenshots, with the neighborhood panorama first.
- Retain the approved scene, independent home chat, crop selection, camera follow and lightweight offline life.

## 0.4.0-alpha.6 — home controls and reliable garden plans

- Separate Home, Settings and Environment into native World pages; keep configurable environment text private to home conversation and AI planning.
- Send chat with Enter, insert a newline with Shift + Enter, and preserve input-method composition.
- Refresh controls with lightweight DOM and SVG components, without blur filters or additional rendering loops.
- Make mouse commands interrupt current work and remaining plans; remove the manual queue checkbox while retaining ordered tasks for conversational plans.
- Handle nullable optional arguments in strict Responses tool calls, keep unknown or invalid arguments rejected, and declare the compatible strict schema on the wire.
- Add bounded, durable `gardenPlan` requests for sowing and first watering across up to eight beds. Skip occupied or already growing crops, preserve idempotent receipts, and distinguish accepted plans from completed work.
- Record fixed harvest quantities per crop in save format 4. Preserve older planting progress and harvest counts without inventing historical quantities.
- Open crop inspection in a separate, live details dialog without starting an activity; include growth times, expected yields and recorded harvests.
- Add camera follow for the home character and preserve the current camera when switching wall visibility. Keep the approved scene artwork.

## 0.4.0-alpha.5 — object actions and selectable crops

- Keep the figure's projected size stable across viewing angles while preserving zoom and furniture occlusion.
- Place separate action bubbles beside the selected object, following the camera and avoiding viewport edges.
- Start new gardens with eight empty beds; choose any existing crop with its growth time, then change crops after harvest. Preserve real planting progress when migrating old saves.
- Reuse the existing crop models, trellises and labels in each bed without changing the neighborhood's design.
- Fix immediate rejection by OpenAI Responses-compatible services: local chat receipt IDs are no longer sent as provider message IDs. Existing conversations continue without clearing history.
- Classify provider HTTP failures safely and verify requests through the official Responses adapter against an isolated strict endpoint.

## 0.4.0-alpha.4 — conversation, voice and desktop bridge

- Add independent, persistent home conversation using the host's selected provider, model specification, read-only personality and native SDK authentication.
- Execute validated home tools through cancellable bounded model turns; preserve accepted tasks and let newer user commands supersede stale chat actions.
- Add optional AI plans with durable request budgets and manual priority; keep local daily routines available without model calls.
- Expose the `coo_home` tool to desktop conversation and send deduplicated garden summaries with cooldown and separate wake-up limits.
- Follow current voice settings and declared audio through a restricted local proxy. Own the audio context, stop when hidden and dispose on unmount.
- Add a collapsible conversation/settings panel while preserving the approved scene and existing character assets.

## 0.4.0-alpha.3 — gardening milestone

- Add sowing, watering, growth and harvesting to the eight existing plots, with 30–90 minute crop cycles and no economy or withering.
- Preserve the mature garden on first use and migrate earlier household saves without clearing life progress.
- Complete garden effects only after arrival and activity; validate queued actions against their planting cycle and reject duplicate harvests.
- Continue growth in the background and on offline catch-up; pause freezes both life and crop progress.
- Keep beds, trellises and the original mature plants intact. Update existing plant instances and soil wetness without rebuilding the scene.
- Show plot stages, available actions and harvest totals in the existing interaction menu. Local autonomy can water sown plots; sowing and harvesting remain explicit choices.

Independent conversation, voice, optional AI planning and selected desktop reports remain later milestones.

## 0.4.0-alpha.2 — household life milestone

- Add independent household tasks, collision-aware walking, furniture menus, manual priority, queues and local autonomous routines.
- Save progress atomically in a dedicated directory, recover interrupted writes, and refuse to overwrite newer or corrupt saves.
- Continue simplified background activity and bounded offline catch-up without rendering or model calls.
- Control the TV, laptop, bedside light and washer indicators through explicit scene state.
- Animate movement with existing Figure motions, keep sandbox feet anchored to the world path, and use safe ground fallbacks for unavailable seated poses.
- Correct upright character depth occlusion and calibrate supported seating heights without changing the approved neighborhood artwork.

Gardening, independent conversation, voice and selected desktop reports remain later milestones.

## 0.4.0-alpha.1 — foundation milestone

- Start a new implementation using the approved Amane neighborhood source imported with its published history.
- Separate the World page lifecycle from standalone HTML, and isolate the home's Figure API 2 instance from the original desktop pet.
- Add read-only selected-appearance observation and local depth-mask composition.
- Limit visible World rendering to 60 FPS without lowering resolution; stop rendering while hidden.
- Verify with neutral fixtures in both the browser and an isolated official Coopanion Core, console and Figure API frame.
- Keep all installed character data and private media outside source and release artifacts.

This is a development milestone, not a claim that household simulation, gardening, model integration or desktop reports are complete.
