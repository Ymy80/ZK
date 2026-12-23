from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.models import User
from app.schemas.chat import ModelOut
from app.services.models_catalog import MODELS

router = APIRouter(prefix="/models", tags=["models"])


@router.get("", response_model=list[ModelOut])
def list_models(_: User = Depends(get_current_user)) -> list[ModelOut]:
    return [
        ModelOut(id=m["id"], name=m["name"], description=m["description"]) for m in MODELS
    ]
