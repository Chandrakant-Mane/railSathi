"""Pydantic DTOs for Train Search Microservice."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel


class StationSuggestionDTO(BaseModel):
    code: str
    name: str
    city: Optional[str] = None
    isSuburban: bool = False


class TrainSearchResultDTO(BaseModel):
    trainNo: str
    trainName: str
    category: Literal["EXPRESS", "LOCAL"]
    trainType: str
    speedBadge: str = ""  # e.g. "S" (Slow), "F" (Fast), "SF", "AC"
    fromCode: str
    fromName: str
    toCode: str
    toName: str
    departureTime: str
    arrivalTime: str
    durationLabel: str
    runningDays: list[str]
    runsDaily: bool
    platform: str = ""
    liveStatus: str = "SCHEDULED"  # "RUNNING", "NOT_STARTED", "COMPLETED", "UNAVAILABLE", "SCHEDULED"
    delayMinutes: int = 0
    statusMessage: str = ""
    dataSource: Literal["RAILRADAR", "CACHE"] = "RAILRADAR"


class TrainSearchResponseDTO(BaseModel):
    category: Literal["EXPRESS", "LOCAL"]
    fromCode: str
    fromName: str
    toCode: str
    toName: str
    date: str
    count: int
    trains: list[TrainSearchResultDTO]


class StationBoardItemDTO(BaseModel):
    trainNo: str
    trainName: str
    speedBadge: str = ""
    platform: str = ""
    scheduledTime: str
    destinationName: str
    originName: str
    delayMinutes: int = 0
    statusLabel: str = "On time"


class StationBoardResponseDTO(BaseModel):
    stationCode: str
    stationName: str
    windowFrom: str = ""
    windowTo: str = ""
    trains: list[StationBoardItemDTO]


class IntermediateStopDTO(BaseModel):
    sequence: int
    code: str
    name: str
    arrivalTime: str = ""
    departureTime: str = ""
    platform: str = ""
    distanceKm: float = 0.0


class TrainStopsResponseDTO(BaseModel):
    trainNo: str
    trainName: str
    stops: list[IntermediateStopDTO]
