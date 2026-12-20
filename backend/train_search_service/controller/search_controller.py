"""REST Controller for Train Search Microservice."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query

from train_search_service.config.search_config import SearchConfig, get_search_config
from train_search_service.dto.search_dto import (
    StationBoardResponseDTO,
    StationSuggestionDTO,
    TrainSearchResponseDTO,
    TrainStopsResponseDTO,
)
from train_search_service.http.http_client import SearchHttpClient
from train_search_service.repository.impl.dynamo_search_cache_repository import (
    DynamoSearchCacheRepository,
)
from train_search_service.repository.impl.memory_search_cache_repository import (
    MemorySearchCacheRepository,
)
from train_search_service.repository.interfaces.i_search_cache_repository import (
    ISearchCacheRepository,
)
from train_search_service.service.impl.railradar_provider_impl import (
    RailRadarProviderImpl,
)
from train_search_service.service.impl.train_search_service_impl import (
    TrainSearchServiceImpl,
)
from train_search_service.service.interfaces.i_train_search_service import (
    ITrainSearchService,
)

router = APIRouter(prefix="/api/v1/search", tags=["Train Search Microservice"])


@lru_cache(maxsize=1)
def _build_cache() -> ISearchCacheRepository:
    cfg = get_search_config()
    if cfg.cache_backend == "memory":
        return MemorySearchCacheRepository()
    return DynamoSearchCacheRepository(cfg.dynamodb_search_cache_table, cfg.aws_region)


@lru_cache(maxsize=1)
def get_train_search_service() -> ITrainSearchService:
    cfg = get_search_config()
    http_client = SearchHttpClient(
        timeout_sec=cfg.railradar_timeout_sec,
        max_retries=cfg.railradar_max_retries,
    )
    provider = RailRadarProviderImpl(config=cfg, http_client=http_client)
    return TrainSearchServiceImpl(config=cfg, provider=provider, cache=_build_cache())


@router.get("/health")
async def search_health(cfg: SearchConfig = Depends(get_search_config)) -> dict:
    return {
        "service": "train-search-service",
        "status": "UP",
        "cacheBackend": cfg.cache_backend,
    }


@router.get("/stations", response_model=list[StationSuggestionDTO])
async def autocomplete_stations(
    q: str = Query(..., min_length=2),
    category: Literal["EXPRESS", "LOCAL"] = Query(default="EXPRESS"),
    service: ITrainSearchService = Depends(get_train_search_service),
) -> list[StationSuggestionDTO]:
    return await service.autocomplete_stations(q, category=category)


@router.get("/trains", response_model=TrainSearchResponseDTO)
async def search_trains(
    from_station: str = Query(..., alias="from"),
    to_station: str = Query(..., alias="to"),
    category: Literal["EXPRESS", "LOCAL"] = Query(default="EXPRESS"),
    date: Optional[str] = Query(default=None),
    service: ITrainSearchService = Depends(get_train_search_service),
) -> TrainSearchResponseDTO:
    return await service.search_trains(
        from_station=from_station,
        to_station=to_station,
        category=category,
        date_str=date,
    )


@router.get("/stations/{station}/board", response_model=StationBoardResponseDTO)
async def get_station_board(
    station: str,
    category: Literal["LOCAL", "ALL"] = Query(default="LOCAL"),
    service: ITrainSearchService = Depends(get_train_search_service),
) -> StationBoardResponseDTO:
    return await service.get_station_board(station=station, category=category)


@router.get("/trains/{trainNo}/stops", response_model=TrainStopsResponseDTO)
async def get_train_stops(
    trainNo: str,
    service: ITrainSearchService = Depends(get_train_search_service),
) -> TrainStopsResponseDTO:
    return await service.get_train_stops(trainNo)
