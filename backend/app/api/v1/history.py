"""`/history`: the calling browser's recent translations."""

from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response

from app.api.deps import ClientIdDep, HistoryServiceDep, rate_limited
from app.api.errors import error_responses
from app.api.v1.schemas import HistoryItemResponse
from app.core.rate_limit import RateLimitScope
from app.domain.models import HISTORY_MAX_ITEMS

router = APIRouter(
    prefix="/history",
    tags=["history"],
    dependencies=[Depends(rate_limited(RateLimitScope.DEFAULT))],
)


@router.get(
    "",
    summary="List recent translations",
    responses=error_responses(HTTPStatus.UNPROCESSABLE_CONTENT, HTTPStatus.TOO_MANY_REQUESTS),
)
async def list_history(
    client_id: ClientIdDep,
    history: HistoryServiceDep,
    limit: Annotated[int, Query(ge=1, le=HISTORY_MAX_ITEMS)] = HISTORY_MAX_ITEMS,
) -> list[HistoryItemResponse]:
    """Return this browser's translations, newest first."""
    return [
        HistoryItemResponse.from_domain(item) for item in await history.recent(client_id, limit)
    ]


@router.delete(
    "/{item_id}",
    summary="Delete a translation from history",
    status_code=HTTPStatus.NO_CONTENT,
    response_class=Response,
    responses=error_responses(
        HTTPStatus.NOT_FOUND, HTTPStatus.UNPROCESSABLE_CONTENT, HTTPStatus.TOO_MANY_REQUESTS
    ),
)
async def delete_history_item(
    item_id: Annotated[int, Path(ge=1)],
    client_id: ClientIdDep,
    history: HistoryServiceDep,
) -> None:
    """Delete one of this browser's translations (404 if it is not theirs or missing)."""
    await history.delete(client_id, item_id)
