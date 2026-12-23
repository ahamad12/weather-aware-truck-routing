import uuid

import pytest

from providers.errors import NoRouteFound, ProviderUnavailable
from safety.risk import Weather
from trips.exceptions import BeyondForecast, InvalidInput, WeatherMissing
from trips.services.planner import plan_trip
from trips.tests.fakes import (
    CALM,
    NO_TRAVEL_WIND,
    NOW,
    SEVERE_WIND,
    FakeFind,
    FakeWeather,
)
from trips.tests.routes import east_route

pytestmark = pytest.mark.django_db

REQUEST = {
    "origin": {"name": "Denver, Colorado", "lat": 39.74, "lon": -104.98},
    "destination": {"name": "Kansas City, Missouri", "lat": 39.10, "lon": -94.58},
    "departure_local": "2026-12-24T06:00",
    "load_lb": 20_000,
    "interval_miles": 25,
}
ROUTE_KEYS = {
    "id",
    "rank",
    "source",
    "distance_miles",
    "travel_minutes",
    "average_risk",
    "miles_by_level",
    "geometry",
    "checkpoints",
}
CHECKPOINT_KEYS = {
    "mile",
    "lat",
    "lon",
    "time_zone",
    "eta",
    "level",
    "wind_level",
    "rain_level",
    "snow_level",
    "gust_warning",
    "light_load_warning",
    "wind_mph",
    "gust_mph",
    "rain_in_per_hr",
    "snow_in_per_hr",
}
TRIP_KEYS = {
    "id",
    "origin",
    "origin_time_zone",
    "destination",
    "departure_at",
    "load_lb",
    "interval_miles",
    "recommended_route_id",
    "reason",
    "notices",
    "routes",
}


@pytest.fixture(autouse=True)
def planning(monkeypatch):
    """Plan with the fake router and forecast, and the clock fixed at NOW."""

    def use(find=None, weather=None):
        def plan(trip_input):
            return plan_trip(
                trip_input, now=NOW, find=find or FakeFind(), weather=weather or FakeWeather()
            )

        monkeypatch.setattr("trips.views.plan_trip", plan)

    use()
    return use


def post(client, body=None, **kwargs):
    return client.post(
        "/api/trips", REQUEST if body is None else body, content_type="application/json", **kwargs
    )


def planned(client, planning=None, **setup) -> dict:
    if setup:
        planning(**setup)
    response = post(client)
    assert response.status_code == 201, response.json()
    return response.json()


# The planned trip ------------------------------------------------------------------------


def test_planning_a_trip_returns_201_and_the_spec_shape(client):
    response = post(client)

    assert response.status_code == 201
    trip = response.json()
    assert set(trip) == TRIP_KEYS
    assert len(trip["routes"]) == 3
    for route in trip["routes"]:
        assert set(route) == ROUTE_KEYS
        assert set(route["miles_by_level"]) == {"low", "moderate", "high", "severe", "no_travel"}
        assert route["geometry"]["type"] == "LineString"
        for checkpoint in route["checkpoints"]:
            assert set(checkpoint) == CHECKPOINT_KEYS


def test_the_trip_describes_what_was_asked(client):
    trip = post(client).json()

    assert uuid.UUID(trip["id"])
    assert trip["origin"] == REQUEST["origin"]
    assert trip["destination"] == REQUEST["destination"]
    assert trip["origin_time_zone"] == "America/Denver"
    assert trip["departure_at"] == "2026-12-24T13:00:00Z"
    assert (trip["load_lb"], trip["interval_miles"]) == (20_000, 25)
    assert trip["notices"] == []


def test_routes_come_best_first_with_ranks_one_to_three(client, planning):
    trip = planned(client, planning, weather=FakeWeather({40.0: SEVERE_WIND}))

    assert [r["rank"] for r in trip["routes"]] == [1, 2, 3]
    assert [r["travel_minutes"] for r in trip["routes"]] == [
        110,
        120,
        100,
    ]  # the stormy one is last


def test_the_recommended_route_is_the_first_one_and_the_reason_is_given(client, planning):
    trip = planned(client, planning, weather=FakeWeather({40.0: SEVERE_WIND}))

    assert trip["recommended_route_id"] == trip["routes"][0]["id"]
    assert trip["reason"].startswith("10 min longer than the fastest route")


