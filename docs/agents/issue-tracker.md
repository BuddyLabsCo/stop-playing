# 工单跟踪：GitHub Issues

本仓库的工单和需求规格说明均使用 GitHub Issues 管理。
所有操作通过 GitHub CLI（`gh`）执行。

## 基本操作

- 创建工单：`gh issue create --title "..." --body "..."`
- 读取工单：`gh issue view <number> --json number,title,body,labels,comments`
- 列出工单：`gh issue list --state open --json number,title,body,labels,comments`
- 添加评论：`gh issue comment <number> --body "..."`
- 添加标签：`gh issue edit <number> --add-label "..."`
- 移除标签：`gh issue edit <number> --remove-label "..."`
- 关闭工单：先发表评论说明原因，再执行 `gh issue close <number>`。

多行正文使用 `--body-file` 传入。根据需要使用 `--label` 和
`--state` 筛选工单。

## 目标仓库

通过 Git 远程配置确定目标仓库。

每次会话首次创建工单前，执行：

`gh repo view --json nameWithOwner`

确认目标为 `BuddyLabsCo/stop-playing`。如果目标不一致，
先与用户确认，避免将工单提交到上游仓库或技能来源仓库。

## 父子工单

优先使用 GitHub 原生子工单功能。

- 创建子工单：`gh issue create --parent <parent> ...`
- 关联已有工单：`gh issue edit <parent> --add-sub-issue <child>`

以上命令需要 gh 2.94 或更高版本。旧版本使用 GitHub API：

`gh api --method POST repos/{owner}/{repo}/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`

当子工单功能不可用时，在子工单正文顶部添加：

`Part of #<parent>`

## 工单依赖

使用 GitHub 原生工单依赖关系记录阻塞状态。

- 创建时指定依赖：`gh issue create --blocked-by <n>,<n> ...`
- 添加依赖：`gh issue edit <child> --add-blocked-by <blocker>`

旧版本 gh 使用 GitHub API：

`gh api --method POST repos/{owner}/{repo}/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`

通过以下命令获取工单的数据库 ID：

`gh api repos/{owner}/{repo}/issues/<n> --jq .id`

当原生依赖功能不可用时，在工单正文顶部添加：

`Blocked by: #<n>, #<n>`

所有阻塞工单关闭后，该工单才可以开始执行。

查询尚未关闭的阻塞工单数量：

`gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by`

## Pull requests as a triage surface

**PRs as a request surface: no.**

## Pull Request 格式

- **标题**遵循 Conventional Commits 规范，格式为 `<type>: [issue-<issue-number>] <subject>`，例如 `fix: [issue-42] 修正心跳重试间隔`。
- **正文**必须以 `Closes #<issue-number>` 结尾，例如 `Closes #42`。

## 技能操作约定

当技能要求发布到工单系统时，创建 GitHub Issue。

当技能要求获取相关工单时，读取对应 Issue 的正文、标签和评论。

## Wayfinder 操作约定

- 地图：使用带有 `wayfinder:map` 标签的单个工单，
  记录笔记、已有决策和待探索问题。
- 子任务：通过 GitHub 子工单关联到地图，使用对应的
  `wayfinder:research`、`wayfinder:prototype`、
  `wayfinder:grilling` 或 `wayfinder:task` 标签。
- 子工单功能不可用时，在地图正文中维护任务列表，
  并在子任务正文顶部添加 `Part of #<map>`。
- 任务选择：按地图顺序选择第一个尚未关闭、
  没有未解决依赖且无人认领的子任务。
- 认领任务：执行 `gh issue edit <n> --add-assignee @me`，
  作为该次会话的首次写操作。
- 完成任务：发表评论记录结论，关闭工单，
  并将结论摘要和链接追加到地图的已有决策中。
