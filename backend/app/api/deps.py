"""Dependency-injection wiring for routers.

Routers ask for collaborators through these functions (via `Depends`) instead of
reaching into global state, so tests can override any of them.
"""

from fastapi import Request

from app.core.readiness import ReadinessRegistry


def get_readiness(request: Request) -> ReadinessRegistry:
    """Return the readiness registry created during application startup."""
    registry: ReadinessRegistry = request.app.state.readiness
    return registry
