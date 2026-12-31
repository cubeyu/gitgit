# gitgit 设计体系

## 设计体系唯一正本（2026-12-27 更正）

gitgit 的设计体系、设计风格以 **gitgit 品牌官网正式域名 https://gitgit.brand.songsong.win/ 的现行样式为唯一正本**。预览 https://gitgit-brand.pages.dev/?rev=12&lang=zh-CN#home 只作对照（2026-12-27 实测与正式域名逐字节一致，SHA-256 `248e0611…c3b76`，1,039,244 字节）。

此前把主产品站 `site/styles.css` 的 `:root` 令牌、GitHub Primer 语义色、连续曲率大圆角写成正本，是错的，现予覆盖：`site/styles.css` 是产品实现，不是设计正本；本文件下文的产品令牌表是各端落地映射，与品牌官网实测冲突时以品牌官网为准，并回头修映射。网页、下载页、安卓、iOS、桌面、后台管理网站全部照品牌官网落地，各端只做平台映射，不另起一套风格。

### 品牌官网实测令牌（2026-12-27 初测；圆角/曲率 2026-12-31 复核）

| 项 | 实测值 |
|---|---|
| 页面底 / 主文字 | `--paper #f5f5f5` / `--ink #0a0a0a` |
| 次要文字 / 软表面 | `--muted #777872`（另有 `#777`、`#666`、`#858680` 灰阶）/ `--soft rgba(155,156,150,.21)`，hover `.34` |
| 导航与浮层 | `rgba(222,222,217,.88)` + `backdrop-filter: blur(16px)`（mega 菜单 blur 26px）；选中/hover `rgba(255,255,255,.48)` |
| 深色块 | `#171717` 底 + `#fff` 字，次级字 `#e2e2df`；白卡 `#fff`，hover `#e7e7e3` |
| 强调色 | 无彩色强调。强调靠黑白反转与灰阶；`::selection` 为 `#111` 底白字；焦点 `outline: 2px solid #191919; outline-offset: 4px` |
| 字体 | 无衬线 `"IBM Plex Sans",-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif`；衬线 `"EB Garamond","Songti SC","Noto Serif CJK SC",Georgia,serif`；等宽 `"DM Mono",ui-monospace,monospace`。官网内嵌 EB Garamond / IBM Plex Sans / DM Mono，中文落系统字体 |
| 字阶 | body 400 16px/1.25；logo 600 37px/1 衬线字距 -.04em；中文 hero 700 clamp(46px,6.6vw,100px)/1.06 字距 -.045em（390px 实测 31.2px/1.22）；大标题 700 62px/.9 字距 -.035em（手机 42px）；卡片标题 700 18px/1.15；正文段落 16–22px/1.5–1.65；导航与按钮 700 13px；小标签 700 14px `#91918b`、等宽 kicker 13px/1.6 字距 .02em |
| 版心与网格 | 无固定 max-width，`.wrap{margin-inline:var(--edge)}`；`--edge` 桌面实测 60px（1440px 版心 1320px）、手机 20px；`--space` 桌面 180px、手机 100px；`--gap 10px`；项目网格桌面 12 列、作品/生态/平台 3 列，手机单列 |
| 圆角 | G2 连续曲率（2026-12-31 复核，SongStack 设计规范 1.0 tokens.json）：面板 `32px`、媒体/卡片 `24px`、控件/按钮 `14px`、输入框 `16px`、小元素 `8px`、导航容器 `20px` / 导航项 `12px`、胶囊 `100vmax`；全部连续曲率（C2 曲线 + 切线延伸 1.6），没有普通圆弧替代 |
| 描边与阴影 | 卡片无描边，靠底色差分层；仅分隔线 `#ddd` 1px、圆环与虚线 1px。基本无阴影（仅 mega 菜单 `0 1px 2px #00000004`） |
| 顶栏与按钮 | 顶栏桌面高 80px 三列 `1fr auto 1fr`（左衬线 logo、居中导航、右按钮），手机高 62px；主导航高 40px padding 4px，项 padding 9px 15px；按钮 min-height 40px、padding 11px 19px、700 13px/1.15、圆角 7px、无描边无阴影 |
| 深浅模式 | 官网没有深色模式（无 `prefers-color-scheme`，系统深色下仍 `#f5f5f5` 底）。各端深色只能按同一灰阶反转映射（`#171717` 底、`#f5f5f5` 字、软灰表面），并标注是映射、不是官网现成令牌 |
| 动效 | 页面进入 .55s `cubic-bezier(.2,.65,.2,1)`（opacity + translateY 10px）；导航/按钮 hover .24–.25s；菜单 .24s；媒体轮播 opacity .65s、transform 1.3s；`prefers-reduced-motion` 关过渡与动画直接到位 |

