# gitgit 网页版与公共数据

网页版永久免费。本仓维护 site/、Web 计算核心、公开推荐数据、网页测试与用户文档。独立客户端、商业服务、会员支付和打包流程在非公开仓库开发。公开讨论限用户可见的问题、复现步骤和经验证的发布状态。

## 推荐数据 v1

公开仓 feed.yml 在每小时 07、22、37、52 分钟尝试更新 site/feed.json。调度可能延迟，客户端以 generated_at 判断新旧。feed-patrol.yml 负责巡检。各端读取同一份快照，用户刷新不触发全局重建。

1. 匿名读取 https://gitgit.songsong.win/feed.json 。失败可回退到 https://gitgit.pages.dev/feed.json 和 https://raw.githubusercontent.com/songoao25/gitgit/main/site/feed.json 。不得向静态源附加 GitHub 令牌。
2. 检查 schema_version 为 1、generated_at 时间有效、items 非空且项目有合法的 full_name。忽略未知字段。无效响应和过旧快照不覆盖有效缓存。多次刷新合并请求。
3. 兼容变更只增加可选字段。破坏性变更另开版本，在各端验证兼容后再停用旧版本。发布前运行 node scripts/check-feed-pool.mjs。

## 提交与发布

从公开 main 新建分支。提交前检查 git remote -v 和 git diff --cached --name-only，暂存后执行 node tests/public-boundary.mjs。历史分支只移植已审查的网页改动。CI 只能在推送后发现违规路径，不能撤回已公开内容。公开下载页只链接验证过的正式产物，未完成的候选不得标为已发布。发布记录注明版本、可用范围和验证结果。
