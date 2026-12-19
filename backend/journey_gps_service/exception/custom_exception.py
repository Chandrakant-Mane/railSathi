from enum import Enum


class TripErrorCode(str, Enum):
    INVALID_TRIP_DATA = "INVALID_TRIP_DATA"
    UNAUTHORIZED = "UNAUTHORIZED"
    TRIP_NOT_FOUND = "TRIP_NOT_FOUND"
    DUPLICATE_TRIP = "DUPLICATE_TRIP"
    INTERNAL_ERROR = "INTERNAL_ERROR"

    @property
    def http_status(self) -> int:
        return {
            TripErrorCode.INVALID_TRIP_DATA: 400,
            TripErrorCode.UNAUTHORIZED: 401,
            TripErrorCode.TRIP_NOT_FOUND: 404,
            TripErrorCode.DUPLICATE_TRIP: 409,
            TripErrorCode.INTERNAL_ERROR: 500,
        }[self]


class TripException(Exception):
    def __init__(self, error_code: TripErrorCode, message: str) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.status_code = error_code.http_status
