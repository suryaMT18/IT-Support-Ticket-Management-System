import json
import os
from pathlib import Path

from dotenv import load_dotenv


load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def _json_setting(name: str, default: str) -> dict:
    try:
        value = json.loads(os.getenv(name, default))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"{name} must contain valid JSON") from exc
    if not isinstance(value, dict):
        raise RuntimeError(f"{name} must contain a JSON object")
    return value


def _bool_setting(name: str, default: bool) -> bool:
    value = os.getenv(name)
    return default if value is None else value.strip().lower() in {"1", "true", "yes", "on"}


SECRET_KEY = os.getenv("SECRET_KEY", "")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./support_tickets.db")
AI_ENABLED = _bool_setting("AI_ENABLED", True)
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
AI_CONFIDENCE_THRESHOLD = float(os.getenv("AI_CONFIDENCE_THRESHOLD", "0.75"))
TOKEN_TTL_SECONDS = int(os.getenv("TOKEN_TTL_SECONDS", "28800"))
SLA_PAUSE_ON_HOLD = _bool_setting("SLA_PAUSE_ON_HOLD", False)
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]
DEMO_USERS = _json_setting("DEMO_USERS_JSON", "{}")
TEAM_ROUTING = _json_setting(
    "TEAM_ROUTING_JSON",
    json.dumps(
        {
            "Hardware": "Hardware Support",
            "Software / Application": "Application Support",
            "Network": "Network Support",
            "Access / Account": "Access Management",
            "Email / Collaboration": "Messaging & Collaboration Support",
            "Security": "Security Operations / Human Review",
            "Other / Unknown": "General IT / Human Review",
        }
    ),
)
SLA_TARGETS = _json_setting("SLA_TARGETS_JSON", "{}")