明确不套：不套其他产品的样式，不套众筹图文模板，不套对外图文卡片模板。图文模板只用于对外图文，不等于产品设计体系；后台管理网站同样用本体系，只借鉴成熟后台的安全与管理经验，不借视觉。

### 设计规范 1.0 产品落地（2026-12-31 起现行）

SongStack 设计规范 `design/gitgit-system-v1`（tokens.json、PRODUCT.md、components.css）是 2026-12-31 收口后的现行设计规范，品牌官网按同一套 G2 形状落地；本仓库网页版（`site/`，含 DSH 插件内嵌页）、下载页、404、小工具页与后台按它做平台映射。

| 项 | 现行值（产品 Web 映射） |
|---|---|
| 形状 | 面板 32 / 媒体与卡片 24 / 控件 14 / 输入 16 / 小元素 8 / 导航 20 与 12 / 胶囊 100vmax；真实连续曲率，规范曲线 `0 0.636414338985142 0 0.318207169492571 0.1591035847462855 0.1591035847462855`，切线延伸 1.6 |
| 字体 | IBM Plex Sans 正文与控件（400/700）、EB Garamond 字标与人文标题（400–800）、DM Mono 代码与技术日期（400）；CJK 落思源/系统字体；字体文件与 OFL 见 `site/fonts/` |
| 颜色（浅） | paper `#ffffff`、ink `#0d0d0d`、muted `#555555`、card `#ffffff`、soft `#e8e8e8`、border `rgba(0,0,0,.15)`、outline/action `#1d40b0` |
| 颜色（深） | paper `#111111`、ink `#ffffff`、muted `#b5b5b5`、card `#242424`、soft `#2c2c2c`、border `rgba(255,255,255,.2)`、outline `#a9beff`；深色是同灰阶映射，不是官网现成深色模式 |
| 焦点 | 2px outline + 4px offset；被裁切容器内缩为 -2px，保证可见 |
| 动效 | press 120ms / hover 160ms / enter 280ms，reduced-motion 直达 |

实现入口：`site/design-system.css`（令牌与组件映射）+ `site/fonts.css`（官方字体）+ `site/app.js` 中的 G2 连续曲率函数（与设计交付 continuous.js 同一曲线）。历史 v17/v19 圆角表和旧 12-27 备注仅用于追溯，不作为新表面默认值。

下文是产品各端的落地映射与既有规范（一屏一个仓库、触控区 ≥40px、主操作 ≥44px、正文对比度 ≥4.5:1、Octicons 语义、禁止 emoji 当 UI 图标等仍有效）；其中颜色、圆角、字体等数值与上表冲突时，以设计规范 1.0 与品牌官网现行样式为准。

## 颜色令牌

