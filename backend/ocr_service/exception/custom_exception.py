from ocr_service.constant.error_code_enum import ErrorCodeEnum


class AppException(Exception):
    """Domain exception carrying a standardized ErrorCodeEnum and HTTP status."""

    def __init__(
        self,
        error_code: ErrorCodeEnum,
        message: str,
        status_code: int | None = None,
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.status_code = (
            status_code if status_code is not None else error_code.http_status
        )
