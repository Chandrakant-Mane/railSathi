"""DynamoDB cache repository for Train Search Microservice."""

from __future__ import annotations

import time
from decimal import Decimal
from typing import Any, Optional

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from train_search_service.repository.interfaces.i_search_cache_repository import (
    ISearchCacheRepository,
)


def _to_dynamo(v: Any) -> Any:
    if isinstance(v, float):
        return Decimal(str(v))
    if isinstance(v, dict):
        return {k: _to_dynamo(val) for k, val in v.items()}
    if isinstance(v, list):
        return [_to_dynamo(val) for val in v]
    return v


def _from_dynamo(v: Any) -> Any:
    if isinstance(v, Decimal):
        return int(v) if v % 1 == 0 else float(v)
    if isinstance(v, dict):
        return {k: _from_dynamo(val) for k, val in v.items()}
    if isinstance(v, list):
        return [_from_dynamo(val) for val in v]
    return v


class DynamoSearchCacheRepository(ISearchCacheRepository):
    def __init__(self, table_name: str, region_name: str) -> None:
        self.table = boto3.resource("dynamodb", region_name=region_name).Table(table_name)

    def get(self, key: str, ignore_ttl: bool = False) -> Optional[dict[str, Any]]:
        try:
            resp = self.table.get_item(Key={"cacheKey": key})
        except (BotoCoreError, ClientError):
            return None
        item = resp.get("Item")
        if not item:
            return None
        normalized = _from_dynamo(item)
        if not ignore_ttl and int(normalized.get("ttlEpoch", 0)) <= int(time.time()):
            return None
        return normalized.get("payload")

    def put(self, key: str, payload: dict[str, Any], ttl_seconds: int) -> None:
        now_epoch = int(time.time())
        self.table.put_item(
            Item=_to_dynamo(
                {
                    "cacheKey": key,
                    "cacheType": "TRAIN_SEARCH",
                    "payload": payload,
                    "updatedAtEpoch": now_epoch,
                    "ttlEpoch": now_epoch + ttl_seconds,
                }
            )
        )