| 令牌 | 深色 | 浅色 | 理由 |
|---|---|---|---|
| `--bg` 页面底 | `#0d1117` Primer canvas | `#f6f8fa` Primer canvas inset | 深色用蓝黑不用纯黑，长时间刷不刺眼；浅色用灰白衬白卡 |
| `--bg-deep` 舞台底 | `#010409` | `#ffffff` | 深色舞台比卡片暗一档形成纵深；浅色舞台纯白、卡片靠阴影浮起 |
| `--card` 表面 | `#161b22` | `#ffffff` | 深色靠提亮分层（无阴影可言）；浅色靠阴影分层 |
| `--card-2` 次表面/选中 | `#21262d` | `#eaeef2` | 选中胶囊、骨架、关闭钮底 |
| `--text` 主文字 | `#f0f6fc` | `#1f2328` | 对底色对比度 >13:1 |
| `--muted` 次要文字 | `#9198a1` | `#59636e` | Primer muted；对各自底色 ≥5.5:1，旧值 `#7d8590/#656d76` 偏灰已弃 |
| `--border` 边框 | 白 12% | 黑 12% | 1px 发丝线，深色用白透明度、浅色用黑透明度 |
| `--accent` 强调/链接/焦点 | `#2f81f7` | `#0969da` | Primer accent，深色提亮一档保对比 |
| `--star` 星标语义 | `#e3b341` | `#9a6700` | 金色只给已 Star 语义，浅色压暗保对比 |
| `--danger` | `#f85149` | `#cf222e` | 屏蔽/退出等破坏性 |
| `--success` | `#3fb950` | `#1a7f37` | 成功提示 |
| `--glass` 悬浮胶囊 | `rgba(22,27,34,.84)` | `rgba(255,255,255,.90)` | v21 加强：最差背景（深压白图/浅压黑图）文字对比 ≈9:1 / 11:1；gentpan 折射见下 |
| `--shadow` | `0 18px 50px rgba(0,0,0,.5)` | `0 12px 36px rgba(31,35,40,.14)` | 深色阴影只压氛围光晕；浅色阴影承担分层 |
| 氛围光晕 | 语言色 26% | 语言色 16% | 浅色光晕减弱，防发脏 |
| 星标激活 | `--star` 金 | `--star` 金 | 爱心已下线（v21）；已星标 = Octicons star-fill 金色 |

语言色（`--lang`）只用于光晕、语言圆点、封面兜底底色，不做文字色（对比度不可控）。

## 字阶（v393 三端统一令牌）

网页版、下载官网、安卓共用一套令牌（px = sp），设计正本是品牌官网 https://gitgit.brand.songsong.win/（见文首实测表），`site/styles.css` 的 `:root` 只是网页端实现映射，下载页/404/小工具页内嵌同一份，安卓由 DSH 按下表落地（Issue 跟踪）。新文字只能用令牌，守卫拒绝裸 `font-family/font-size/font-weight/line-height/letter-spacing` 数值。

| 令牌 | 值 | 用途 |
|---|---|---|
| `--font-ui` | SF Pro / PingFang SC / Noto Sans CJK | 正文与 UI 标题（无衬线） |
| `--font-serif`（`--font-brand`） | New York / Georgia / Songti SC | 品牌字与展示标题（衬线），不进正文 |
| `--font-code` | SF Mono / Menlo | 代码与技术输入 |
| `--fs-caption/footnote/subhead` | 12 / 13 / 14 | 辅助、脚注、次要 |
| `--fs-body/body-lg/headline` | 15 / 16 / 17 | 正文、大正文、强调行 |
| `--fs-title3/title2/title1/display` | 20 / 22 / 28 / 40 | 标题阶梯与展示 |
| `--fw-regular/medium/semibold/bold/heavy/black` | 400/500/600/700/750/800 | 字重阶梯 |
| `--lh-tight/title/body/loose` | 1.15 / 1.25 / 1.5 / 1.65 | 行高阶梯 |
| `--ls-display/title/body` | -0.02em / -0.3px / 0 | 字距阶梯 |

存量精确值保留为数值令牌（`--fs-13-5` 等），令牌化不改数值、零视觉回归；新组件优先语义令牌。数字用 tabular 语义（star/fork 计数不跳动）。安卓映射：`sans-serif` + 字重、`serif` 只品牌、`monospace` 只技术输入，sp 与上表同值，行高用 `setLineSpacing` 补差，字距用 `setLetterSpacing`（em）。

