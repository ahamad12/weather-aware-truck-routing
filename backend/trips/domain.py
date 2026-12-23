"""Plain data types shared by the services, built from what the provider adapters return."""

from dataclasses import dataclass
from typing import Literal

from providers.types import ProviderRoute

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
