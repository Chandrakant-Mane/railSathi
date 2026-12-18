from enum import Enum


class PassVaultErrorCode(str, Enum):
    INVALID_PASS_DATA = "INVALID_PASS_DATA"
    UNAUTHORIZED = "UNAUTHORIZED"
    PASS_NOT_FOUND = "PASS_NOT_FOUND"
    DUPLICATE_PASS = "DUPLICATE_PASS"
    INTERNAL_ERROR = "INTERNAL_ERROR"

    @property
    def http_status(self) -> int:
        return {
            PassVaultErrorCode.INVALID_PASS_DATA: 400,
            PassVaultErrorCode.UNAUTHORIZED: 401,
            PassVaultErrorCode.PASS_NOT_FOUND: 404,
            PassVaultErrorCode.DUPLICATE_PASS: 409,
            PassVaultErrorCode.INTERNAL_ERROR: 500,
        }[self]


class PassVaultException(Exception):
    def __init__(
        self,
        error_code: PassVaultErrorCode,
        message: str,
        existing_pass_id: str | None = None,
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.status_code = error_code.http_status
        self.existing_pass_id = existing_pass_id
