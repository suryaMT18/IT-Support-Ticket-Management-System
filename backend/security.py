import hashlib
import hmac
import secrets
from datetime import datetime, timezone

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import select
from sqlalchemy.orm import Session

from config import SECRET_KEY, TOKEN_TTL_SECONDS
from models import User


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}:{derived.hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    try:
        salt_hex, expected_hex = password_hash.split(":", 1)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1
        )
        return hmac.compare_digest(actual.hex(), expected_hex)
    except (ValueError, TypeError):
        return False


def authenticate(db: Session, email: str, password: str) -> User | None:
    user = db.scalar(select(User).where(User.email == email.lower(), User.is_active.is_(True)))
    if user and verify_password(password, user.password_hash):
        return user
    return None


def create_access_token(user: User) -> str:
    if len(SECRET_KEY) < 32:
        raise RuntimeError("Set SECRET_KEY to a random value of at least 32 characters in .env.")
    serializer = URLSafeTimedSerializer(SECRET_KEY, salt="it-support-session")
    return serializer.dumps({"sub": str(user.id), "role": user.role})


def read_access_token(token: str) -> int | None:
    if len(SECRET_KEY) < 32:
        raise RuntimeError("Set SECRET_KEY to a random value of at least 32 characters in .env.")
    serializer = URLSafeTimedSerializer(SECRET_KEY, salt="it-support-session")
    try:
        payload = serializer.loads(token, max_age=TOKEN_TTL_SECONDS)
        return int(payload["sub"])
    except (BadSignature, SignatureExpired, KeyError, TypeError, ValueError):
        return None


def seed_demo_users(db: Session, configured_users: dict) -> None:
    for key, details in configured_users.items():
        if not isinstance(details, dict):
            raise RuntimeError(f"DEMO_USERS_JSON entry '{key}' must be an object.")
        required = {"name", "email", "role", "password"}
        if not required.issubset(details):
            raise RuntimeError(
                f"DEMO_USERS_JSON entry '{key}' must include name, email, role, and password."
            )
        if details["role"] not in {"employee", "it_agent", "manager"}:
            raise RuntimeError(f"DEMO_USERS_JSON entry '{key}' has an unsupported role.")
        if len(details["password"]) < 8:
            raise RuntimeError(f"DEMO_USERS_JSON entry '{key}' password must be at least 8 characters.")
        email = details["email"].strip().lower()
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            db.add(
                User(
                    name=details["name"].strip(),
                    email=email,
                    role=details["role"],
                    team=details.get("team"),
                    password_hash=hash_password(details["password"]),
                )
            )
        else:
            user.name = details["name"].strip()
            user.role = details["role"]
            user.team = details.get("team")
            user.password_hash = hash_password(details["password"])
            user.is_active = True
    db.commit()


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)
