import pytest
from rest_framework.exceptions import NotFound, ParseError, Throttled, ValidationError

from providers.errors import NoRouteFound, ProviderUnavailable
from trips.exceptions import BeyondForecast, InvalidInput, WeatherMissing, api_exception_handler


def handle(exc):
    response = api_exception_handler(exc, {})
    return response.status_code, response.data


@pytest.mark.parametrize("service", ["routing", "weather", "places"])
def test_an_unavailable_service_is_a_503_that_names_it(service):
    status, body = handle(ProviderUnavailable(service))

    assert status == 503
    assert body["code"] == f"{service}_unavailable"
    assert service in body["message"]


def test_no_route_is_a_422():
    status, body = handle(NoRouteFound())

    assert (status, body["code"]) == (422, "no_route")


def test_beyond_the_forecast_is_a_422_with_the_given_message():
    status, body = handle(BeyondForecast("Weather is only forecast 16 days ahead."))

    assert status == 422
    assert body == {"code": "beyond_forecast", "message": "Weather is only forecast 16 days ahead."}


def test_validation_errors_become_invalid_input_with_one_message_per_field():
    exc = ValidationError({"q": ["Too short."], "load_lb": ["Too big.", "Another."]})

    status, body = handle(exc)

    assert status == 400
    assert body["code"] == "invalid_input"
    assert body["fields"] == {"q": "Too short.", "load_lb": "Too big."}
    assert body["message"]


def test_a_missing_trip_is_not_found():
    status, body = handle(NotFound())

    assert (status, body["code"]) == (404, "not_found")


def test_throttling_is_too_many_requests():
    status, body = handle(Throttled())

    assert (status, body["code"]) == (429, "too_many_requests")


def test_other_exceptions_are_left_to_django():
    assert api_exception_handler(RuntimeError("bug"), {}) is None


def test_nested_field_errors_are_named_with_a_dot():
    exc = ValidationError({"origin": {"lat": ["Out of range."]}, "routes": [{"id": ["Bad."]}]})

    _, body = handle(exc)

    assert body["fields"] == {"origin.lat": "Out of range.", "routes.id": "Bad."}


def test_unreadable_json_is_invalid_input():
    status, body = handle(ParseError())

    assert (status, body["code"]) == (400, "invalid_input")


def test_invalid_input_raised_by_a_service_names_its_field():
    status, body = handle(
        InvalidInput("That time does not exist.", {"departure_local": "Skipped."})
    )

    assert status == 400
    assert body == {
        "code": "invalid_input",
        "message": "That time does not exist.",
        "fields": {"departure_local": "Skipped."},
    }


def test_a_gap_in_the_forecast_is_reported_as_weather_unavailable():
    status, body = handle(WeatherMissing())

    assert (status, body["code"]) == (503, "weather_unavailable")
    assert "cannot be scored" in body["message"]
