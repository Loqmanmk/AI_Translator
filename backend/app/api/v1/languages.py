"""`GET /languages`: languages the user can choose."""

from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import TranslationServiceDep, rate_limited
from app.api.errors import error_responses
from app.api.v1.schemas import LanguageResponse
from app.core.rate_limit import RateLimitScope
from app.domain.models import ProviderName

router = APIRouter(tags=["languages"])


@router.get(
    "/languages",
    summary="List supported languages",
    dependencies=[Depends(rate_limited(RateLimitScope.DEFAULT))],
    responses=error_responses(HTTPStatus.UNPROCESSABLE_CONTENT, HTTPStatus.TOO_MANY_REQUESTS),
)
async def list_languages(
    service: TranslationServiceDep,
    provider: Annotated[
        ProviderName | None,
        Query(description="Only languages this provider supports; omit for all."),
    ] = None,
) -> list[LanguageResponse]:
    """Return languages sorted by name, for one provider or for all of them."""
    return [LanguageResponse.from_domain(lang) for lang in service.supported_languages(provider)]