## 间距 / 圆角 / 布局

- 间距 4 的倍数：4/8/10/12/16/18/20/24。卡片内纵向 gap 18，信息块 gap 10。
- 页面左右边距 16–18；右侧动作轨预留 76px，文字永不压轨。
- 顶部两行：行一品牌+头像/登录+信息，行二频道胶囊整行横滑；行距 10。
- 圆角：G2 阶梯——面板 32、媒体/卡片 24、控件 14、输入 16、小元素 8、导航容器 20 与导航项 12、胶囊 100vmax、头像 50%；全部非胶囊非圆形用连续曲率。
- OG 卡严格 2:1 完整展示不裁切；封面链 OG → 演示图 → 语言色排版封面，永不空白。
- 安全区：`env(safe-area-inset-*)` 全覆盖；全屏禁用双击缩放。

## 图标

一套线性图标：24 viewBox、stroke 1.8、round cap/join、currentColor。尺寸：轨内 24，顶栏 20，关闭 18。光学中心对齐，触控区靠容器补到 ≥40。禁止 emoji 当 UI 图标（★/⑂ 数据符号除外）。

## 按钮状态

| 状态 | 表现 |
|---|---|
| 默认 | glass 底 + 发丝边框 + muted/主文字 |
| 选中（频道/页签） | `--card-2` 底 + 主文字 700 |
| 按下 | scale 0.92，apple-motion snappy 回弹 |
| 已星标 | Octicons star-fill 金色 + 标签变色 |
| 禁用 | 降透明度，不可点（如登录状态未确认时显示「正在确认…」而非假禁用文案） |
| 焦点（键盘） | 2px `--accent` outline，offset 2 |
| 加载 | 骨架同形微光，不用转圈占满屏（页内小加载除外） |

动效只用 apple-motion 三弹簧：smooth（sheet 开合/回弹）、snappy（按下/关闭滑出）、bouncy（双击星标）。reduced-motion 直接到位。

## Sheet（苹果规范）

把手头固定不随内容滚；内容独立滚动；下拉 1:1 跟手、遮罩同步变淡、背景页缩放至 0.96 圆角；松手按距离 >120px 或速度 >700px/s 关闭，弹簧带速度继承；内容未到顶正常滚动、到顶下拉转拖拽。遮罩/关闭钮/Esc 同动画关闭。

## 逐页要点

- **Feed**：第一版骨架，顶部两行，OG 卡居中，信息在下，轨在右。
- **作者/自己主页**：紧凑头（头像+四数+简介+关注），作品单列 OG 完整 2:1。
- **发现**：频道 + 热门作者 + 话题/语言榜，真数据。
- **搜索**：仓库/用户/话题三页签，空态与限流人话提示。
- **详情 sheet**：钩子标题、封面链、摘要、安装命令可复制、动作区。
- **登录 sheet**：官方授权说明、最小权限逐项、状态三态不误报。
- **设置**：外观三档、账号、历史/稍后、屏蔽管理、关于（免责+MITNC）。
- **历史/稍后、话题流**：与主页同构的作品列表/竖刷。
- **加载/空/错误**：同形骨架；空态一句话+下一步；错误人话原因+重试。

## 圆角令牌（G2，2026-12-31 现行；v17/v19 历史表已废止）

令牌来源：SongStack 设计规范 1.0 `tokens.json` 的 `semantic.shape` 与 `component.*.radius`；Web 实现映射在 `site/design-system.css`。

