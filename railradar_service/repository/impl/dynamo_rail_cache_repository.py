"""DynamoDB repository implementation for RailCacheTable."""

from __future__ import annotations

import time
from decimal import Decimal
from typing import Any, Optional

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from railradar_service.entity.rail_cache_entity import RailCacheEntity
from railradar_service.repository.interfaces.i_rail_cache_repository import (
    IRailCacheRepository,
)


def _to_dynamo(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamo(v) for v in value]
    return value


def _from_dynamo(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamo(v) for v in value]
    return value


class DynamoRailCacheRepository(IRailCacheRepository):
    """Stores and reads RailCacheEntity records from Amazon DynamoDB RailCacheTable."""

    def __init__(self, table_name: str, region_name: str) -> None:
        dynamodb = boto3.resource("dynamodb", region_name=region_name)
        self.table = dynamodb.Table(table_name)

    def get(
        self, cache_key: str, ignore_ttl: bool = False
    ) -> Optional[RailCacheEntity]:
        try:
            resp = self.table.get_item(Key={"cacheKey": cache_key})
        except (BotoCoreError, ClientError):
            return None

        item = resp.get("Item")
        if not item:
            return None

        normalized = _from_dynamo(item)
        entity = RailCacheEntity(**normalized)
        now_epoch = int(time.time())
        if not ignore_ttl and entity.ttlEpoch <= now_epoch:
            return None
        return entity

    def put(self, entity: RailCacheEntity) -> None:
        item = _to_dynamo(entity.model_dump())
        self.table.put_item(Item=item)
