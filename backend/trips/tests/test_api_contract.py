"""Check real responses against spec/openapi.yaml, so the code and the spec cannot drift apart."""

import copy
from pathlib import Path

import pytest
import yaml
from jsonschema import Draft202012Validator, FormatChecker, ValidationError
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from providers.errors import NoRouteFound, ProviderUnavailable
from providers.types import Place
from trips.exceptions import BeyondForecast
from trips.services.planner import plan_trip
from trips.tests.fakes import NOW, SEVERE_WIND, FakeFind, FakeWeather
from trips.tests.test_trips_api import REQUEST
from trips.throttles import TripsThrottle

pytestmark = pytest.mark.django_db

SPEC = yaml.safe_load(Path(__file__).parents[3].joinpath("spec", "openapi.yaml").read_text("utf-8"))
SPEC_URI = "urn:truck-routing-spec"
REGISTRY = Registry().with_resource(SPEC_URI, Resource.from_contents(SPEC, DRAFT202012))


def _follow(node: dict) -> dict:
    """Resolve a `$ref` such as `#/components/responses/NotFound` inside the spec."""
    while "$ref" in node:
        target = SPEC
        for part in node["$ref"].removeprefix("#/").split("/"):
            target = target[part]
        node = target
    return node


def _point_into_spec(node):
    """Copy a schema so each `$ref` (such as `#/components/schemas/Place`) names the whole spec."""
    if isinstance(node, dict):
        return {
            key: f"{SPEC_URI}{value}" if key == "$ref" else _point_into_spec(value)
            for key, value in node.items()
        }
    if isinstance(node, list):
        return [_point_into_spec(item) for item in node]
    return node


def validator_for(path: str, method: str, status: int) -> Draft202012Validator:
    """A validator for the body the spec promises for this call and status."""
    operation = SPEC["paths"][path][method]
    response = _follow(operation["responses"][str(status)])
    schema = _point_into_spec(response["content"]["application/json"]["schema"])
    return Draft202012Validator(schema, registry=REGISTRY, format_checker=FormatChecker())


def check(response, path: str, method: str, status: int) -> None:
    assert response.status_code == status, response.content
    validator_for(path, method, status).validate(response.json())


@pytest.fixture(autouse=True)
def planning(monkeypatch):
    def use(find=None, weather=None, error=None):
        def plan(trip_input):
            if error:
                raise error
            return plan_trip(
                trip_input, now=NOW, find=find or FakeFind(), weather=weather or FakeWeather()
            )

        monkeypatch.setattr("trips.views.plan_trip", plan)

    use()
    return use


def post(client, body=None):
    return client.post(
        "/api/trips", REQUEST if body is None else body, content_type="application/json"
    )


# POST /trips ---------------------------------------------------------------------------------


def test_a_planned_trip_matches_the_spec(client):
    check(post(client), "/trips", "post", 201)


def test_a_planned_trip_with_every_notice_and_a_generated_route_matches_the_spec(client, planning):
    planning(
        find=FakeFind(sources=["provider", "generated", "provider"], fewer_than_three=True),
        weather=FakeWeather(estimated=True),
    )

    response = client.post(
        "/api/trips", {**REQUEST, "load_lb": 60_000}, content_type="application/json"
    )

    check(response, "/trips", "post", 201)
    assert len(response.json()["notices"]) == 3


def test_a_trip_with_no_recommendation_matches_the_spec(client, planning):
    planning(weather=FakeWeather(default=SEVERE_WIND), find=FakeFind())
    response = client.post(
        "/api/trips", {**REQUEST, "load_lb": 40_000}, content_type="application/json"
    )

    check(response, "/trips", "post", 201)
    assert response.json()["recommended_route_id"] is None


def test_a_trip_with_one_route_matches_the_spec(client, planning):
    from trips.tests.routes import east_route

    planning(find=FakeFind([east_route(100)], fewer_than_three=True))

    check(post(client), "/trips", "post", 201)


def test_a_bad_request_matches_the_spec(client):
    check(post(client, {"load_lb": 99_999}), "/trips", "post", 400)


def test_a_body_that_is_not_json_matches_the_spec(client):
    response = client.post("/api/trips", "{nope", content_type="application/json")

    check(response, "/trips", "post", 400)


@pytest.mark.parametrize("error", [NoRouteFound(), BeyondForecast("The forecast ends first.")])
def test_a_trip_that_cannot_be_planned_matches_the_spec(client, planning, error):
    planning(error=error)

    check(post(client), "/trips", "post", 422)


@pytest.mark.parametrize("service", ["routing", "weather"])
def test_a_failing_outside_service_matches_the_spec(client, planning, service):
    planning(error=ProviderUnavailable(service))

    check(post(client), "/trips", "post", 503)


def test_being_rate_limited_matches_the_spec(client, monkeypatch):
    monkeypatch.setitem(TripsThrottle.THROTTLE_RATES, "trips", "1/min")
    post(client)

    check(post(client), "/trips", "post", 429)


# GET /trips/{id} ----------------------------------------------------------------------------


