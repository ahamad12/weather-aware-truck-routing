import json
from pathlib import Path
from urllib.parse import parse_qs

import httpx
import pytest

from providers.errors import NoRouteFound, ProviderUnavailable
from providers.routing import LB_TO_KG, fetch_truck_routes

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "tomtom_routes.json").read_text())
KANSAS_CITY = (39.0997, -94.5786)
ST_LOUIS = (38.627, -90.1994)
SECRET = "test-key-do-not-leak"


def client_returning(status=200, body=None, capture=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if capture is not None:
            capture.append(request)
        return httpx.Response(status, json=FIXTURE if body is None else body)

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def tomtom_key(settings):
    settings.TOMTOM_API_KEY = SECRET


def test_parses_every_route():
    routes = fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning())

    assert len(routes) == 2
    first = routes[0]
    assert first.distance_m == 399_606
    assert first.travel_s == 13_498
    assert first.points[0] == (39.0997, -94.57856)
    assert len(first.points) == 27


def test_progress_marks_keep_time_along_the_route():
    first = fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning())[0]

    assert first.progress[0].point_index == 0
    assert first.progress[0].travel_s == 0
    assert first.progress[-1].point_index == len(first.points) - 1
    assert first.progress[-1].travel_s == first.travel_s
    times = [mark.travel_s for mark in first.progress]
    assert times == sorted(times)


def test_request_is_a_truck_request_with_weight_in_kilograms():
    seen = []
    fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(capture=seen))

    request = seen[0]
    query = parse_qs(request.url.query.decode())
    assert request.url.path.endswith("/39.0997,-94.5786:38.627,-90.1994/json")
    assert query["travelMode"] == ["truck"]
    assert query["vehicleCommercial"] == ["true"]
    assert query["vehicleWeight"] == [str(round(70_000 * LB_TO_KG))]
    assert query["maxAlternatives"] == ["5"]
    assert query["traffic"] == ["false"]
    # TomTom wants the option repeated, not comma-separated.
    assert query["extendedRouteRepresentation"] == ["distance", "travelTime"]
    assert query["key"] == [SECRET]


def test_via_point_goes_between_origin_and_destination():
    seen = []
    via = (39.2, -92.3)
    fetch_truck_routes(
        KANSAS_CITY, ST_LOUIS, 70_000, via=via, client=client_returning(capture=seen)
    )

    assert seen[0].url.path.endswith("/39.0997,-94.5786:39.2,-92.3:38.627,-90.1994/json")


def test_legs_are_joined_and_progress_indexes_stay_valid():
    leg = FIXTURE["routes"][0]["legs"][0]
    # TomTom repeats the via point as the last point of one leg and the first of the next.
    two_legs = {
        "routes": [
            {
                "summary": {"lengthInMeters": 10, "travelTimeInSeconds": 20},
                "legs": [{"points": leg["points"][:5]}, {"points": leg["points"][4:8]}],
                "progress": [
                    {"pointIndex": 0, "travelTimeInSeconds": 0, "distanceInMeters": 0},
                    {"pointIndex": 8, "travelTimeInSeconds": 20, "distanceInMeters": 10},
                ],
            }
        ]
    }
    route = fetch_truck_routes(
        KANSAS_CITY, ST_LOUIS, 70_000, via=(39.2, -92.3), client=client_returning(body=two_legs)
    )[0]

    assert len(route.points) == 9
    assert route.progress[-1].point_index == len(route.points) - 1


def test_no_routes_in_a_good_response_means_no_route():
    with pytest.raises(NoRouteFound):
        fetch_truck_routes(
            KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(body={"routes": []})
        )


def test_tomtom_no_route_error_means_no_route():
    body = {"detailedError": {"code": "NO_ROUTE_FOUND", "message": "no route"}}
    with pytest.raises(NoRouteFound):
        fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(400, body))


@pytest.mark.parametrize("body", [{"detailedError": "oops"}, {"detailedError": None}, [], "oops"])
def test_a_refusal_in_an_unknown_shape_means_unavailable(body):
    with pytest.raises(ProviderUnavailable):
        fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(400, body))


@pytest.mark.parametrize("status", [403, 429, 500, 503])
def test_refusals_and_outages_mean_unavailable(status):
    with pytest.raises(ProviderUnavailable) as raised:
        fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(status, {}))

    assert raised.value.service == "routing"


def test_timeout_means_unavailable_and_the_key_is_not_in_the_message():
    def handler(request):
        raise httpx.ReadTimeout("timed out", request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))

    with pytest.raises(ProviderUnavailable) as raised:
        fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client)

    assert SECRET not in str(raised.value)
    # `from None` hides the original error, whose text would include the request URL and key.
    assert raised.value.__cause__ is None
    assert raised.value.__suppress_context__


def test_a_missing_key_is_unavailable_not_a_crash(settings):
    settings.TOMTOM_API_KEY = ""

    with pytest.raises(ProviderUnavailable):
        fetch_truck_routes(KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning())


def test_unreadable_response_means_unavailable():
    with pytest.raises(ProviderUnavailable):
        fetch_truck_routes(
            KANSAS_CITY, ST_LOUIS, 70_000, client=client_returning(body={"routes": [{"legs": []}]})
        )
