from __future__ import annotations

import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal, get_db
from app.core.security import get_current_user
from app.models import Conversation, Message, User
from app.schemas.chat import ChatStreamRequest
from app.services.chat_stream import stream_chat
from app.services.models_catalog import resolve_model
from app.services.search import dumps_results, run_web_search

router = APIRouter(prefix="/chat", tags=["chat"])


@router.post("/stream")
async def chat_stream(
    body: ChatStreamRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    model = resolve_model(body.model)
    content = body.content.strip()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="消息不能为空")

    if body.conversation_id is None:
        conv = Conversation(user_id=user.id, title="新对话", model=model["id"])
        db.add(conv)
        db.flush()
    else:
        conv = db.get(Conversation, body.conversation_id)
        if conv is None or conv.user_id != user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在")

    if conv.title in ("新对话", "") and content:
        conv.title = content[:30]

    conv.model = model["id"]
    conv.updated_at = datetime.now()

    user_msg = Message(
        conversation_id=conv.id,
        role="user",
        content=content,
        model=model["id"],
        web_search=body.web_search,
    )
    db.add(user_msg)
    db.flush()

    search_results: list[dict] | None = None
    if body.web_search:
        search_results = run_web_search(content)

    assistant = Message(
        conversation_id=conv.id,
        role="assistant",
        content="",
        model=model["id"],
        web_search=body.web_search,
        search_results=dumps_results(search_results) if search_results else None,
    )
    db.add(assistant)
    db.commit()
    db.refresh(assistant)
    db.refresh(conv)

    history_rows = db.scalars(
        select(Message)
        .where(Message.conversation_id == conv.id, Message.id <= user_msg.id)
        .order_by(Message.id.asc())
    ).all()
    history = [{"role": m.role, "content": m.content} for m in history_rows if m.content]

    conversation_id = conv.id
    message_id = assistant.id

    async def event_generator():
        full_content = ""
        full_reasoning = ""
        try:
            async for chunk in stream_chat(
                messages=history,
                model_id=model["id"],
                deep_thinking=body.deep_thinking,
                search_results=search_results,
                conversation_id=conversation_id,
                message_id=message_id,
            ):
                # accumulate for persistence from done event or deltas
                if chunk.startswith("data: "):
                    try:
                        payload = json.loads(chunk[6:].strip())
                        ev = payload.get("event")
                        if ev == "content":
                            full_content += payload.get("delta") or ""
                        elif ev == "reasoning":
                            full_reasoning += payload.get("delta") or ""
                        elif ev == "done":
                            full_content = payload.get("content") or full_content
                            full_reasoning = payload.get("reasoning") or full_reasoning or ""
                    except json.JSONDecodeError:
                        pass
                yield chunk
        finally:
            session = SessionLocal()
            try:
                msg = session.get(Message, message_id)
                if msg is not None:
                    msg.content = full_content
                    msg.reasoning_content = full_reasoning or None
                    session.commit()
            finally:
                session.close()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