| 令牌 | 值 | 用途 |
|---|---|---|
| `--gg-shape-panel` | 32 | sheet、设置分组面板、浮层 |
| `--gg-shape-media` | 24 | 作品卡、作者行、OG 封面/媒体、菜单列表、骨架封面 |
| `--gg-shape-control` | 14 | 按钮、关注钮、分段项 |
| `--gg-shape-field` | 16 | 搜索框、输入、安装行、提示条 |
| `--gg-shape-small` | 8 | 标签、复制钮、小图标底、翻译切换 |
| `--gg-navigation-radius` | 20 | 导航/分段容器 |
| `--gg-navigation-item-radius` | 12 | 导航/分段项（20 − 8 内距） |
| `--gg-shape-pill` / `--r-pill` | 100vmax | 胶囊频道、选择 chip、开关、toast、把手 |
| 头像 | 50% | 全部头像 |

旧 `--r-*` 变量保留为兼容别名：`--r-micro 4 / --r-xs 8 / --r-sm 14 / --r-md 16 / --r-lg 24 / --r-xl 24 / --r-sheet 32 / --r-pill 100vmax`。

### 连续曲率（G2 定版，全站）

所有非胶囊、非圆形圆角使用真实连续曲率（C2 曲线，端点曲率 0，镜像中点二阶连续），不是普通圆弧，也不是旧指数 4 超椭圆近似：

- 曲线令牌：`--gg-shape-curve: 0 0.636414338985142 0 0.318207169492571 0.1591035847462855 0.1591035847462855`，切线延伸 `--gg-shape-tangentRun: 1.6`；算法与设计交付 `delivery/continuous.js` 相同（`ggValidateShape` / `ggFitRadii` / `ggContinuousPath`）。
- 支持 `corner-shape: superellipse(1.5)` 的浏览器直接由 CSS 绘制（`site/styles.css` 统一超椭圆关键字）；不支持的浏览器由 `site/app.js` 的 `squircleFallback` 生成同曲线的 `clip-path`，按真实像素尺寸和 `ResizeObserver` 重算。胶囊/正圆与零圆角不裁切，避免误伤原生圆角与方形分隔线。
- 设置页二维码等需要同轮廓描边的场景（`applyQrSquircle`）也使用同一曲线函数，轮廓与裁切同源。
- 旧 v17 的 10/14/18/24/28/32/pill 与 v19 的 `corner-shape: squircle` + 指数 4 多边形仅保留为历史实现记录，不再作为新表面依据。

详情 sheet 只留侧边轨没有的动作：复刻 Fork 主动作，稍后看/不感兴趣
次级行，演示/部署链接行；星标/分享/GitHub 只在右侧轨。
分享先海报预览 sheet（分享/保存图片/复制链接），确认再系统分享。

## 动效令牌（v17，apple-motion 三弹簧）

- smooth（ζ1.0）：页面转场淡入+上移 12px、封面图加载缩放落定、sheet 开合/回弹、爱心粒子扩散。
- snappy（ζ0.85）：按下缩放（大钮 0.98 / 胶囊 0.96 / 图标钮与轨 0.94 / 卡片 0.985，220ms）、频道滑块、页签下划线、分段滑块（FLIP 位移 400–440ms）、星标弹跳、关注钮 pop、toast 上浮。
- bouncy（ζ0.7）：只给双击星标浮现（+6 粒子克制扩散）。
- 刷动深度：卡片离吸附点越远缩放至 0.972、透明至 0.62，rAF 跟随滚动进度，只动 transform/opacity。
- 颜色/透明度不超调；hover 只在 fine pointer；focus-visible 2px accent 环；reduced-motion 全部直达/淡入。

## 体系总纲（v22，长期运营版）

目标：可长期运营十几年的高质量网站。所有经验沉淀为体系，新页面
先查体系、只用库内组件，偏离登记（COMPONENTS.md 偏离表）。

### 品牌
- gitgit 全小写，衬线字标；不用 Git/GitHub 官方标志做品牌，
  Octocat 只出现在「用 GitHub 登录 / 去 GitHub」语境。
