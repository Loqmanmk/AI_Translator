"""The use case behind POST /translate: translate, then remember the result."""

import logging
from uuid import UUID

from app.core.constants import LOGGER_NAME
from app.domain.models import TranslationRequest, TranslationResult
from app.services.history_service import HistoryService
from app.services.translation_service import TranslationService

logger = logging.getLogger(LOGGER_NAME)


class TranslateAndRemember:
    """Combines translating and history so routers stay free of business logic.

    History is best effort: if the entry cannot be saved, the user still gets the
    translation (the failure is logged without the text).
    """

    def __init__(self, translations: TranslationService, history: HistoryService) -> None:
        self._translations = translations
        self._history = history

    async def translate(
        self, request: TranslationRequest, client_id: UUID | None
    ) -> TranslationResult:
        """Translate; add the result to the caller's history when the caller is identified."""
        result = await self._translations.translate(request)
        if client_id is not None:
            await self._remember(client_id, request, result)
        return result

    async def _remember(
        self, client_id: UUID, request: TranslationRequest, result: TranslationResult
    ) -> None:
        try:
            await self._history.record(client_id, request, result)
        except Exception as exc:
            # Only the type: database error messages can contain the stored text.
            logger.warning("history_record_failed", extra={"error": type(exc).__name__})
