"""Truck routes from TomTom (see docs/routing-test.md)."""

import logging

import httpx
from django.conf import settings

from . import http
from .errors import NoRouteFound, ProviderUnavailable
from .types import LatLon, ProgressMark, ProviderRoute

logger = logging.getLogger(__name__)

SERVICE = "routing"
CALCULATE_ROUTE_URL = "https://api.tomtom.com/routing/1/calculateRoute"
LB_TO_KG = 0.45359237
# Truck size used in the routing test, in metres.
TRUCK_LENGTH_M = 22
TRUCK_WIDTH_M = 2.6
TRUCK_HEIGHT_M = 4.11
MAX_ALTERNATIVES = 5


def fetch_truck_routes(
    origin: LatLon,
    destination: LatLon,
    gross_lb: float,
    *,
    via: LatLon | None = None,
    max_alternatives: int = MAX_ALTERNATIVES,
    client: httpx.Client | None = None,
) -> list[ProviderRoute]:
    """Ask TomTom for truck routes, fastest first.

    `gross_lb` is the load plus the empty truck. TomTom may return fewer routes than asked for.
    With `via`, every route passes through that point.
    """
    if not settings.TOMTOM_API_KEY:
        raise ProviderUnavailable(SERVICE)

    stops = [origin, *([via] if via else []), destination]
    url = f"{CALCULATE_ROUTE_URL}/{':'.join(f'{lat},{lon}' for lat, lon in stops)}/json"
    params = {
        "key": settings.TOMTOM_API_KEY,
        "travelMode": "truck",
        "vehicleCommercial": "true",
        "vehicleWeight": round(gross_lb * LB_TO_KG),
        "vehicleLength": TRUCK_LENGTH_M,
        "vehicleWidth": TRUCK_WIDTH_M,
        "vehicleHeight": TRUCK_HEIGHT_M,
        "traffic": "false",
        "maxAlternatives": max_alternatives,
        "routeRepresentation": "polyline",
        # Gives `progress`: distance and time at points along the route. TomTom wants the option
        # repeated, not comma-separated.
        "extendedRouteRepresentation": ["distance", "travelTime"],
    }

    response = http.get(SERVICE, url, params, client)
    return _parse(response)


def _parse(response: httpx.Response) -> list[ProviderRoute]:
    if response.status_code != 200:
        if response.status_code == 400 and _is_no_route(response):
            raise NoRouteFound
        # 403 and 429 mean our key or quota is refused. 5xx is TomTom itself failing.
        logger.warning("TomTom routing answered with status %s", response.status_code)
        raise ProviderUnavailable(SERVICE)

    try:
        routes = response.json()["routes"]
        if not routes:
            raise NoRouteFound
        return [_parse_route(route) for route in routes]
    except (ValueError, KeyError, TypeError, IndexError):
        logger.warning("TomTom routing answered with a response we could not read")
        raise ProviderUnavailable(SERVICE) from None


def _parse_route(route: dict) -> ProviderRoute:
    # A route through a via point has one leg per stop. Keep every point, including the repeated
    # one where legs meet, so `progress` point indexes still line up.
    points = tuple((p["latitude"], p["longitude"]) for leg in route["legs"] for p in leg["points"])
    if len(points) < 2:
        raise ValueError("route has fewer than two points")
    progress = tuple(
        ProgressMark(m["pointIndex"], m["distanceInMeters"], m["travelTimeInSeconds"])
        for m in route["progress"]
    )
    summary = route["summary"]
    return ProviderRoute(
        points=points,
        distance_m=summary["lengthInMeters"],
        travel_s=summary["travelTimeInSeconds"],
        progress=progress,
    )


def _is_no_route(response: httpx.Response) -> bool:
    try:
        error = response.json()["detailedError"]
        text = f"{error.get('code', '')} {error.get('message', '')}".upper()
    except (ValueError, KeyError, TypeError, AttributeError):
        return False
    return "NO_ROUTE" in text or "MAP_MATCH" in text
