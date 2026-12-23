"""Place suggestions from TomTom."""

import logging
from urllib.parse import quote

import httpx
from django.conf import settings

from . import http
from .errors import ProviderUnavailable
from .types import Place

logger = logging.getLogger(__name__)

SERVICE = "places"
SEARCH_URL = "https://api.tomtom.com/search/2/search"
# More than the 5 we show, because the service filters out places outside the lower 48 states.
RESULT_LIMIT = 15


def search_places(query: str, *, client: httpx.Client | None = None) -> list[Place]:
    """US cities and towns matching what the driver has typed so far, best match first.

    Not limited to the lower 48 states: that is the caller's rule, not the provider's.
    """
    if not settings.TOMTOM_API_KEY:
        raise ProviderUnavailable(SERVICE)

    # `safe=""` so a slash in the text cannot become part of the URL path.
    url = f"{SEARCH_URL}/{quote(query, safe='')}.json"
    params = {
        "key": settings.TOMTOM_API_KEY,
        "typeahead": "true",
        "countrySet": "US",
        # Geographies only: cities, towns and neighbourhoods, not street addresses or shops.
        "idxSet": "Geo",
        "limit": RESULT_LIMIT,
    }
    response = http.get(SERVICE, url, params, client)
    if response.status_code != 200:
        logger.warning("TomTom search answered with status %s", response.status_code)
        raise ProviderUnavailable(SERVICE)

    try:
        return [
            place
            for item in response.json()["results"]
            if (place := _parse_place(item)) is not None
        ]
    except (ValueError, KeyError, TypeError):
        logger.warning("TomTom search answered with a response we could not read")
        raise ProviderUnavailable(SERVICE) from None


def _parse_place(item: dict) -> Place | None:
    address = item["address"]
    city = address.get("municipality")
    if not city:
        return None  # a state or county, which is too big to start a trip from
    return Place(
        name=f"{city}, {address['countrySubdivisionName']}",
        lat=item["position"]["lat"],
        lon=item["position"]["lon"],
    )
