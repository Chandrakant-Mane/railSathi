from typing import List, Optional
import boto3
from boto3.dynamodb.conditions import Key

from pass_vault_service.entity.pass_entity import PassEntity
from pass_vault_service.repository.interfaces.i_pass_repository import IPassRepository


class DynamoPassRepository(IPassRepository):
    """Amazon DynamoDB repository for PassesTable (PK: userId, SK: passId)."""

    def __init__(self, table_name: str, region_name: str) -> None:
        dynamodb = boto3.resource("dynamodb", region_name=region_name)
        self._table = dynamodb.Table(table_name)

    def save(self, entity: PassEntity) -> PassEntity:
        self._table.put_item(Item=entity.model_dump())
        return entity

    def find_by_user(self, user_id: str) -> List[PassEntity]:
        resp = self._table.query(KeyConditionExpression=Key("userId").eq(user_id))
        return [PassEntity(**item) for item in resp.get("Items", [])]

    def find_by_id(self, user_id: str, pass_id: str) -> Optional[PassEntity]:
        resp = self._table.get_item(Key={"userId": user_id, "passId": pass_id})
        item = resp.get("Item")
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
        self._table.delete_item(Key={"userId": user_id, "passId": pass_id})
