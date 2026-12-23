"""Stand-ins for the routing and weather services, shared by the planner and API tests."""

from datetime import UTC, datetime

from providers.types import Place
from safety.risk import Weather
from trips.domain import CandidateRoute, RouteSet
from trips.services.weather import ForecastWeather
from trips.tests.routes import east_route

NOW = datetime(2026, 12, 23, 10, 0, tzinfo=UTC)
DENVER = Place("Denver, Colorado", 39.74, -104.98)
KANSAS_CITY = Place("Kansas City, Missouri", 39.10, -94.58)
CHICAGO = Place("Chicago, Illinois", 41.88, -87.63)

CALM = Weather(wind_mph=5, gust_mph=8, rain_in_per_hr=0, snow_in_per_hr=0)
MODERATE_WIND = Weather(28, 30, 0, 0)
SEVERE_WIND = Weather(50, 52, 0, 0)  # Severe, or No Travel with a load over 30,000 lb
NO_TRAVEL_WIND = Weather(60, 62, 0, 0)


def three_routes():
    """Three 100-mile routes on different parallels, fastest first: 100, 110 and 120 minutes."""
    return [
        east_route(100, travel_s=6_000, lat=40.0),
        east_route(100, travel_s=6_600, lat=40.5),
        east_route(100, travel_s=7_200, lat=41.0),
    ]


class FakeFind:
    """Stands in for the route finder and remembers how it was called."""

    def __init__(self, routes=None, *, fewer_than_three=False, sources=None):
        self.routes = routes if routes is not None else three_routes()
        self.fewer_than_three = fewer_than_three
        self.sources = sources or ["provider"] * len(self.routes)
        self.calls = []

    def __call__(self, origin, destination, gross_lb):
        self.calls.append((origin, destination, gross_lb))
        candidates = tuple(
            CandidateRoute(r, s) for r, s in zip(self.routes, self.sources, strict=True)
        )
        return RouteSet(candidates, self.fewer_than_three)


class FakeWeather:
    """Stands in for the forecast. Weather is chosen by the route's latitude, rounded to 0.1."""

    def __init__(self, by_lat=None, default=CALM, *, estimated=False, error=None):
        self.by_lat = by_lat or {}
        self.default = default
        self.estimated = estimated
        self.error = error
        self.calls = []

    def __call__(self, samples, *, now):
        self.calls.append((list(samples), now))
        if self.error:
            raise self.error
        return [
            ForecastWeather(self.by_lat.get(round(lat, 1), self.default), self.estimated)
            for lat, _, _ in samples
        ]
