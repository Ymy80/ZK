from datetime import datetime

from pydantic import BaseModel, Field


class ConversationCreate(BaseModel):
    title: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=32)


class ConversationUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=100)


class ConversationOut(BaseModel):
    id: int
    title: str
    model: str
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class MessageOut(BaseModel):
    id: int
    role: str
    content: str
    reasoning_content: str | None = None
    model: str | None = None
    web_search: bool = False
    search_results: list[dict] | None = None
    created_at: datetime | None = None

    model_config = {"from_attributes": True}
