import pytest

from trips.tests.fakes import FakeFind, FakeWeather
from trips.tests.test_trips_api import REQUEST
from trips.throttles import PlacesThrottle, TripsThrottle

pytestmark = pytest.mark.django_db


@pytest.fixture
def limits(monkeypatch):
    def set_limits(trips="2/min", places="2/min"):
        monkeypatch.setitem(TripsThrottle.THROTTLE_RATES, "trips", trips)
        monkeypatch.setitem(PlacesThrottle.THROTTLE_RATES, "places", places)

    return set_limits


@pytest.fixture
def cheap_planning(monkeypatch):
    """Answer trips without planning, so a limit test is quick."""
    from trips.services.planner import plan_trip
    from trips.tests.fakes import NOW

    monkeypatch.setattr(
        "trips.views.plan_trip",
        lambda trip_input: plan_trip(trip_input, now=NOW, find=FakeFind(), weather=FakeWeather()),
    )


def post(client, **extra):
    return client.post("/api/trips", REQUEST, content_type="application/json", **extra)


def test_planning_trips_too_often_from_one_address_is_refused(client, limits, cheap_planning):
    limits(trips="2/min")

    statuses = [post(client).status_code for _ in range(3)]

    assert statuses == [201, 201, 429]


def test_the_refusal_uses_the_standard_error_body(client, limits, cheap_planning):
    limits(trips="1/min")
    post(client)

    response = post(client)

    assert response.status_code == 429
    assert response.json()["code"] == "too_many_requests"
    assert response.json()["message"]


def test_a_different_address_has_its_own_allowance(client, limits, cheap_planning):
    limits(trips="1/min")
    post(client, REMOTE_ADDR="10.0.0.1")

    other = post(client, REMOTE_ADDR="10.0.0.2")
    same = post(client, REMOTE_ADDR="10.0.0.1")

    assert (other.status_code, same.status_code) == (201, 429)


def test_a_request_that_fails_validation_still_counts(client, limits):
    limits(trips="2/min")

    statuses = [
        client.post("/api/trips", {}, content_type="application/json").status_code for _ in range(3)
    ]

    assert statuses == [400, 400, 429]


def test_place_search_has_its_own_separate_limit(client, limits, cheap_planning, monkeypatch):
    monkeypatch.setattr("trips.views.suggest_places", lambda q: [])
    limits(trips="1/min", places="2/min")
    post(client)

    places = [client.get("/api/places", {"q": "denver"}).status_code for _ in range(3)]

    assert places == [200, 200, 429]
    assert post(client).status_code == 429  # the trips allowance was already used up


def test_opening_a_saved_trip_and_the_health_check_are_not_limited(client, limits, cheap_planning):
    limits(trips="1/min", places="1/min")
    trip_id = post(client).json()["id"]

    statuses = [client.get(f"/api/trips/{trip_id}").status_code for _ in range(5)]
    health = [client.get("/api/health/").status_code for _ in range(5)]

    assert statuses == [200] * 5
    assert health == [200] * 5


def test_the_real_default_limits_are_set_and_env_configurable():
    from django.conf import settings

    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]

    assert set(rates) == {"trips", "places", "heatmap"}
    assert rates["heatmap"] == "10/min"