- 独立项目免责声明中英双语常驻关于页；不与 GitHub 官方混淆。
- MITNC 三件套：页脚/关于版权封禁声明（Anthropic 及其爬虫无权
  抓取浏览使用、MITNC-1.0 仅立场参照，不写网站采用该许可证）+
  robots.txt 全封 ClaudeBot/anthropic-ai/Claude-Web/Claude-SearchBot/
  Claude-User/Claude-Agent + TDM 机器可读标记。开源仓 MITNC-1.0，
  红徽章+定版句，中英 README 竖线互链，Description 纯英文。

### 骨架铁律（第一版干净骨架）
- 深色底+语言色氛围光晕；顶部两行（字标+头像/登录+信息 /
  频道胶囊整行横滑）；OG 圆角卡完整 2:1 居中；下方作者/大标题/
  钩子/数据/topics；右侧星标/分享/GitHub 竖轨。
- 无底部导航、无全屏沉浸暗罩、无左下文案层、无自动隐藏控件。
- 顶栏 z40+渐变底，卡片上边距 136px，OG 卡永不压频道文字；
  非首页频道行移出布局，内容顶距清顶栏，头像不被裁。
- 双击不缩放（双击=星标）；界面不可选、内容可选（钩子/简介/
  名字/详情/安装命令/主页简介）；手势分区：媒体双击星标+长按
  菜单，文字双击/长按选词，滑动不误选。
- 安全区 env(safe-area-inset-*) 全覆盖；100svh/dvh；横屏矮屏
  媒体限高、字阶收小。

### 液态玻璃（gentpan/liquidglass 定版）— superseded（2026-12-21 维护者定版抛弃，纯 CSS 表面，禁再引入；现行见 COMPONENTS v131/v140）
- 引擎 site/liquid-glass.js（MIT vendored）+ 接线 site/glass.js：
  自身像素 SVG 位移折射，Safari/Chrome/Firefox 全真折射，
  不靠 backdrop-filter:url。选型正本 LIQUID-GLASS.md。
- 只挂悬浮控件个位数透镜：顶栏钮、频道选中胶囊、当前卡侧轨、
  sheet 按钮/关闭钮；列表行禁用；滚动不掉帧。
- 参数克制：refraction 5–7、bezel .38、chroma .06、specular .55；
  边缘弯折、标签中心清晰。玻璃底色深 .84/浅 .90 保对比度。
- CSS 玻璃（blur+saturate）只作引擎失败兜底，不作主材质。

### 图标与用语（GitHub 化）
- star/starOutline/fork/share 直接用 GitHub Octicons 官方路径
  （primer/octicons MIT）；其余控件 24 网格 stroke 1.8 圆角端点，
  光学中心对齐，尺寸轨 25/顶栏 22/按钮 19/数据 15。
- 用语：星标（Star，不叫收藏）、复刻（Fork）、仓库、作品、
  获赞/关注/粉丝；爱心图标下线。术语表 COMPONENTS.md。
- 文案人话：钩子一句话说清干啥，过滤日期/奖项/Trending 吹嘘句，
  不省略号截断；官网/演示/文档/下载按实际性质标注，拿不准
  「项目主页」；不把快照池说成实时推荐。

### 自动翻译
- 系统中文默认英文简介/钩子/详情摘要直接译中文展示，无翻译
  按钮；设置开关+目标语言（跟随系统/中文/English）；译文旁
  小字「译文 · 原文」切回；失败静默回退原文。
- 零额度链：本地缓存 → 浏览器 Translator API（端侧）→
  MyMemory 免费接口（访客 IP 额度，只送公开简介文本）。
- README 按系统语言选版（中文版优先，没有标注原文）。

### 新手引导
- 首次一屏，苹果/GitHub 干净排版：居中字标、细线行、Octicons
  圆钮；讲清刷/星标/复刻/点头像+小词典；可跳过，只首次；
  信息层与设置可重看。

### 状态规范（空/错/限流/加载）
- 加载：同形骨架微光+呼吸字标，失败人话原因+重试。
- 空态：一句话+下一步动作，不空白。
- 错误/限流：一次性轻 toast 自动消失，不常驻、不占版面；
  内容区能显示多少显示多少（缓存/池子兜底），未知数字「—」
  不装 0；禁止常驻横幅。
