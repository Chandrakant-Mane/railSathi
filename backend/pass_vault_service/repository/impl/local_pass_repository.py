import json
import threading
from pathlib import Path
from typing import List, Optional

from pass_vault_service.entity.pass_entity import PassEntity
from pass_vault_service.repository.interfaces.i_pass_repository import IPassRepository


class LocalPassRepository(IPassRepository):
    """Local JSON file repository for testing Pass Vault without AWS DynamoDB."""

    def __init__(self, file_path: str) -> None:
        self._path = Path(file_path)
        self._lock = threading.Lock()

    def _read_all(self) -> dict:
        if not self._path.is_file():
            return {}
        try:
            return json.loads(self._path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return {}

    def _write_all(self, data: dict) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        self._path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def save(self, entity: PassEntity) -> PassEntity:
        with self._lock:
            data = self._read_all()
            user_passes = data.setdefault(entity.userId, {})
            user_passes[entity.passId] = entity.model_dump()
            self._write_all(data)
            return entity

    def find_by_user(self, user_id: str) -> List[PassEntity]:
        with self._lock:
            data = self._read_all()
            user_passes = data.get(user_id, {})
            return [PassEntity(**item) for item in user_passes.values()]

    def find_by_id(self, user_id: str, pass_id: str) -> Optional[PassEntity]:
        with self._lock:
            data = self._read_all()
            item = data.get(user_id, {}).get(pass_id)
            return PassEntity(**item) if item else None

    def find_by_pnr(self, user_id: str, pnr: str) -> Optional[PassEntity]:
        normalized = pnr.strip()
        if not normalized:
            return None
        for entity in self.find_by_user(user_id):
            if entity.pnr and entity.pnr.strip() == normalized:
                return entity
        return None

    def find_duplicate_pass(
        self,
        user_id: str,
        from_station: str,
        to_station: str,
        pass_type: str,
        valid_until: str,
    ) -> Optional[PassEntity]:
        f_norm = from_station.strip().upper()
        t_norm = to_station.strip().upper()
        p_norm = pass_type.strip().upper()
        v_norm = valid_until.strip()
        for entity in self.find_by_user(user_id):
            if (
                entity.fromStation.strip().upper() == f_norm
                and entity.toStation.strip().upper() == t_norm
                and entity.passType.strip().upper() == p_norm
                and entity.validUntil.strip() == v_norm
            ):
                return entity
        return None

    def delete(self, user_id: str, pass_id: str) -> None:
        with self._lock:
            data = self._read_all()
            user_passes = data.get(user_id, {})
            if pass_id in user_passes:
                del user_passes[pass_id]
                self._write_all(data)
