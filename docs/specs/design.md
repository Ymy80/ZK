# DeepSeek Chat 规格设计文档（Spec）

> 版本：v1.0 ｜ 日期：2026-12-23 ｜ 产出方式：vibe coding（需求 → 设计 → 计划 → 实现）

## 1. 项目背景与目标

构建一套 **DeepSeek 风格聊天页面**：用户注册登录后，可以创建多个会话，与模型进行 SSE 流式对话，支持 Markdown 流式渲染、深度思考、联网搜索以及 flash / v4 Pro 模型手动切换。

### 1.1 评分目标映射

| 评分项 | 分值 | 设计落点 |
|--------|------|----------|
| 前后端项目初始化与配置（React / FastAPI / MySQL） | 5 | `frontend/`、`backend/`、MySQL 8 容器 |
| 规格设计文件、计划文档 | 5 | 本文件 + `docs/plans/plan.md` |
| Gitflow 规范（main / dev / feature/*） | 10 | `docs/gitflow.md` + 本地 hook + 分支记录 |
| 推送 dev、提交 PR 合并 main | 10 | GitHub PR（dev → main） |
| 远程 main 分支保护（禁删、禁直推、必须 PR） | 5 | GitHub Branch protection rules |
| Docker 容器化部署 | 5 | `docker compose up -d --build` |
| 前后端 Dockerfile | 5 | `frontend/Dockerfile`、`backend/Dockerfile` |
| Docker Compose 三容器编排 | 5 | `docker-compose.yml`（frontend / backend / mysql） |
| 登录、注册 | 10 | JWT + bcrypt，`/api/auth/*` |
| Markdown 流式渲染 | 5 | SSE `content` 事件 + `react-markdown` 增量渲染 |
| 深度思考 | 10 | 深度思考开关 → SSE `reasoning` 事件 → 可折叠思考过程 |
| 联网搜索 | 10 | 联网搜索开关 → 检索结果卡片 + 注入上下文 |
| 会话管理 | 5 | 会话列表、新建、删除、重命名 |
| 模型切换 | 5 | flash / v4 Pro 切换，请求携带 model 参数 |

## 2. 功能需求

### 2.1 用户认证
- 注册：用户名（3–32 位）+ 密码（6–64 位），密码使用 bcrypt 哈希存储。
- 登录：校验用户名密码，签发 JWT（HS256，默认 7 天有效）。
- 前端保存 token，请求头 `Authorization: Bearer <token>`；未登录访问聊天页重定向到登录页。
- 支持退出登录。

### 2.2 会话管理
- 侧边栏展示当前用户的会话列表（按最近更新时间倒序）。
- 新建会话：创建空会话并切换过去；发送首条消息时若标题为空，自动用消息前 30 字生成标题。
- 重命名会话：侧边栏内联编辑或弹窗，PATCH 接口保存。
- 删除会话：二次确认后删除会话及其全部消息。
- 会话只能被所属用户访问（越权返回 404）。

### 2.3 流式对话（SSE）
- 用户发送消息 → 后端保存用户消息 → 创建助手消息占位 → 以 `text/event-stream` 流式返回。
- SSE 事件格式（每行 `data: {json}\n\n`）：

| event | 数据 | 说明 |
|-------|------|------|
| `meta` | `{conversation_id, message_id, model}` | 流开始，返回消息 id |
| `reasoning` | `{delta}` | 深度思考内容增量 |
| `search` | `{results: [{title, url, snippet}]}` | 联网搜索结果 |
| `content` | `{delta}` | 正式回答增量（Markdown 文本） |
| `done` | `{message_id, usage?}` | 流结束 |
| `error` | `{message}` | 出错信息 |

- 后端在流结束后把完整内容（含 reasoning）写入数据库。
- 前端使用 `fetch` + `ReadableStream` 解析 SSE（便于携带 Authorization 头与 POST body）。

### 2.4 深度思考
- 输入区提供「深度思考」开关，开启后请求带 `deep_thinking: true`。
- 模型回答前先输出思考过程（SSE `reasoning` 事件），前端以折叠面板实时展示「已深度思考（X 秒）」。
- 真实模式：调用 DeepSeek Reasoner 模型的 `reasoning_content`；模拟模式：生成本地思考步骤流。
- 思考过程与正式回答分别保存（`messages.reasoning_content`）。

### 2.5 联网搜索
- 输入区提供「联网搜索」开关，开启后请求带 `web_search: true`。
- 后端先执行搜索服务：
  - 真实模式：配置搜索 API（如 Tavily / Serper）时调用；未配置时使用内置模拟检索；
  - 模拟模式：根据用户问题返回结构化的模拟检索结果。
- SSE `search` 事件把搜索结果推给前端展示（标题、链接、摘要）。
- 搜索结果作为上下文拼入发给模型的提示词，回答中体现引用。

### 2.6 模型切换
- 模型列表接口 `GET /api/models` 返回：
  - `deepseek-flash`（显示名：DeepSeek Flash）
  - `deepseek-v4-pro`（显示名：DeepSeek V4 Pro）
- 前端输入区下拉框手动切换，当前选择持久化到 `localStorage`。
- 请求携带 `model` 字段；后端校验后路由到对应上游模型或模拟引擎。

### 2.7 Markdown 流式渲染
- 助手回答使用 `react-markdown` + `remark-gfm` 渲染，支持标题、列表、表格、代码块、引用、链接。
- 代码块使用 `rehype-highlight` 语法高亮，带语言标签与复制按钮。
- 流式过程中每收到一个 `content` 增量即重新渲染，末尾显示光标动画。

## 3. 技术架构

```
┌────────────────────────────┐
│   Browser (React + Vite)   │
│   nginx :80 (容器内)        │
└─────────────┬──────────────┘
              │ /api/* 反向代理
┌─────────────▼──────────────┐
│   FastAPI + Uvicorn :8000  │
│   /api/auth /api/chat ...  │
└──────┬───────────────┬─────┘
       │ SQLAlchemy    │ HTTPS (可选)
┌──────▼──────┐  ┌─────▼──────────────┐
│  MySQL 8    │  │ DeepSeek API / Mock │
└─────────────┘  └────────────────────┘
```

### 3.1 前端技术栈
- React 19 + TypeScript + Vite 8
- React Router（登录页 / 聊天页）
- react-markdown + remark-gfm + rehype-highlight
- 原生 CSS（DeepSeek 风格：左侧会话栏 + 主聊天区 + 底部输入框）
- 状态管理：React Context / hooks（AuthContext）

### 3.2 后端技术栈
- FastAPI + Uvicorn
- SQLAlchemy 2.x + PyMySQL
- Pydantic v2 / pydantic-settings
- PyJWT + bcrypt
- httpx（调用 DeepSeek 上游）
- SSE：`StreamingResponse`（`text/event-stream`）

### 3.3 数据库设计（MySQL 8，utf8mb4）

**users**

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO_INCREMENT | 用户 ID |
| username | VARCHAR(32) UNIQUE NOT NULL | 用户名 |
| password_hash | VARCHAR(255) NOT NULL | bcrypt 哈希 |
| created_at | DATETIME DEFAULT NOW | 创建时间 |

**conversations**

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO_INCREMENT | 会话 ID |
| user_id | BIGINT FK→users.id, INDEX | 所属用户 |
| title | VARCHAR(100) NOT NULL DEFAULT '新对话' | 会话标题 |
| model | VARCHAR(32) DEFAULT 'deepseek-flash' | 最近使用的模型 |
| created_at | DATETIME | 创建时间 |
| updated_at | DATETIME | 最近更新时间 |

**messages**

| 字段 | 类型 | 说明 |
|------|------|------|
| id | BIGINT PK AUTO_INCREMENT | 消息 ID |
| conversation_id | BIGINT FK→conversations.id, INDEX | 所属会话 |
| role | VARCHAR(16) | `user` / `assistant` |
| content | MEDIUMTEXT | 消息正文（Markdown） |
| reasoning_content | MEDIUMTEXT NULL | 深度思考内容 |
| model | VARCHAR(32) NULL | 生成该消息的模型 |
| web_search | TINYINT(1) DEFAULT 0 | 是否开启联网搜索 |
| created_at | DATETIME | 创建时间 |

### 3.4 REST API

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| GET | `/api/health` | 健康检查（含 MySQL） | 否 |
| POST | `/api/auth/register` | 注册 `{username, password}` → `{access_token, token_type, user}` | 否 |
| POST | `/api/auth/login` | 登录 → 同上 | 否 |
| GET | `/api/auth/me` | 当前用户信息 | 是 |
| GET | `/api/models` | 模型列表 | 是 |
| GET | `/api/conversations` | 会话列表 | 是 |
| POST | `/api/conversations` | 新建会话 `{title?}` | 是 |
| PATCH | `/api/conversations/{id}` | 重命名 `{title}` | 是 |
| DELETE | `/api/conversations/{id}` | 删除会话 | 是 |
| GET | `/api/conversations/{id}/messages` | 会话消息列表 | 是 |
| POST | `/api/chat/stream` | SSE 流式对话 `{conversation_id, content, model, deep_thinking, web_search}` | 是 |

统一错误格式：`{"detail": "错误信息"}`，HTTP 400/401/404/422/500。

### 3.5 模拟模式（无 API Key 时）
- `DEEPSEEK_API_KEY` 为空时自动进入模拟模式：
  - 根据用户问题与开关生成合理的 Markdown 回答（含代码块、列表等，便于演示流式渲染）；
  - 开启深度思考时先流式输出思考过程；
  - 开启联网搜索时先返回模拟检索结果并在回答中引用；
  - 按模型区分语气/速度（flash 快、v4 Pro 慢而详细）。
- 有 Key 时走真实 DeepSeek OpenAI 兼容接口（`/chat/completions`，`stream: true`）。

## 4. 非功能需求与约束

- 所有敏感配置放 `.env`（不入库），提供 `.env.example`。
- 密码永不明文存储或返回；JWT 密钥可配置。
- 跨域：开发态 Vite 代理 `/api`，容器内 nginx 代理 `/api` 到 backend。
- 容器：前端 nginx:alpine，后端 python:3.12-slim，数据库 mysql:8.4；数据库数据用 named volume 持久化；backend 等 mysql healthy 后启动。
- 无报错、无 bug：所有接口有明确校验与错误处理，前端有加载/错误提示。

## 5. 验收标准

1. `docker compose up -d --build` 后三个容器均为 healthy/running，`http://localhost:8080` 可打开页面，`/docs` 可访问。
2. 注册 → 自动登录 → 刷新保持登录；错误密码/重复用户名有提示。
3. 新建会话、发送消息，回答逐字流式输出且 Markdown（标题、列表、代码块、表格）正确渲染。
4. 开启深度思考：先显示思考过程折叠面板，再显示正式回答。
5. 开启联网搜索：先显示搜索结果卡片，回答引用搜索结果。
6. 会话可重命名、删除、切换，刷新后历史消息保留。
7. 切换 flash / v4 Pro 后请求使用对应模型并体现在回答中。
