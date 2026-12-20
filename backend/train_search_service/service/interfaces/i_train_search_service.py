"""Train search service interface."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Literal, Optional

from train_search_service.dto.search_dto import (
    StationBoardResponseDTO,
    StationSuggestionDTO,
    TrainSearchResponseDTO,
    TrainStopsResponseDTO,
)


class ITrainSearchService(ABC):
    @abstractmethod
    async def autocomplete_stations(
        self, query: str, category: Literal["EXPRESS", "LOCAL"] = "EXPRESS"
    ) -> list[StationSuggestionDTO]:
        """Return matching stations for autocomplete."""

    @abstractmethod
    async def search_trains(
        self,
        from_station: str,
        to_station: str,
        category: Literal["EXPRESS", "LOCAL"] = "EXPRESS",
        date_str: Optional[str] = None,
    ) -> TrainSearchResponseDTO:
        """Search Express or Mumbai Local trains between two stations."""

    @abstractmethod
    async def get_station_board(
        self,
        station: str,
        category: Literal["LOCAL", "ALL"] = "LOCAL",
    ) -> StationBoardResponseDTO:
        """Return live station-indicator board for a station."""

    @abstractmethod
    async def get_train_stops(self, train_no: str) -> TrainStopsResponseDTO:
        """Return intermediate halts for a train."""
