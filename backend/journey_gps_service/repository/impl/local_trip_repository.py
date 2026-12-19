import json
import os
import threading
from pathlib import Path
from typing import List, Optional

from journey_gps_service.entity.trip_entity import TripEntity
from journey_gps_service.repository.interfaces.i_trip_repository import ITripRepository

_GLOBAL_FILE_LOCK = threading.RLock()


class LocalTripRepository(ITripRepository):
    """Local JSON file repository for Trip CRUD without AWS DynamoDB."""

    def __init__(self, file_path: str) -> None:
        self._path = Path(file_path)
        self._lock = _GLOBAL_FILE_LOCK

    def _read_all(self) -> dict:
        if not self._path.is_file():
            return {}
        try:
            return json.loads(self._path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return {}

    def _write_all(self, data: dict) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self._path.with_suffix(".tmp")
        tmp_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
        os.replace(tmp_path, self._path)

    def save(self, entity: TripEntity) -> TripEntity:
        with self._lock:
            data = self._read_all()
            user_trips = data.setdefault(entity.userId, {})
            user_trips[entity.tripId] = entity.model_dump()
            self._write_all(data)
            return entity

    def find_by_user(self, user_id: str) -> List[TripEntity]:
        with self._lock:
            data = self._read_all()
            user_trips = data.get(user_id, {})
            return [TripEntity(**item) for item in user_trips.values()]

    def find_by_id(self, user_id: str, trip_id: str) -> Optional[TripEntity]:
        with self._lock:
            data = self._read_all()
            item = data.get(user_id, {}).get(trip_id)
            return TripEntity(**item) if item else None

    def delete(self, user_id: str, trip_id: str) -> None:
        with self._lock:
            data = self._read_all()
            user_trips = data.get(user_id, {})
            if trip_id in user_trips:
                del user_trips[trip_id]
                self._write_all(data)
