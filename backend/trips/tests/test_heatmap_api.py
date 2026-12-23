"""GET /api/trips/{id}/heatmap."""

import pytest

from providers.errors import ProviderUnavailable
from trips.services.heatmap import build_heatmap
from trips.services.planner import plan_trip
from trips.tests.fakes import NOW, FakeFind, FakeWeather
from trips.tests.test_heatmap import FakeForecast, trip_input
from trips.throttles import HeatmapThrottle

pytestmark = pytest.mark.django_db


@pytest.fixture
def trip():
    return plan_trip(trip_input(), now=NOW, find=FakeFind(), weather=FakeWeather())


@pytest.fixture
def forecast(monkeypatch):
    """Answer heatmaps from a fake forecast, with the clock at the time the trip was planned."""
    fake = FakeForecast()
    monkeypatch.setattr(
        "trips.views.build_heatmap", lambda trip: build_heatmap(trip, now=NOW, fetch=fake)
    )
    return fake


def get(client, trip, **extra):
    return client.get(f"/api/trips/{trip.id}/heatmap", **extra)


def test_a_trips_heatmap_has_the_shape_the_spec_promises(client, trip, forecast):
    response = get(client, trip)

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "start_at",
        "cell_size_degrees",
        "cells",
        "risk",
        "wind_mph",
        "rain_in_per_hr",
        "snow_in_per_hr",
    }
    assert body["start_at"] == "2026-12-24T13:00:00Z"
    assert len(body["risk"]) == 49
    assert all(len(hour) == len(body["cells"]) for hour in body["risk"])


def test_cells_are_longitude_then_latitude(client, trip, forecast):
    body = get(client, trip).json()

    lon, lat = body["cells"][0]
    assert -101 < lon < -97
    assert 39 < lat < 42


def test_risk_levels_are_whole_numbers_from_1_to_5(client, trip, forecast):
    risk = get(client, trip).json()["risk"]

    assert {v for hour in risk for v in hour} <= {1, 2, 3, 4, 5}


def test_a_cell_with_no_forecast_is_null_in_the_response(client, trip, monkeypatch):
    fake = FakeForecast(gaps={20, 21, 22, 23})
    monkeypatch.setattr(
        "trips.views.build_heatmap", lambda t: build_heatmap(t, now=NOW, fetch=fake)
    )

    body = get(client, trip).json()

    assert body["risk"][22] == [None] * len(body["cells"])
    assert None not in body["risk"][0]


def test_an_unknown_trip_is_not_found(client, forecast):
    response = client.get("/api/trips/00000000-0000-4000-8000-000000000000/heatmap")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_an_id_that_is_not_an_id_is_not_found(client, forecast):
    response = client.get("/api/trips/nope/heatmap")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_a_failing_weather_service_gives_a_named_error_and_no_map(client, trip, monkeypatch):
    def fail(t):
        raise ProviderUnavailable("weather")

    monkeypatch.setattr("trips.views.build_heatmap", fail)

    response = get(client, trip)

    assert response.status_code == 503
    assert response.json()["code"] == "weather_unavailable"


def test_the_response_is_compressed_for_a_browser_that_accepts_it(client, trip, forecast):
    response = get(client, trip, HTTP_ACCEPT_ENCODING="gzip")

    assert response["Content-Encoding"] == "gzip"
    assert int(response["Content-Length"]) < 60_000


def test_asking_for_too_many_heatmaps_is_refused(client, trip, forecast, monkeypatch):
    monkeypatch.setitem(HeatmapThrottle.THROTTLE_RATES, "heatmap", "2/min")

    statuses = [get(client, trip).status_code for _ in range(3)]

    assert statuses == [200, 200, 429]


def test_the_heatmap_limit_is_separate_from_the_one_for_planning(
    client, trip, forecast, monkeypatch
):
    monkeypatch.setitem(HeatmapThrottle.THROTTLE_RATES, "heatmap", "1/min")
    get(client, trip)

    opened = client.get(f"/api/trips/{trip.id}")

    assert opened.status_code == 200