- 登录三态 unknown→ready，未确认只显示「正在确认登录状态…」，
  永不误报「即将开放」；失败分因（state/token/secret/user/denied）
  人话+重试；pending 动作回跳只执行一次。

### 无障碍
- 正文对比 ≥4.5:1，次要 ≥5.5:1，玻璃控件最差背景 ≥9:1。
- 触控区主操作 ≥44px，胶囊 ≥42px；focus-visible 2px accent 环；
  aria-label/pressed/switch 齐全；reduced-motion 直达。
- 深浅色跟随系统+手动三档持久化；深色不是反色（提亮分层 vs
  阴影分层）。

### 多尺寸
- 手机单列+侧轨；平板竖屏列宽 620、作品双列；桌面左导航/
  居中 feed；大屏右栏热门作者；320 小屏与横屏无横向溢出。
- 作品 OG 手机单列一行一个完整 2:1，大屏双列仍完整不裁。

### 性能预算
- 首卡热启动 <700ms；滑动 60fps（中位帧 16.7ms）；CLS=0。
- feed.json ≤600KB；图片懒加载+预加载下 3 张+async 解码；
  动画只动 transform/opacity；backdrop blur 同屏 ≤3；
  玻璃透镜个位数；屏外卡 content-visibility。

### 零额度架构
- GitHub Actions 每小时抓池生成 feed.json（420 仓 enrich），
  浏览器本地排序洗牌个性化；搜索/主页/详情浏览器直连 GitHub
  （访客额度，限流缓存兜底）；Cloudflare 只托管静态+auth/
  star/fork/follow 薄接口；KV 清零。万级日活免费内。
- 登录 OAuth PKCE+state，令牌 AES-GCM 加密 httpOnly cookie，
  JS 不可读，不进日志/localStorage；最小 scope；可撤销。

### SEO / 分享
- OG/Twitter 卡齐全，og:image 永不带 ?v=；深链 /@username、
  ?repo= 直达；海报先预览（OG+钩子+二维码+字标）再分享/
  保存/复制链接；PWA manifest/图标/SW 离线兜底，API 不缓存。

### 安装与客户端
- 安装入口常驻信息层+设置，绝不自动弹（beforeinstallprompt
  捕获抑制）；网页加主屏幕优先，iOS/Android/微信内步骤图示。
- 原安卓套壳版已停止开发与分发（v444），下载页不再提供安装包；
  Android/iOS/macOS/Windows/HarmonyOS 原生客户端筹备中，
  上架前统一口径「筹备中，先用网页版」。

### 运营维护节奏
- 每次更新部署同批推送 GitHub 备份，失败明说；部署 cd site
  跑 deploy . 显式 --branch main，部署后回读首页/feed/auth/
  主页证明 Functions 在。
- 巡查：Actions 抓取健康（失败红叉邮件、坏池不覆盖旧池）、
  额度账（OPS.md）、登录全分支、逐页深浅截图审计。
- 新控件/组件/文案/圆角先登记 COMPONENTS.md 再用；偏离登记
  理由与日期；体系每版升版注明覆盖关系。

## v23 轮廓与光源（2026-12-21 维护者批圆角双层描边后定版）
全站圆角单源轮廓 + 左上统一光源，细则见 COMPONENTS.md「v23 圆角轮廓单源 + 光源规范」。守卫 tests/guards.mjs 含轮廓/光源/居中/封面边距断言，部署前必跑。