def test_when_every_route_crosses_no_travel_weather_nothing_is_recommended(client, planning):
    trip = planned(client, planning, weather=FakeWeather(default=NO_TRAVEL_WIND))

    assert trip["recommended_route_id"] is None
    assert trip["reason"] == "Do not drive: every route crosses No Travel weather."
    assert len(trip["routes"]) == 3  # still shown, ranked


def test_a_route_with_no_travel_miles_is_not_recommended_even_if_it_is_first(client, planning):
    trip = planned(
        client,
        planning,
        weather=FakeWeather({40.0: NO_TRAVEL_WIND, 40.5: NO_TRAVEL_WIND, 41.0: NO_TRAVEL_WIND}),
    )

    assert trip["routes"][0]["miles_by_level"]["no_travel"] > 0
    assert trip["recommended_route_id"] is None


def test_each_route_reports_its_miles_by_level_and_average_risk(client, planning):
    trip = planned(client, planning, weather=FakeWeather({40.0: SEVERE_WIND, 41.0: CALM}))

    by_minutes = {r["travel_minutes"]: r for r in trip["routes"]}
    stormy, calm = by_minutes[100], by_minutes[120]
    assert stormy["average_risk"] == pytest.approx(4.0)  # all Severe
    assert stormy["miles_by_level"]["severe"] == pytest.approx(100)
    assert calm["average_risk"] == pytest.approx(1.0)
    assert calm["miles_by_level"]["low"] == pytest.approx(100)
    for route in trip["routes"]:
        assert sum(route["miles_by_level"].values()) == pytest.approx(route["distance_miles"])


def test_average_risk_is_weighted_by_miles(client, planning):
    # Severe (4) on the first half of the route's checkpoints and Low (1) on the rest.
    class HalfAndHalf(FakeWeather):
        def __call__(self, samples, *, now):
            self.calls.append((list(samples), now))
            from trips.services.weather import ForecastWeather

            return [
                ForecastWeather(SEVERE_WIND if lon < -100.9 else CALM, False)
                for _, lon, _ in samples
            ]

    find = FakeFind([east_route(100, lat=40.0, lon0=-102.0)])  # 100 miles is about 1.8 degrees
    trip = planned(client, planning, find=find, weather=HalfAndHalf())

    [route] = trip["routes"]
    assert 1.0 < route["average_risk"] < 4.0
    expected = (
        sum(
            {"low": 1, "moderate": 2, "high": 3, "severe": 4, "no_travel": 5}[level] * miles
            for level, miles in route["miles_by_level"].items()
        )
        / route["distance_miles"]
    )
    assert route["average_risk"] == pytest.approx(expected)


def test_checkpoints_are_in_order_with_names_for_levels(client, planning):
    trip = planned(client, planning, find=FakeFind([east_route(100, lon0=-105.0)]))

    [route] = trip["routes"]
    miles = [c["mile"] for c in route["checkpoints"]]
    assert miles == sorted(miles)
    assert [round(m) for m in miles] == [0, 25, 50, 75, 100]
    first = route["checkpoints"][0]
    assert (first["level"], first["wind_level"], first["rain_level"], first["snow_level"]) == (
        "low",
        "low",
        "low",
        "low",
    )
    assert first["eta"] == "2026-12-24T13:00:00Z"
    assert first["time_zone"] == "America/Denver"
    assert (first["wind_mph"], first["gust_mph"]) == (5, 8)


def test_a_checkpoints_level_is_the_worst_of_its_wind_rain_and_snow(client, planning):
    rainy = Weather(wind_mph=5, gust_mph=8, rain_in_per_hr=0.6, snow_in_per_hr=0.5)
    trip = planned(
        client, planning, find=FakeFind([east_route(100)]), weather=FakeWeather(default=rainy)
    )

    checkpoint = trip["routes"][0]["checkpoints"][0]

    assert checkpoint["level"] == "severe"
    assert checkpoint["rain_level"] == "severe"
    assert checkpoint["snow_level"] == "moderate"
    assert checkpoint["wind_level"] == "low"


