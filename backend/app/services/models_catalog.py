MODELS = [
    {
        "id": "deepseek-flash",
        "name": "DeepSeek Flash",
        "description": "更快响应，适合日常问答",
        "upstream": "deepseek-chat",
    },
    {
        "id": "deepseek-v4-pro",
        "name": "DeepSeek V4 Pro",
        "description": "更强推理与更详细回答",
        "upstream": "deepseek-chat",
    },
]

MODEL_MAP = {m["id"]: m for m in MODELS}
DEFAULT_MODEL = "deepseek-flash"


def resolve_model(model_id: str) -> dict:
    return MODEL_MAP.get(model_id, MODEL_MAP[DEFAULT_MODEL])
