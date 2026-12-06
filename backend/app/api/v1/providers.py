"""`GET /providers`: translation providers and their status."""

from http import HTTPStatus

from fastapi import APIRouter, Depends

from app.api.deps import TranslationServiceDep, rate_limited
from app.api.errors import error_responses
from app.api.v1.schemas import ProviderResponse
from app.core.rate_limit import RateLimitScope

router = APIRouter(tags=["providers"])


@router.get(
    "/providers",
    summary="List translation providers",
    dependencies=[Depends(rate_limited(RateLimitScope.DEFAULT))],
    responses=error_responses(HTTPStatus.TOO_MANY_REQUESTS),
)
async def list_providers(service: TranslationServiceDep) -> list[ProviderResponse]:
    """Return providers in fallback order; `is_default` marks the one used by default."""
    return [ProviderResponse.from_domain(info) for info in service.describe_providers()]