def test_an_opened_trip_matches_the_spec(client):
    trip_id = post(client).json()["id"]

    check(client.get(f"/api/trips/{trip_id}"), "/trips/{trip_id}", "get", 200)


def test_a_missing_trip_matches_the_spec(client):
    check(
        client.get("/api/trips/00000000-0000-4000-8000-000000000000"),
        "/trips/{trip_id}",
        "get",
        404,
    )


# GET /trips/{id}/heatmap -------------------------------------------------------------------


@pytest.fixture
def heatmap_forecast(monkeypatch):
    from trips.services.heatmap import build_heatmap
    from trips.tests.test_heatmap import FakeForecast

    def use(**kwargs):
        fake = FakeForecast(**kwargs)
        monkeypatch.setattr(
            "trips.views.build_heatmap", lambda trip: build_heatmap(trip, now=NOW, fetch=fake)
        )

    use()
    return use


def test_a_heatmap_matches_the_spec(client, heatmap_forecast):
    trip_id = post(client).json()["id"]

    check(client.get(f"/api/trips/{trip_id}/heatmap"), "/trips/{trip_id}/heatmap", "get", 200)


def test_a_heatmap_with_empty_cells_matches_the_spec(client, heatmap_forecast):
    heatmap_forecast(gaps={20, 21, 22, 23})
    trip_id = post(client).json()["id"]

    response = client.get(f"/api/trips/{trip_id}/heatmap")

    check(response, "/trips/{trip_id}/heatmap", "get", 200)
    assert None in response.json()["risk"][22]


def test_a_missing_trips_heatmap_matches_the_spec(client, heatmap_forecast):
    check(
        client.get("/api/trips/00000000-0000-4000-8000-000000000000/heatmap"),
        "/trips/{trip_id}/heatmap",
        "get",
        404,
    )


def test_a_failing_forecast_for_a_heatmap_matches_the_spec(client, monkeypatch, heatmap_forecast):
    trip_id = post(client).json()["id"]

    def fail(trip):
        raise ProviderUnavailable("weather")

    monkeypatch.setattr("trips.views.build_heatmap", fail)

    check(client.get(f"/api/trips/{trip_id}/heatmap"), "/trips/{trip_id}/heatmap", "get", 503)


def test_being_rate_limited_for_a_heatmap_matches_the_spec(client, monkeypatch, heatmap_forecast):
    from trips.throttles import HeatmapThrottle

    monkeypatch.setitem(HeatmapThrottle.THROTTLE_RATES, "heatmap", "1/min")
    trip_id = post(client).json()["id"]
    client.get(f"/api/trips/{trip_id}/heatmap")

    check(client.get(f"/api/trips/{trip_id}/heatmap"), "/trips/{trip_id}/heatmap", "get", 429)


# GET /places --------------------------------------------------------------------------------


def test_place_suggestions_match_the_spec(client, monkeypatch):
    found = [
        Place("Denver, Colorado", 39.74, -104.98),
        Place("Denver, North Carolina", 35.5, -81.0),
    ]
    monkeypatch.setattr("trips.views.suggest_places", lambda q: found)

    check(client.get("/api/places", {"q": "denv"}), "/places", "get", 200)


def test_no_place_suggestions_match_the_spec(client, monkeypatch):
    monkeypatch.setattr("trips.views.suggest_places", lambda q: [])

    check(client.get("/api/places", {"q": "zzzz"}), "/places", "get", 200)


def test_a_too_short_place_search_matches_the_spec(client):
    check(client.get("/api/places", {"q": "de"}), "/places", "get", 400)


def test_a_failing_place_search_matches_the_spec(client, monkeypatch):
    def fail(q):
        raise ProviderUnavailable("places")

    monkeypatch.setattr("trips.views.suggest_places", fail)

    check(client.get("/api/places", {"q": "denver"}), "/places", "get", 503)


# The check itself has teeth -----------------------------------------------------------------


@pytest.fixture
def real_trip(client):
    return post(client).json()


def broken(trip: dict, change) -> dict:
    trip = copy.deepcopy(trip)
    change(trip)
    return trip


@pytest.mark.parametrize(
    "change",
    [
        lambda t: t.pop("reason"),
        lambda t: t.update(extra="x"),
        lambda t: t.update(id="not-a-uuid"),
        lambda t: t.update(interval_miles=15),
        lambda t: t.update(recommended_route_id="1"),
        lambda t: t["routes"][0].pop("geometry"),
        lambda t: t["routes"][0].update(rank=4),
        lambda t: t["routes"][0].update(average_risk=6),
        lambda t: t["routes"][0]["miles_by_level"].pop("no_travel"),
        lambda t: t["routes"][0]["checkpoints"][0].update(level="extreme"),
        lambda t: t["routes"][0]["checkpoints"][0].update(eta="tomorrow"),
        lambda t: t["notices"].append("made_up_notice"),
        lambda t: t["origin"].update(lat=70),
    ],
)
def test_the_spec_check_rejects_a_trip_that_breaks_it(real_trip, change):
    validator = validator_for("/trips", "post", 201)

    validator.validate(real_trip)  # the real one is fine
    with pytest.raises(ValidationError):
        validator.validate(broken(real_trip, change))
