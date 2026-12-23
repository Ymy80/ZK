# DeepSeek Chat

Vibe coding 项目：DeepSeek 风格聊天页面。

- 前端：React 18+ / Vite / TypeScript（`frontend/`）
- 后端：FastAPI / SQLAlchemy / PyMySQL（`backend/`）
- 数据库：MySQL 8（Docker 容器）

## 目录结构

```
deepseek-chat/
├── frontend/            # React + Vite + TS（含 Dockerfile / nginx.conf）
├── backend/             # FastAPI + SQLAlchemy（含 Dockerfile）
│   └── app/
│       ├── api/         # 路由
│       ├── core/        # 配置、数据库
│       ├── models/      # ORM 模型
│       ├── schemas/     # Pydantic 模型
│       └── services/    # 业务逻辑
├── docs/
│   ├── specs/           # 规格设计文档
│   └── plans/           # 计划文档
├── docker-compose.yml   # frontend + backend + mysql
├── .env.example
└── README.md
```

## 本地开发

```bash
# 1. 数据库（需要 Docker Desktop 已启动）
docker compose up -d mysql

# 2. 后端
cd backend
python -m venv .venv
.venv/Scripts/activate        # Windows Git Bash
pip install -r requirements.txt
cp .env.example .env          # 首次需要
uvicorn app.main:app --reload --port 8000

# 3. 前端
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

健康检查：<http://localhost:8000/api/health> 应返回 `{"status":"ok","db":"ok"}`。

## Docker 一键部署

需要本机已安装并启动 Docker Desktop。

```bash
# 可选：真实 DeepSeek Key（不设则走后端内置 mock）
# PowerShell: $env:DEEPSEEK_API_KEY="sk-..."

docker compose up -d --build
```

| 服务 | 容器名 | 端口 | 说明 |
|------|--------|------|------|
| frontend | `deepseek-frontend` | http://localhost:8080 | Nginx 静态页 + `/api` 反代 |
| backend | `deepseek-backend` | http://localhost:8000 | FastAPI，`/docs` 可用 |
| mysql | `deepseek-mysql` | `3306` | MySQL 8，库名 `deepseek_chat` |

常用检查：

```bash
docker compose ps
docker compose logs -f backend
curl http://localhost:8000/api/health
# 浏览器打开 http://localhost:8080 与 http://localhost:8000/docs
```

停止并清理：

```bash
docker compose down
# 连同数据卷一起删：docker compose down -v
```

## 文档

- 规格设计：[docs/specs/design.md](docs/specs/design.md)
- 开发计划：[docs/plans/plan.md](docs/plans/plan.md)
- Gitflow 规范：[docs/gitflow.md](docs/gitflow.md)
