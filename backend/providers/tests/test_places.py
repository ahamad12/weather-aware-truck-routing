from urllib.parse import parse_qs

import httpx
import pytest

from providers.errors import ProviderUnavailable
from providers.places import search_places
from providers.types import Place

SECRET = "test-key-do-not-leak"


def result(municipality, state, lat, lon, entity="Municipality"):
    """One TomTom search result, with only the fields we read plus a few we ignore."""
    address = {"countrySubdivisionName": state, "countryCode": "US", "freeformAddress": "ignored"}
    if municipality:
        address["municipality"] = municipality
    return {
        "type": "Geography",
        "entityType": entity,
        "score": 2.6,
        "address": address,
        "position": {"lat": lat, "lon": lon},
    }


DENVER = result("Denver", "Colorado", 39.738453, -104.984853)
KANSAS_STATE = result(None, "Kansas", 38.484731, -98.380177, entity="CountrySubdivision")


def client_returning(results=None, status=200, capture=None):
    def handler(request):
        if capture is not None:
            capture.append(request)
        return httpx.Response(status, json={"results": [DENVER] if results is None else results})

    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def tomtom_key(settings):
    settings.TOMTOM_API_KEY = SECRET


def test_a_result_becomes_a_place_named_city_and_state():
    assert search_places("denv", client=client_returning()) == [
        Place("Denver, Colorado", 39.738453, -104.984853)
    ]


def test_results_that_are_not_a_city_or_town_are_left_out():
    found = search_places("kansas", client=client_returning([KANSAS_STATE, DENVER]))

    assert [p.name for p in found] == ["Denver, Colorado"]


def test_no_results_is_an_empty_list_not_an_error():
    assert search_places("zzzzzz", client=client_returning([])) == []


def test_request_asks_for_us_typeahead_matches_and_encodes_the_text():
    seen = []
    search_places("saint/louis mo", client=client_returning(capture=seen))

    request = seen[0]
    query = parse_qs(request.url.query.decode())
    # A slash in what the driver typed must not become part of the URL path.
    assert request.url.raw_path.split(b"?")[0].endswith(b"/saint%2Flouis%20mo.json")
    assert query["typeahead"] == ["true"]
    assert query["countrySet"] == ["US"]
    assert query["idxSet"] == ["Geo"]
    assert query["key"] == [SECRET]


@pytest.mark.parametrize("status", [400, 403, 429, 500])
def test_refusals_and_outages_mean_unavailable(status):
    with pytest.raises(ProviderUnavailable) as raised:
        search_places("denv", client=client_returning(status=status))

    assert raised.value.service == "places"


def test_a_timeout_is_unavailable_and_does_not_leak_the_key():
    def handler(request):
        raise httpx.ConnectTimeout("timed out", request=request)

    client = httpx.Client(transport=httpx.MockTransport(handler))

    with pytest.raises(ProviderUnavailable) as raised:
        search_places("denv", client=client)

    assert SECRET not in str(raised.value)
    assert raised.value.__suppress_context__


def test_a_missing_key_is_unavailable(settings):
    settings.TOMTOM_API_KEY = ""

    with pytest.raises(ProviderUnavailable):
        search_places("denv", client=client_returning())


def test_an_unreadable_response_is_unavailable():
    with pytest.raises(ProviderUnavailable):
        search_places("denv", client=client_returning([{"position": {}}]))
