# Gitflow 分支规范

> 本项目所有开发（包括 AI Agent 的每一次提交）必须严格遵守本规范。

## 1. 分支模型

| 分支 | 作用 | 规则 |
|------|------|------|
| `main` | 生产/交付分支，只保留可发布版本 | **禁止直接修改、提交、推送**；只能通过 `dev → main` 的 Pull Request 合并；禁止删除；禁止强推 |
| `dev` | 集成分支，最新开发成果 | 所有 `feature/*` 从 `dev` 拉出，完成后 `--no-ff` 合并回 `dev` |
| `feature/<name>` | 单个任务/功能开发分支 | 命名小写短横线，如 `feature/auth`、`feature/chat-stream`；完成后合回 `dev` 并删除 |

## 2. 标准流程

```bash
# 1) 从最新的 dev 拉出 feature 分支
git checkout dev
git pull origin dev
git checkout -b feature/<name>

# 2) 在 feature 分支开发并提交（Conventional Commits）
git add .
git commit -m "feat(<scope>): <简述>"

# 3) 合并回 dev（保留分支历史）
git checkout dev
git merge --no-ff feature/<name> -m "merge: feature/<name> into dev"
git push origin dev

# 4) 可选：删除已合并的 feature 分支
git branch -d feature/<name>
```

## 3. 发布（合并到 main）

功能开发完毕、`dev` 验证通过后：

1. `git push origin dev`
2. 在 GitHub 上新建 Pull Request：`dev → main`
3. 填写标题与说明，等待检查通过后 Merge（使用 Merge commit，保留完整历史）
4. `main` 只通过该 PR 前进，任何人在本地都不得向 `main` 提交或推送

## 4. 提交信息规范（Conventional Commits）

| 前缀 | 含义 | 示例 |
|------|------|------|
| `feat` | 新功能 | `feat(auth): add register and login endpoints` |
| `fix` | 缺陷修复 | `fix(chat): handle stream abort` |
| `docs` | 文档 | `docs: add design spec and plan` |
| `chore` | 构建/配置 | `chore(docker): add compose file` |
| `refactor` | 重构 | `refactor(api): extract auth dependency` |
| `test` | 测试 | `test(auth): add login tests` |

格式：`<type>(<scope>): <subject>`，subject 使用祈使句、不超过 72 字符。

## 5. 本地防护（Agent 必须遵守）

仓库启用版本化的 Git hooks（`core.hooksPath=.githooks`）：

- `.githooks/pre-commit`：在 `main` 分支上提交时直接拒绝。
- `.githooks/pre-push`：向远程 `main` 推送时直接拒绝。

```bash
git config core.hooksPath .githooks
```

## 6. 远程分支保护（GitHub）

`main` 分支保护规则（Settings → Branches → Add branch protection rule）：

- [x] Require a pull request before merging
- [x] Require approvals（可选，1 人时关闭）
- [x] Block force pushes
- [x] Restrict deletions
- [x] Do not allow bypassing the above settings（如可用）
- [x] 禁止直接 push（由 "Require a pull request" 强制）

## 7. 红线（Anti-goals）

- ❌ 不在 `main` 上直接 `git commit` / `git push`
- ❌ 不从 `main` 拉 feature 分支（必须从 `dev` 拉）
- ❌ 不在 `feature/*` 上直接合并其他 `feature/*`
- ❌ 不 force push 任何共享分支
- ❌ 不提交 `.env`、密钥、`node_modules`、`.venv`
