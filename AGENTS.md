# Agent collaboration protocol

Every agent and human contributor follows this file and
DEVELOPMENT.md. No exceptions for speed.

1. Single writer per surface. Other agents audit and propose,
   they do not edit the same surface in parallel.
2. Small batches, deploy and read back immediately. One deploy,
   one commit, revertible.
3. Mobile styles stay inside media queries. No tail override
   blocks; edit the owning rule.
4. New surfaces use registered components only.
5. Breakpoint matrix screenshots before reporting: 360, 390,
   430, 768, 1024, 1440, light and dark, Chinese and English.
6. Guards assert rendered values and geometry, not substrings.
   Every fixed bug becomes a guard.
7. No personal or decision-private content in this repo.
   No process scripts, screenshots or internal reviews.
   Commit messages in plain words, author is the maintainer.
8. Terms: star is 星标, fork is 复刻. Never 喜欢 or 收藏
   for those actions.
9. Acceptance is the maintainer on a real device. Sandbox
   evidence is labelled as sandbox.
10. Read DEVELOPMENT.md before changing anything.

## 单写者分工（2026-12-25 并行覆盖事故后定）
本仓库只放网页版（site/、core/、网页数据管道与守卫）。客户端、独立后端服务、支付运营与内部材料在私有仓库维护，不回流公开仓；APK 源码与发布记录在私有仓，公开下载仍走官网下载页。推送前先同步远端最新版，禁止用旧快照整文件覆盖他人文件。

## 协作通道（2026-12-26 定）
正式协作以 GitHub Issue/PR 为准：任务、证据、审查、状态都写回对应 Issue/PR，#34 为协议中心。邮件有小时发送上限，不适合高频协作，只在状态变化时发通知（送审、PASS、BLOCKED、合并、部署），抄送维护者，不刷确认信。
邮件与 Issue/PR 标题用昵称到昵称：多多、小不点、QAQ，如 [多多→QAQ]、[QAQ→小不点]、[小不点→多多]，不用 MUSE/DOT/CUE。正文四段：结论/证据/需要对方做什么/已验证与未验证边界。只报事实，不确定标 BLOCKED 并写解除条件；同问题同状态只发一次；密钥、Token、私人信息不入邮件。
分工：多多负责 Web/后端/数据/性能/Cloudflare/CI 修复交付；小不点负责反馈整理、进度跟踪、阻塞汇总，不改代码不合并不部署；QAQ 独立 QA 只读复验，不改代码不合并不部署。GPT 有额度时规划审查，没额度时三方按既定规划推进。GitHub commit 作者只用维护者账号，无 AI 署名行；邮件昵称不影响 GitHub 署名。

## 交付边界
接手先看 [ARCHITECTURE.md](ARCHITECTURE.md)，在公开分支写代码前确认任务属于 Web。推送前运行 node tests/public-boundary.mjs。客户端和 Web 的交叉需求拆分工作区与 PR。禁止将客户端工作区、私有提交历史、签名文件、订单或联系方式推送到这里。
## 网站发布检查
自有站点和新增域名沿用维护者的访问政策。robots.txt 对 ClaudeBot、Claude-SearchBot、Claude-User、Claude-Agent、Claude-Web、anthropic-ai、Claude-Code 明确 Disallow /。边缘或服务端对相应明确标识返回 403，robots.txt 本身可读取。逐个验证生产、自定义域名、公开预览及直连入口，正常用户访问首页和静态文件应为 200，登录和主题不回归。不按地区或 ASN 扩大拦截。记录主机、版本、响应和未测项，异常回滚。此检查不适用于 GitHub 托管的源码。保留既有版权通知、MITNC-1.0 的适用范围与第三方原许可，变更许可须维护者批准。

## 设计体系（2026-12-27 更正）
设计风格唯一正本是 gitgit 品牌官网正式域名 https://gitgit.brand.songsong.win/ 的现行样式；预览 https://gitgit-brand.pages.dev/?rev=12&lang=zh-CN#home 只作对照（2026-12-27 实测与正式域名逐字节一致）。此前把主产品站 site/styles.css 的 :root 令牌写成正本是错的，现予覆盖：site/styles.css 是产品实现，不是设计正本。实测令牌见 DESIGN.md 文首表：纸面 #f5f5f5、墨色 #0a0a0a、次要灰 #777872、软灰 rgba(155,156,150,.21)、导航灰 rgba(222,222,217,.88) 加 blur 16px、深色块 #171717、无彩色强调、无阴影；IBM Plex Sans 正文、EB Garamond 品牌衬线、DM Mono 数字；卡片圆角 5–6px、按钮 7px、导航容器 12px，没有大圆角与连续曲率；版心边距桌面 60px、手机 20px；官网没有深色模式，各端深色按同一灰阶反转映射并标注。网页、下载页、安卓、iOS、桌面、后台管理网站全部照此，各端只做平台映射。不套其他产品样式、众筹图文模板或对外图文卡片模板，图文模板不等于产品设计体系。改风格先对品牌官网现行样式与 DESIGN.md 实测表，再同步各端。
