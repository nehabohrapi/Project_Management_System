from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from pwdlib import PasswordHash

from app.core.config import settings


_password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """Return a salted, one-way hash suitable for storing in users.password_hash."""
    return _password_hash.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Check a plain-text password against its stored hash."""
    return _password_hash.verify(password, password_hash)


def create_access_token(subject: str) -> str:
    expires_delta = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return _create_token(subject, "access", expires_delta)


def create_refresh_token(subject: str) -> str:
    expires_delta = timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    return _create_token(subject, "refresh", expires_delta)


def decode_token(token: str, expected_type: str) -> str | None:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )
    except JWTError:
        return None

    subject = payload.get("sub")
    if payload.get("type") != expected_type or not isinstance(subject, str):
        return None
    return subject


def _create_token(subject: str, token_type: str, expires_delta: timedelta) -> str:
    expires_at = datetime.now(timezone.utc) + expires_delta
    return jwt.encode(
        {"sub": subject, "exp": expires_at, "type": token_type},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
