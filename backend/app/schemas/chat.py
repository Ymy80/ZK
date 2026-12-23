from pydantic import BaseModel, Field


class ChatStreamRequest(BaseModel):
    conversation_id: int | None = None
    content: str = Field(min_length=1, max_length=8000)
    model: str = Field(default="deepseek-flash")
    deep_thinking: bool = False
    web_search: bool = False


class ModelOut(BaseModel):
    id: str
    name: str
    description: str
