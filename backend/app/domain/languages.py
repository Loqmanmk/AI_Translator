"""Language catalogue: the allow-list of languages the product offers.

Codes follow ISO 639-1, with a region suffix only where the written language
differs (Chinese). Each provider supports a subset of this catalogue, so a code
outside it is rejected before any provider is called.
"""

from typing import Final

from pydantic import BaseModel, ConfigDict

_REGION_SEPARATOR: Final = "-"


class Language(BaseModel):
    """A language the user can pick."""

    model_config = ConfigDict(frozen=True)

    code: str
    name: str


def normalize_language_code(code: str) -> str:
    """Return the canonical form of a code: `ZH-cn` becomes `zh-CN`, `EN` becomes `en`.

    Detectors and external APIs disagree on letter case, so codes are normalised
    at every boundary before being compared.
    """
    primary, _, region = code.strip().partition(_REGION_SEPARATOR)
    if region:
        return f"{primary.lower()}{_REGION_SEPARATOR}{region.upper()}"
    return primary.lower()


SUPPORTED_LANGUAGES: Final[tuple[Language, ...]] = tuple(
    sorted(
        (
            Language(code="ar", name="Arabic"),
            Language(code="bg", name="Bulgarian"),
            Language(code="bn", name="Bengali"),
            Language(code="ca", name="Catalan"),
            Language(code="cs", name="Czech"),
            Language(code="da", name="Danish"),
            Language(code="de", name="German"),
            Language(code="el", name="Greek"),
            Language(code="en", name="English"),
            Language(code="es", name="Spanish"),
            Language(code="et", name="Estonian"),
            Language(code="fa", name="Persian"),
            Language(code="fi", name="Finnish"),
            Language(code="fr", name="French"),
            Language(code="he", name="Hebrew"),
            Language(code="hi", name="Hindi"),
            Language(code="hr", name="Croatian"),
            Language(code="hu", name="Hungarian"),
            Language(code="id", name="Indonesian"),
            Language(code="it", name="Italian"),
            Language(code="ja", name="Japanese"),
            Language(code="ko", name="Korean"),
            Language(code="lt", name="Lithuanian"),
            Language(code="lv", name="Latvian"),
            Language(code="ms", name="Malay"),
            Language(code="nl", name="Dutch"),
            Language(code="no", name="Norwegian"),
            Language(code="pl", name="Polish"),
            Language(code="pt", name="Portuguese"),
            Language(code="ro", name="Romanian"),
            Language(code="ru", name="Russian"),
            Language(code="sk", name="Slovak"),
            Language(code="sl", name="Slovenian"),
            Language(code="sr", name="Serbian"),
            Language(code="sv", name="Swedish"),
            Language(code="sw", name="Swahili"),
            Language(code="th", name="Thai"),
            Language(code="tr", name="Turkish"),
            Language(code="uk", name="Ukrainian"),
            Language(code="ur", name="Urdu"),
            Language(code="vi", name="Vietnamese"),
            Language(code="zh-CN", name="Chinese (Simplified)"),
            Language(code="zh-TW", name="Chinese (Traditional)"),
        ),
        key=lambda language: language.name,
    )
)

SUPPORTED_LANGUAGE_CODES: Final[frozenset[str]] = frozenset(
    language.code for language in SUPPORTED_LANGUAGES
)


def is_supported_language(code: str) -> bool:
    """Whether the (already normalised) code is in the catalogue."""
    return code in SUPPORTED_LANGUAGE_CODES
