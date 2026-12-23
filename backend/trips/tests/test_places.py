import pytest

from providers.errors import ProviderUnavailable
from providers.types import Place
from trips.services.places import MAX_SUGGESTIONS, suggest_places

DENVER = Place("Denver, Colorado", 39.74, -104.98)
ANCHORAGE = Place("Anchorage, Alaska", 61.22, -149.90)
HONOLULU = Place("Honolulu, Hawaii", 21.31, -157.86)
SAN_JUAN = Place("San Juan, Puerto Rico", 18.47, -66.11)


def searching(*places):
    return lambda query: list(places)


def test_places_outside_the_lower_48_states_are_dropped():
    found = suggest_places("an", search=searching(ANCHORAGE, DENVER, HONOLULU, SAN_JUAN))

    assert found == [DENVER]


@pytest.mark.parametrize(
    "place",
    [
        Place("South edge", 24.0, -100.0),
        Place("North edge", 50.0, -100.0),
        Place("West edge", 40.0, -125.0),
        Place("East edge", 40.0, -66.0),
    ],
)
def test_the_edges_of_the_lower_48_box_are_included(place):
    assert suggest_places("x", search=searching(place)) == [place]


def test_the_same_name_is_shown_once_with_the_best_match_first():
    twin = Place("Denver, Colorado", 39.75, -104.99)

    assert suggest_places("denv", search=searching(DENVER, twin)) == [DENVER]


def test_at_most_five_suggestions_are_returned_in_order():
    many = [Place(f"Town {i}, Ohio", 40.0, -83.0) for i in range(9)]

    found = suggest_places("town", search=searching(*many))

    assert MAX_SUGGESTIONS == 5
    assert found == many[:5]


def test_the_text_is_passed_on_unchanged():
    seen = []

    def search(query):
        seen.append(query)
        return []

    assert suggest_places("kansas ci", search=search) == []
    assert seen == ["kansas ci"]


# The /api/places endpoint ----------------------------------------------------------------------


def test_places_endpoint_lists_suggestions(client, monkeypatch):
    monkeypatch.setattr("trips.views.suggest_places", lambda query: [DENVER])

    response = client.get("/api/places", {"q": "denv"})

    assert response.status_code == 200
    assert response.json() == [{"name": "Denver, Colorado", "lat": 39.74, "lon": -104.98}]


@pytest.mark.parametrize("params", [{}, {"q": ""}, {"q": "de"}, {"q": "  d  "}, {"q": "x" * 201}])
def test_places_endpoint_refuses_missing_or_badly_sized_text(client, monkeypatch, params):
    monkeypatch.setattr("trips.views.suggest_places", lambda query: pytest.fail("must not search"))

    response = client.get("/api/places", params)

    assert response.status_code == 400
    body = response.json()
    assert body["code"] == "invalid_input"
    assert "q" in body["fields"]


def test_places_endpoint_says_what_failed_when_the_service_is_down(client, monkeypatch):
    def down(query):
        raise ProviderUnavailable("places")

    monkeypatch.setattr("trips.views.suggest_places", down)

    response = client.get("/api/places", {"q": "denv"})

    assert response.status_code == 503
    assert response.json() == {
        "code": "places_unavailable",
        "message": "The places service is not available right now.",
    }
