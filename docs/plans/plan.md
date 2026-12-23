# DeepSeek Chat 开发计划（Plan）

> 版本：v1.0 ｜ 日期：2026-12-23 ｜ 配套规格：`docs/specs/design.md`

## 1. 总体策略

- 先完成基建（项目初始化 → 文档 → Gitflow → 远程仓库与分支保护 → Dockerfile → Compose → 部署验证），再按功能拆分 `feature/*` 分支逐个实现。
- 严格遵守 Gitflow：
  - `main`：只接受 PR 合并，禁止直接提交/推送；
  - `dev`：集成分支，所有 `feature/*` 从 `dev` 拉出、完成后 `--no-ff` 合回 `dev`；
  - `feature/<name>`：每个任务一个分支。
- 每个任务完成标准：功能可演示 + 无报错 + 提交信息规范（Conventional Commits）。
- 全部功能完成后：`dev` 推送远程 → 提交 PR（`dev` → `main`）→ 合并。

## 2. 阶段一：基建（对应开发规范 50 分）

| # | 任务 | 分支 | 产出 | 验证 |
|---|------|------|------|------|
| 1 | 项目初始化与配置 | `feature/project-init` | `frontend/`（Vite+React+TS）、`backend/`（FastAPI+SQLAlchemy+PyMySQL）、`.env.example`、`.gitignore`、README | 前端 build 通过；`/api/health` 返回 `{"status":"ok","db":"ok"}` |
| 2 | 规格设计 + 计划文档 | `feature/project-init` | `docs/specs/design.md`、`docs/plans/plan.md` | 文档覆盖全部评分项 |
| 3 | Gitflow 规范 | `feature/project-init` | `docs/gitflow.md`、本地 hook 禁止直接提交 main | `git branch` 含 main/dev/feature；hook 拦截测试 |
| 4 | 远程仓库 + 分支保护 | — | GitHub 仓库 `Ymy80/ZK`；main 保护规则 | 直接 push main 被拒绝；PR 合并成功 |
| 5 | Dockerfile ×2 | `feature/docker` | `frontend/Dockerfile`、`backend/Dockerfile`、`.dockerignore` | `docker build` 成功 |
| 6 | Docker Compose | `feature/docker` | `docker-compose.yml`（frontend / backend / mysql） | `docker compose config` 通过 |
| 7 | 容器化部署验证 | `feature/docker` | README 部署说明 | 三容器 healthy，页面与 `/docs` 可访问 |

## 3. 阶段二：业务功能（对应开发任务 50 分）

| # | 功能 | 分支 | 后端 | 前端 | 分值 |
|---|------|------|------|------|------|
| 8 | 数据库模型与初始化 | `feature/auth` | `User` / `Conversation` / `Message` ORM，启动自动建表 | — | — |
| 9 | 登录、注册 | `feature/auth` | `/api/auth/register`、`/api/auth/login`、`/api/auth/me`，JWT + bcrypt | 登录/注册页、AuthContext、路由守卫、退出 | 10 |
| 10 | 会话管理 | `feature/sessions` | 会话 CRUD 接口（按用户隔离） | 侧边栏列表、新建、重命名、删除 | 5 |
| 11 | SSE 流式对话 + Markdown 流式渲染 | `feature/chat-stream` | `/api/chat/stream` SSE，模拟/真实双模式 | 聊天页、流式解析、react-markdown 增量渲染、代码高亮 | 5 |
| 12 | 深度思考 | `feature/deep-thinking` | `deep_thinking` 开关、`reasoning` 事件、`reasoning_content` 入库 | 开关按钮、可折叠思考面板、耗时显示 | 10 |
| 13 | 联网搜索 | `feature/web-search` | 搜索服务（模拟/可配置真实 API）、`search` 事件、结果注入上下文 | 开关按钮、搜索结果卡片、引用展示 | 10 |
| 14 | 模型切换 | `feature/model-switch` | `/api/models`、`model` 参数路由（flash / v4 Pro） | 模型下拉选择器、localStorage 记忆 | 5 |
| 15 | 联调与体验优化 | `feature/polish` | 错误处理、边界校验 | 样式打磨、空状态、加载/错误提示、无 bug 检查 | 5 |

## 4. 提交与合并流程（每个 feature 分支）

```bash
git checkout dev && git pull origin dev
git checkout -b feature/<name>
# ... 开发 ...
git add . && git commit -m "feat(<scope>): <描述>"
git checkout dev
git merge --no-ff feature/<name>
git push origin dev
```

功能全部完成后：

```bash
git push origin dev
# 在 GitHub 上提交 PR：dev → main，标题 "release: DeepSeek Chat v1.0"，合并
```

## 5. 风险与应对

| 风险 | 应对 |
|------|------|
| 无 DeepSeek API Key | 后端内置模拟 SSE 模式，演示效果完整；有 Key 时自动切换真实接口 |
| GitHub 分支保护在私有仓库收费 | 仓库设为 Public |
| 容器间 MySQL 启动慢导致后端报错 | compose 配置 mysql healthcheck + backend `depends_on: condition: service_healthy` |
| Windows 下换行/编码问题 | 统一 UTF-8，`.gitattributes` 可选 |
| 流式中断/并发 | 流结束后统一入库；前端异常时显示错误并恢复输入框 |
