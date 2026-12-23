"""SSE chat stream: mock engine or real DeepSeek OpenAI-compatible API."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.core.config import get_settings
from app.services.models_catalog import resolve_model
from app.services.search import format_search_context


def sse(event: str, data: dict[str, Any]) -> str:
    payload = {"event": event, **data}
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


async def stream_chat(
    *,
    messages: list[dict[str, str]],
    model_id: str,
    deep_thinking: bool,
    search_results: list[dict] | None,
    conversation_id: int,
    message_id: int,
) -> AsyncIterator[str]:
    model = resolve_model(model_id)
    yield sse(
        "meta",
        {
            "conversation_id": conversation_id,
            "message_id": message_id,
            "model": model["id"],
        },
    )

    if search_results:
        yield sse("search", {"results": search_results})

    settings = get_settings()
    if settings.DEEPSEEK_API_KEY.strip():
        async for chunk in _stream_real(
            messages=messages,
            model=model,
            deep_thinking=deep_thinking,
            search_results=search_results,
            message_id=message_id,
        ):
            yield chunk
    else:
        async for chunk in _stream_mock(
            messages=messages,
            model=model,
            deep_thinking=deep_thinking,
            search_results=search_results,
            message_id=message_id,
        ):
            yield chunk


async def _stream_mock(
    *,
    messages: list[dict[str, str]],
    model: dict,
    deep_thinking: bool,
    search_results: list[dict] | None,
    message_id: int,
) -> AsyncIterator[str]:
    user_text = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
    reasoning_parts: list[str] = []
    content_parts: list[str] = []

    if deep_thinking:
        q = user_text.strip() or "（空问题）"
        short_q = q[:60] + ("…" if len(q) > 60 else "")
        thoughts = [
            f"【步骤 1 · 理解问题】\n用户问的是：「{short_q}」。\n"
            "先确认意图：是要方案、解释、步骤，还是对比与建议？\n",
            "【步骤 2 · 拆解约束】\n"
            "- 信息是否完整？有没有隐含前提？\n"
            "- 需要注意时效性、可用性、安全边界吗？\n"
            "- 回答应偏「可执行」还是「概念说明」？\n",
            f"【步骤 3 · 选择策略】\n当前前端模型：{model['name']}（{model['id']}）。\n"
            "组织方式：先给结论/总览 → 再分点展开 → 必要时给示例（列表/表格/代码）。\n",
            "【步骤 4 · 检索与素材】\n"
            + (
                "已开启联网搜索，稍后会把检索卡片里的要点写进正式回答并标注引用。\n"
                if search_results
                else "未开启联网搜索，主要依据常识与问题上下文组织答案。\n"
            ),
            "【步骤 5 · 推演草稿】\n"
            "草稿大纲：\n"
            "1) 一句话回应核心诉求\n"
            "2) 分步骤或分模块说明\n"
            "3) 补充注意点 / 常见坑\n"
            "4) 如适合，给一段可运行示例\n",
            "【步骤 6 · 自检】\n"
            "- 有没有答非所问？\n"
            "- Markdown 结构是否清晰（标题、列表、代码块）？\n"
            "- 语气是否简洁、可直接照着做？\n"
            "自检通过，开始输出正式回答。\n",
        ]
        for t in thoughts:
            # stream finer chunks so the panel visibly "types"
            for i in range(0, len(t), 8):
                delta = t[i : i + 8]
                reasoning_parts.append(delta)
                yield sse("reasoning", {"delta": delta})
                await asyncio.sleep(0.035)
            await asyncio.sleep(0.12)

    answer = _build_mock_answer(user_text, model, search_results)
    # stream by small chunks for SSE demo
    step = 12 if model["id"] == "deepseek-flash" else 6
    for i in range(0, len(answer), step):
        delta = answer[i : i + step]
        content_parts.append(delta)
        yield sse("content", {"delta": delta})
        await asyncio.sleep(0.02 if model["id"] == "deepseek-flash" else 0.04)

    yield sse(
        "done",
        {
            "message_id": message_id,
            "reasoning": "".join(reasoning_parts) or None,
            "content": "".join(content_parts),
        },
    )


def _build_mock_answer(
    user_text: str, model: dict, search_results: list[dict] | None
) -> str:
    cite = ""
    if search_results:
        cite = "\n\n### 参考来源\n" + "\n".join(
            f"- [{i}] [{r['title']}]({r['url']})" for i, r in enumerate(search_results, 1)
        )

    detail = "更详尽、带步骤拆解" if model["id"] == "deepseek-v4-pro" else "简洁要点"
    return (
        f"## 关于「{user_text[:40]}」\n\n"
        f"当前模型：**{model['name']}**（{detail}）。\n\n"
        "### 要点\n"
        "1. 先明确目标与约束\n"
        "2. 给出可执行方案\n"
        "3. 补充注意事项\n\n"
        "### 示例代码\n"
        "```python\n"
        "def hello(name: str) -> str:\n"
        '    return f"Hello, {name}!"\n'
        "\n"
        'print(hello("DeepSeek"))\n'
        "```\n\n"
        "| 项目 | 说明 |\n"
        "| --- | --- |\n"
        f"| 模型 | {model['id']} |\n"
        "| 模式 | 模拟 SSE（未配置 API Key） |\n"
        f"{cite}\n"
    )


async def _stream_real(
    *,
    messages: list[dict[str, str]],
    model: dict,
    deep_thinking: bool,
    search_results: list[dict] | None,
    message_id: int,
) -> AsyncIterator[str]:
    settings = get_settings()
    upstream_model = "deepseek-reasoner" if deep_thinking else model["upstream"]

    system_bits = [
        "你是 DeepSeek 风格的助手，回答使用 Markdown。",
        f"当前选用前端模型：{model['name']}。",
    ]
    if search_results:
        system_bits.append(format_search_context(search_results))

    api_messages: list[dict[str, str]] = [{"role": "system", "content": "\n".join(system_bits)}]
    api_messages.extend(messages)

    url = settings.DEEPSEEK_BASE_URL.rstrip("/") + "/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.DEEPSEEK_API_KEY}",
        "Content-Type": "application/json",
    }
    body = {
        "model": upstream_model,
        "messages": api_messages,
        "stream": True,
    }

    reasoning_parts: list[str] = []
    content_parts: list[str] = []

    try:
        async with httpx.AsyncClient(timeout=None) as client:
            async with client.stream("POST", url, headers=headers, json=body) as resp:
                if resp.status_code >= 400:
                    text = await resp.aread()
                    yield sse(
                        "error",
                        {"message": f"上游错误 {resp.status_code}: {text.decode(errors='ignore')[:300]}"},
                    )
                    return
                async for line in resp.aiter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        obj = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    choice = (obj.get("choices") or [{}])[0]
                    delta = choice.get("delta") or {}
                    r = delta.get("reasoning_content")
                    c = delta.get("content")
                    if r:
                        reasoning_parts.append(r)
                        yield sse("reasoning", {"delta": r})
                    if c:
                        content_parts.append(c)
                        yield sse("content", {"delta": c})
    except Exception as exc:
        yield sse("error", {"message": f"调用 DeepSeek 失败: {type(exc).__name__}: {exc}"})
        return

    yield sse(
        "done",
        {
            "message_id": message_id,
            "reasoning": "".join(reasoning_parts) or None,
            "content": "".join(content_parts),
        },
    )
