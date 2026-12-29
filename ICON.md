# gitgit 品牌与图标体系（v442 定版，维护者拍板）

> **软件图标 = git**：默认**黑底 + 白衬线 git**，所有尺寸统一
> （favicon / PWA / iOS 主屏幕 / 安卓 APK / DSH 插件入口 / 下载页 /
> 分享卡二维码徽标 / 爱猹收商品图）。
> **白底黑字只用于深色背景**（如深色浏览器栏的 favicon 自适应），
> 不是默认版，不得在浅色或中性背景上使用。
> 旧蓝紫渐变图标已删除，全站不得再出现。
> **品牌文字 = gitgit**：站内顶栏、关于、引导、分享海报、插件内
> 只用衬线体 gitgit 文字，无底色块。两者不要混用、不要互换。

## 字体（品牌文字与图标同源）
- 字体栈：ui-serif, "New York", Georgia, "Songti SC", serif
- 字重 800，全小写，字距约 −2%，基线对齐，g 下伸部完整不裁切

## 颜色
- 默认：底 #000000，字 #ffffff
- 深色背景专用：底 #ffffff，字 #000000
- 不使用任何彩色渐变作图标底

## 图标规格
- 源：`site/favicon.svg`（默认黑底白 git；`prefers-color-scheme: dark`
  时切白底黑 git；圆角透明角已烘焙，容器勿再套方形遮罩）
- 位图：icon-192/512、logo.png、icon-180、apple-touch-icon（全幅黑底）、
  icon-maskable-512（全幅黑底，字在安全区）、favicon.ico（16/32/48，
  黑底白 git，透明圆角）、og.png（黑底白 gitgit 全字，品牌面）
- manifest 的 theme/background 为 #000000，图标版本键与站内版本一致
- 下载页图标与 manifest 同版本键，不留旧缓存版
- 二维码中心徽标同默认图标（黑底白 git，≤13% 码宽，ECC M）
- 爱猹收等外部商品图用 `site/logo.png`（黑底白 git），不另制彩色版
- 小尺寸 16/20/32px 仍用 git，不用单 g、不用 gitgit 全字

## 禁区
旧蓝紫渐变、单字母 g 作图标、gitgit 全字塞进小图标、白底版作默认、
改品牌色、拉伸变形、描边阴影、Octocat 作品牌、直角容器裁切。

## 验收
16px 可辨识；圆/squircle/圆角方遮罩无白角无裁字；光学中心 Δ≤1px；
守卫 `tests/icon-assets.mjs` 断言默认黑底、深色才白底、全站无旧蓝紫色值。