## iOS 27 液态玻璃体系（2026-12-21 定版，全站统一）— superseded（液态玻璃已抛弃；圆角/空间/光源/动效条目仍现行，材质以纯 CSS 表面为准）
- 材质：液态玻璃只用于浮动关键控件（顶栏钮/频道指示/侧轨圆），gentpan/liquidglass 真折射；列表/卡片/sheet 按钮用普通表面（--card/--card-2）保性能与轮廓干净。玻璃底色深 0.84/浅 0.90 保易读。
- 圆角：连续曲率 squircle 全站（corner-shape 优先、超椭圆 clip 兜底），令牌 xs8/sm12/md16/lg20/xl24/sheet28/pill；同心圆角外=内+间距；单源轮廓（见 COMPONENTS v23）。
- 空间：8pt 网格；页面边距封面 12、sheet 内容 20、分组卡行高 52、触控 ≥44；安全区 env(safe-area-inset-*) 全覆盖。
- 光源：左上统一（lightAngle -120 / --edge-hl 上亮左次下微影 / 投影正下方），深浅令牌各一套。
- 字体：系统字体两字重（600/750），字阶标题 21/17、正文 15-16、次要 13.5；tabular 数字。
- 动效：apple-motion 三弹簧（smooth 空间/snappy 按压指示/bouncy 星标），只动 transform/opacity，reduced-motion 降级。
- 设置/feed 同一套：分组卡连续曲率、发丝分隔线内缩、图标左对齐+右箭头、行高统一，不用整宽大胶囊。
- 背景：Apple Music 式媒体主色混色，@property 平滑过渡，深浅协调对比度达标。

## 内容区布局节奏系统（v37，2026-12-21 五尺寸定版）
同一组：封面 → 信息 → 操作区，整组垂直居中，剩余空间上下均分，
禁止顶对齐把空白堆底部（1440 曾底空白 259px、1920 达 394px）。
- 间距令牌：封面↔信息 20–24；信息行间 11–12；信息↔操作 16–20。
- 封面舞台：全尺寸 16:10（矮屏 ≤500 高回 2:1），媒体 contain
  完整展示不裁切，演示 GIF/视频 cover。
- 列宽阶梯：390 全宽-24 / 820 上限 680 / 1024 上限 620（实得
  412）/ 1280 上限 720 / 1600 上限 840 / 1900 上限 880。
- 操作区：手机/平板右侧竖轨锚底；桌面信息下横排四钮高 48。
- 信息层级：作者 15.5 → 标题 30–34 → 钩子 16–17 → 数据 14.5
  → 标签胶囊，桌面标题/钩子随列宽升一档。
- 左栏导航不挂快捷键符号（/ ? 已移除），快捷键只在引导与
  详情栏图例说明，功能保留。
- 量测验收（shot-v37.mjs）：五尺寸上下留白差 ≤2px（桌面）、
  间距逐项等于令牌、横向溢出 0、左栏 kbd 数 0。

## 内容区全部重构（v38，2026-12-21 维护者定版）
三方向研究：A 抖音沉浸全屏+左下文案（与既定版冲突、横图裁碎，弃）；
B GitHub Primer 卡片（熟悉但列表感、固定比例留空，弃）；
C Apple Music Now Playing（选）：媒体舞台弹性撑满可用高度，
作者/标题（只仓库名）/钩子/摘要/数据/标签信息栈锚底，
侧轨与信息栈同高不压媒体，平板宽列+操作行，桌面三栏不变。
顶栏箭头纯 chevron 无圆圈；摘要过滤链接/其他项目段；
验收：媒体顶≤顶栏+16、底留白≤24、横向溢出0、五尺寸截图审计。

## v39 媒体兜底与数据行（2026-12-21）
v38 截图自审计两真问题修复：①媒体舞台加载中/失败曾是空渐变
（卡级兜底被轮播 slide 不透明渐变盖住），改为每张 slide 自带
作者/项目名/钩子/语言排版兜底组，加载成功淡入替换、失败保槽
显示兜底；②数据行复刻图标与数字折行（.stat-fork 缺
inline-flex，block SVG 挤数字下行），改为全部数据项 inline-flex
单元同基线不折。验收：五尺寸量测数据行单行同基线、兜底态与
真实图态截图、守卫 111 条。
