import hmac
from fastapi import Header, HTTPException, status
from .config import settings


def verify_service_secret(x_ai_service_secret: str | None = Header(default=None)) -> None:
    """
    Validates internal service-to-service secret.
    If AI_SERVICE_SECRET is set, requests must provide an exact constant-time match.
    """
    expected = settings.ai_service_secret.strip()
    if not expected:
        # Allow local dev when secret is unset, but surface warning in health endpoint
        return
    if not x_ai_service_secret or not hmac.compare_digest(x_ai_service_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-AI-Service-Secret header.",
        )
