"""Domain errors raised by services. main.py maps them to HTTP responses so services stay HTTP-free."""


class DomainError(Exception):
    status_code = 400

    def __init__(self, message: str, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.code = code or self.__class__.__name__


class NotFound(DomainError):
    status_code = 404


class Forbidden(DomainError):
    status_code = 403


class Conflict(DomainError):
    status_code = 409


class InvalidTransition(Conflict):
    pass


class EligibilityError(DomainError):
    status_code = 422

    def __init__(self, reasons: list[str]) -> None:
        super().__init__("; ".join(reasons), code="NOT_ELIGIBLE")
        self.reasons = reasons
