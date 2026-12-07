"""Aggregate router for API version 1."""

from fastapi import APIRouter

from app.api.v1 import health, history, languages, providers, translate

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(translate.router)
api_router.include_router(languages.router)
api_router.include_router(providers.router)
api_router.include_router(history.router)
