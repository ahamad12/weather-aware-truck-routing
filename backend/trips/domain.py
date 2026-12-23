"""Plain data types shared by the services, built from what the provider adapters return."""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from providers.types import Place, ProviderRoute

RouteSource = Literal["provider", "generated"]


@dataclass(frozen=True)
class CandidateRoute:
    """A route we may show: one the routing service offered, or one we generated."""

    route: ProviderRoute
    source: RouteSource


@dataclass(frozen=True)
class RouteSet:
    """The routes chosen for a trip, fastest first."""

    routes: tuple[CandidateRoute, ...]
    # True when three distinct routes could not be found, so the driver is told.
    fewer_than_three: bool


@dataclass(frozen=True)
class PlannedCheckpoint:
    """A place along a route and when the truck gets there, before any weather is looked up."""

    mile: float
    lat: float
    lon: float
    eta: datetime


@dataclass(frozen=True)
class TripInput:
    """A validated request to plan a trip. The departure is still the driver's local time text."""

    origin: Place
    destination: Place
    departure_local: str
    load_lb: int
    interval_miles: int