def test_the_route_source_and_notices_are_passed_on(client, planning):
    find = FakeFind(sources=["provider", "provider", "generated"], fewer_than_three=True)

    trip = planned(client, planning, find=find, weather=FakeWeather(estimated=True))

    assert sorted(r["source"] for r in trip["routes"]) == ["generated", "provider", "provider"]
    assert trip["notices"] == ["fewer_than_three_routes", "weather_estimated"]


# Opening a trip again -----------------------------------------------------------------------


def test_a_planned_trip_can_be_opened_again_exactly_as_it_was(client):
    planned_trip = post(client).json()

    again = client.get(f"/api/trips/{planned_trip['id']}")

    assert again.status_code == 200
    assert again.json() == planned_trip


def test_a_trip_without_a_recommendation_reopens_without_one(client, planning):
    trip = planned(client, planning, weather=FakeWeather(default=NO_TRAVEL_WIND))

    again = client.get(f"/api/trips/{trip['id']}").json()

    assert again["recommended_route_id"] is None
    assert again == trip


def test_a_trip_that_does_not_exist_is_not_found(client):
    response = client.get(f"/api/trips/{uuid.uuid4()}")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


@pytest.mark.parametrize("trip_id", ["abc", "123", "not-a-uuid-at-all", "00000000-0000-0000-0000"])
def test_an_id_that_is_not_a_uuid_is_also_not_found_and_not_a_server_error(client, trip_id):
    response = client.get(f"/api/trips/{trip_id}")

    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


# Bad requests --------------------------------------------------------------------------------


def test_missing_fields_are_named_one_by_one(client):
    response = post(client, {"origin": REQUEST["origin"], "load_lb": 20_000})

    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "invalid_input"
    assert set(body["fields"]) == {"destination", "departure_local", "interval_miles"}


def test_a_problem_inside_a_place_names_the_place_and_the_part(client):
    bad = {**REQUEST, "origin": {**REQUEST["origin"], "lat": 70}}

    body = post(client, bad).json()

    assert body["code"] == "invalid_input"
    assert "origin.lat" in body["fields"]


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"load_lb": 80_001}, "load_lb"),
        ({"interval_miles": 15}, "interval_miles"),
        ({"departure_local": "tomorrow"}, "departure_local"),
        ({"surprise": 1}, "surprise"),
    ],
)
def test_each_bad_value_is_reported_against_its_field(client, change, field):
    body = post(client, {**REQUEST, **change}).json()

    assert field in body["fields"]


def test_a_body_that_is_not_json_is_a_clear_400(client):
    response = client.post("/api/trips", "{not json", content_type="application/json")

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_input"


def test_a_body_sent_as_a_form_is_a_clear_400(client):
    response = client.post("/api/trips", "a=1", content_type="application/x-www-form-urlencoded")

    assert response.status_code == 400
    assert response.json()["code"] == "invalid_input"


def test_a_problem_found_while_planning_is_reported_with_its_field(client, monkeypatch):
    def refuse(trip_input):
        raise InvalidInput(
            "The departure is in the past.", {"departure_local": "Pick a later time."}
        )

    monkeypatch.setattr("trips.views.plan_trip", refuse)

    response = post(client)

    assert response.status_code == 400
    assert response.json() == {
        "code": "invalid_input",
        "message": "The departure is in the past.",
        "fields": {"departure_local": "Pick a later time."},
    }


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (NoRouteFound(), 422, "no_route"),
        (BeyondForecast("The forecast ends first."), 422, "beyond_forecast"),
        (ProviderUnavailable("routing"), 503, "routing_unavailable"),
        (ProviderUnavailable("weather"), 503, "weather_unavailable"),
        (WeatherMissing(), 503, "weather_unavailable"),
    ],
)
def test_a_failure_while_planning_says_what_failed(client, monkeypatch, error, status, code):
    def fail(trip_input):
        raise error

    monkeypatch.setattr("trips.views.plan_trip", fail)

    response = post(client)

    assert response.status_code == status
    body = response.json()
    assert body["code"] == code
    assert body["message"]
    assert "fields" not in body


def test_planning_with_the_wrong_method_is_refused(client):
    assert client.get("/api/trips").status_code == 405
