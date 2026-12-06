"""Liveness and readiness probes, used by Docker, orchestrators and uptime checks."""

from http import HTTPStatus
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from app.api.deps import get_readiness
from app.core.readiness import ReadinessRegistry

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Liveness result."""

    status: Literal["ok"] = "ok"


class ReadinessResponse(BaseModel):
    """Readiness result with the outcome of each named check."""

    status: Literal["ready", "not_ready"]
    checks: dict[str, bool]


@router.get("/health", summary="Liveness probe")
async def health() -> HealthResponse:
    """Answer as long as the process can serve HTTP; dependencies are not checked."""
    return HealthResponse()


@router.get(
    "/ready",
    summary="Readiness probe",
    responses={
        HTTPStatus.SERVICE_UNAVAILABLE: {
            "model": ReadinessResponse,
            "description": "At least one check failed (for example, a model is still loading).",
        },
    },
)
async def ready(
    response: Response,
    readiness: Annotated[ReadinessRegistry, Depends(get_readiness)],
) -> ReadinessResponse:
    """Tell load balancers whether this instance can take traffic yet."""
    report = readiness.evaluate()
    if not report.is_ready:
        response.status_code = HTTPStatus.SERVICE_UNAVAILABLE
    return ReadinessResponse(
        status="ready" if report.is_ready else "not_ready", checks=report.checks
    )
