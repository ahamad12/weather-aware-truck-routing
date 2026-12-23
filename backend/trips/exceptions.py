"""API errors, and the handler that turns every expected failure into the shape in
spec/openapi.yaml: `{code, message}`, plus `fields` for invalid input.

Messages are safe to show to the driver.
"""

from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import NotFound, ParseError, Throttled, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from providers.errors import NoRouteFound, ProviderUnavailable


class ApiError(Exception):
    """An expected failure with its own API code. Subclasses set `code` and `status_code`."""

    code = "invalid_input"
    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, message: str, fields: dict[str, str] | None = None):
        self.message = message
        self.fields = fields
        super().__init__(message)


class InvalidInput(ApiError):
    """Input that parses but is not allowed, such as a departure time the clocks skip."""


class BeyondForecast(ApiError):
    """The trip departs in the past or arrives after the weather forecast ends."""

    code = "beyond_forecast"
    status_code = status.HTTP_422_UNPROCESSABLE_ENTITY


class WeatherMissing(ProviderUnavailable):
    """The forecast has a gap where we need it. Never scored as Low weather (R19)."""

    def __init__(self) -> None:
        super().__init__(
            "weather",
            "The forecast has gaps along this route, so it cannot be scored safely. "
            "Try again later.",
        )


def api_exception_handler(exc, context):
    """The DRF exception handler. Returns None for bugs, so Django answers with a 500."""
    if isinstance(exc, ProviderUnavailable):
        return _error(503, f"{exc.service}_unavailable", exc.message)
    if isinstance(exc, NoRouteFound):
        return _error(422, "no_route", exc.message)
    if isinstance(exc, ApiError):
        return _error(exc.status_code, exc.code, exc.message, exc.fields)
    if isinstance(exc, ValidationError):
        fields = _first_message_per_field(exc.detail)
        return _error(400, "invalid_input", "Some input is missing or invalid.", fields)
    if isinstance(exc, ParseError):
        return _error(400, "invalid_input", "The request could not be read.")
    if isinstance(exc, NotFound | Http404):
        return _error(404, "not_found", "That was not found.")
    if isinstance(exc, Throttled):
        return _error(429, "too_many_requests", "Too many requests. Try again in a moment.")
    return exception_handler(exc, context)


def _error(status_code: int, code: str, message: str, fields: dict | None = None) -> Response:
    body = {"code": code, "message": message}
    if fields:
        body["fields"] = fields
    return Response(body, status=status_code)


def _first_message_per_field(detail, prefix: str = "") -> dict[str, str]:
    """Flatten DRF's error detail to one message per field, naming nested fields `origin.lat`."""
    if isinstance(detail, dict):
        found: dict[str, str] = {}
        for key, value in detail.items():
            found |= _first_message_per_field(value, f"{prefix}.{key}" if prefix else str(key))
        return found
    if isinstance(detail, list):
        # A list of messages, or a list with one entry per item of a list field.
        if detail and isinstance(detail[0], dict | list):
            return _first_message_per_field(detail[0], prefix)
        return {prefix or "non_field_errors": str(detail[0])} if detail else {}
    return {prefix or "non_field_errors": str(detail)}
