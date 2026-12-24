"""Suggest places for the trip form."""

from collections.abc import Callable

from providers.places import search_places
from providers.types import Place

MAX_SUGGESTIONS = 5
# The lower 48 states, as a box (R3). It also takes in parts of Canada and Mexico, which the
# routing service will refuse if someone picks them. Trip requests are held to the same box, which
# matches the Place schema in spec/openapi.yaml.
MIN_LAT, MAX_LAT = 24.0, 50.0
MIN_LON, MAX_LON = -125.0, -66.0


def suggest_places(
    query: str, *, search: Callable[[str], list[Place]] = search_places
) -> list[Place]:
    """Up to 5 places in the lower 48 states, best match first, each name shown once."""
    seen: set[str] = set()
    suggestions: list[Place] = []
    for place in search(query):
        if not (MIN_LAT <= place.lat <= MAX_LAT and MIN_LON <= place.lon <= MAX_LON):
            continue
        if place.name in seen:
            continue
        seen.add(place.name)
        suggestions.append(place)
        if len(suggestions) == MAX_SUGGESTIONS:
            break
    return suggestions
