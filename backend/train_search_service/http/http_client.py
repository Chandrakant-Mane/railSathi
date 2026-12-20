"""Resilient async HTTP client for railway data providers."""

from __future__ import annotations

import logging
from typing import Any, Optional

import httpx

from train_search_service.exception.global_exception_handler import UpstreamProviderError

logger = logging.getLogger(__name__)


class SearchHttpClient:
    def __init__(self, timeout_sec: float = 6.0, max_retries: int = 1) -> None:
        self.timeout_sec = timeout_sec
        self.max_retries = max(0, max_retries)

    async def get_json(
        self,
        url: str,
        headers: Optional[dict[str, str]] = None,
        params: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        last_err: Optional[Exception] = None
        attempts = 1 + self.max_retries
        async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
            for attempt in range(1, attempts + 1):
                try:
                    resp = await client.get(url, headers=headers, params=params)
                    if resp.status_code == 429:
                        raise UpstreamProviderError(
                            "Railway provider rate limit exceeded (429).", 429
                        )
                    if resp.status_code >= 500:
                        raise UpstreamProviderError(
                            f"Railway provider error ({resp.status_code}).",
                            resp.status_code,
                        )
                    if resp.status_code >= 400:
                        raise UpstreamProviderError(
                            f"Railway provider returned {resp.status_code}.",
                            resp.status_code,
                        )
                    return resp.json()
                except UpstreamProviderError as exc:
                    last_err = exc
                    if exc.status_code < 500:
                        raise
                    logger.warning("Attempt %d/%d failed: %s", attempt, attempts, exc.message)
                except (httpx.TimeoutException, httpx.RequestError) as exc:
                    last_err = UpstreamProviderError(
                        f"Railway provider timeout/network error: {exc}", 504
                    )
                    logger.warning("Attempt %d/%d timed out: %s", attempt, attempts, exc)

        assert last_err is not None
        raise last_err
