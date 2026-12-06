"""Readiness checks that decide whether this instance can receive traffic."""

from collections.abc import Callable
from dataclasses import dataclass

type ReadinessCheck = Callable[[], bool]


@dataclass(frozen=True, slots=True)
class ReadinessReport:
    """Outcome of all readiness checks at one point in time."""

    checks: dict[str, bool]

    @property
    def is_ready(self) -> bool:
        """Ready only when every registered check passes."""
        return all(self.checks.values())


class ReadinessRegistry:
    """Named checks that must all pass before the instance is considered ready.

    Components that need warm-up (for example a local model) register a check at
    startup, so the `/ready` endpoint never needs to know what is being checked.
    """

    def __init__(self) -> None:
        self._checks: dict[str, ReadinessCheck] = {}

    def register(self, name: str, check: ReadinessCheck) -> None:
        """Add or replace a named check."""
        self._checks[name] = check

    def evaluate(self) -> ReadinessReport:
        """Run every check and return their results."""
        return ReadinessReport(checks={name: check() for name, check in self._checks.items()})
