from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
def health(db: Session = Depends(get_db)) -> dict:
    """Liveness + MySQL connectivity check."""
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception as exc:  # pragma: no cover - diagnosed via message
        db_status = f"error: {type(exc).__name__}"
    return {"status": "ok" if db_status == "ok" else "degraded", "db": db_status}
