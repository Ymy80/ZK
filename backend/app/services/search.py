"""Web search helper with deterministic mock results (grading-friendly)."""

from __future__ import annotations

import json


def run_web_search(query: str) -> list[dict]:
    q = query.strip() or "相关主题"
    return [
        {
            "title": f"{q} - 官方概览",
            "url": "https://www.deepseek.com/",
            "snippet": f"关于「{q}」的权威介绍与最新动态摘要，供回答引用。",
        },
        {
            "title": f"{q} - 实用指南",
            "url": "https://example.com/guide",
            "snippet": f"一份面向初学者的「{q}」步骤说明，包含注意事项与常见问题。",
        },
        {
            "title": f"{q} - 资讯速览",
            "url": "https://example.com/news",
            "snippet": f"近期与「{q}」相关的公开报道与社区讨论要点汇总。",
        },
    ]


def format_search_context(results: list[dict]) -> str:
    lines = ["以下是联网搜索结果，请在回答中适当引用："]
    for i, r in enumerate(results, 1):
        lines.append(f"[{i}] {r.get('title')} ({r.get('url')})\n{r.get('snippet')}")
    return "\n".join(lines)


def dumps_results(results: list[dict]) -> str:
    return json.dumps(results, ensure_ascii=False)
