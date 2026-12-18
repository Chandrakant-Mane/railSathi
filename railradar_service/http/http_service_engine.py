"""Resilient HTTP client engine enforcing configured timeout and retry policy."""

from __future__ import annotations

import logging
from typing import Any, Optional

import httpx

from railradar_service.exception.global_exception_handler import UpstreamRailRadarError

logger = logging.getLogger(__name__)


class HttpServiceEngine:
    """Shared HTTP engine with strict timeout and retry handling for external APIs."""

    def __init__(self, timeout_sec: float = 5.0, max_retries: int = 1) -> None:
        self.timeout_sec = timeout_sec
        self.max_retries = max(0, max_retries)

    async def get_json(
        self,
        url: str,
        headers: Optional[dict[str, str]] = None,
        params: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        last_error: Optional[Exception] = None
        attempts = 1 + self.max_retries

        async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
            for attempt in range(1, attempts + 1):
                try:
                    response = await client.get(url, headers=headers, params=params)
                    if response.status_code == 429:
                        raise UpstreamRailRadarError(
                            "RailRadar API rate limit exceeded (429).", status_code=429
                        )
                    if response.status_code >= 500:
                        raise UpstreamRailRadarError(
                            f"RailRadar API server error ({response.status_code}).",
                            status_code=response.status_code,
                        )
                    if response.status_code >= 400:
                        detail = response.text[:300]
                        raise UpstreamRailRadarError(
                            f"RailRadar API returned {response.status_code}: {detail}",
                            status_code=response.status_code,
                        )
                    return response.json()
                except UpstreamRailRadarError as exc:
                    last_error = exc
                    # Do not retry on 4xx client errors (except 429 if desired, here fail fast)
                    if exc.status_code < 500:
                        raise
                    logger.warning(
                        "RailRadar attempt %d/%d failed: %s", attempt, attempts, exc.message
                    )
                except (httpx.TimeoutException, httpx.RequestError) as exc:
                    last_error = UpstreamRailRadarError(
                        f"RailRadar request error/timeout: {exc}", status_code=504
                    )
                    logger.warning(
                        "RailRadar attempt %d/%d timed out/errored: %s",
                        attempt,
                        attempts,
                        exc,
                    )

        assert last_error is not None
        raise last_error
