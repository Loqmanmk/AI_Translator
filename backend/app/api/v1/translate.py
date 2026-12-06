"""`POST /translate`: translate a text."""

from http import HTTPStatus

from fastapi import APIRouter, Depends

from app.api.deps import TranslationServiceDep, rate_limited
from app.api.errors import error_responses
from app.api.v1.schemas import TranslateRequestBody, TranslateResponse
from app.core.rate_limit import RateLimitScope

router = APIRouter(tags=["translation"])


@router.post(
    "/translate",
    summary="Translate text",
    dependencies=[Depends(rate_limited(RateLimitScope.TRANSLATE))],
    responses=error_responses(
        HTTPStatus.UNPROCESSABLE_CONTENT,
        HTTPStatus.TOO_MANY_REQUESTS,
        HTTPStatus.SERVICE_UNAVAILABLE,
    ),
)
async def translate(
    body: TranslateRequestBody, service: TranslationServiceDep
) -> TranslateResponse:
    """Translate `text` into `target_lang`, auto-detecting the source when it is null.

    If the preferred provider fails, the next configured provider is used; the
    response says which one answered.
    """
    result = await service.translate(body.to_domain())
    return TranslateResponse.from_domain(result)
