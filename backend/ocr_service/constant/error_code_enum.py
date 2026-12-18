from enum import Enum


class ErrorCodeEnum(str, Enum):
    """Standardized error codes aligned with SHARED_CONTRACTS.md and frontend ApiClientError."""

    INVALID_FILE = "INVALID_FILE"
    UNSUPPORTED_MIME = "UNSUPPORTED_MIME"
    FILE_TOO_LARGE = "FILE_TOO_LARGE"
    NOT_A_TICKET = "NOT_A_TICKET"
    UNAUTHORIZED = "UNAUTHORIZED"
    NOT_FOUND = "NOT_FOUND"
    VISION_UNAVAILABLE = "VISION_UNAVAILABLE"
    RATE_LIMITED = "RATE_LIMITED"
    INTERNAL_ERROR = "INTERNAL_ERROR"

    @property
    def http_status(self) -> int:
        status_map = {
            ErrorCodeEnum.INVALID_FILE: 400,
            ErrorCodeEnum.UNSUPPORTED_MIME: 400,
            ErrorCodeEnum.FILE_TOO_LARGE: 400,
            ErrorCodeEnum.UNAUTHORIZED: 401,
            ErrorCodeEnum.NOT_FOUND: 404,
            ErrorCodeEnum.NOT_A_TICKET: 422,
            ErrorCodeEnum.RATE_LIMITED: 429,
            ErrorCodeEnum.VISION_UNAVAILABLE: 503,
            ErrorCodeEnum.INTERNAL_ERROR: 500,
        }
        return status_map[self]
