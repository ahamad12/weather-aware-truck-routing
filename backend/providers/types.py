"""Plain data types that the provider adapters return. They know nothing about Django or `trips`."""

from dataclasses import dataclass
from datetime import datetime

# (latitude, longitude), in degrees.
LatLon = tuple[float, float]


@dataclass(frozen=True)
class ProgressMark:
    """How far along the route the truck is at one of the route's points."""

    point_index: int
    distance_m: float
    travel_s: float


@dataclass(frozen=True)
class ProviderRoute:
    """One truck route as the routing service returned it."""

    points: tuple[LatLon, ...]
    distance_m: float
    travel_s: float
    # Distance and time at some of the points, so an ETA needs no constant-speed assumption.
    progress: tuple[ProgressMark, ...]


@dataclass(frozen=True)
class Place:
    """A place the driver can pick, with exact coordinates."""

    name: str
    lat: float
    lon: float


@dataclass(frozen=True)
class HourlySeries:
    """Forecast for one place, one value per hour starting at `start` (UTC, a whole hour).

    A value is None where the forecast has a gap. Nothing here guesses, so a gap can never turn
    into calm weather. Wind and gusts are in mph, rain and snow in inches per hour.
    """

    start: datetime
    wind_mph: tuple[float | None, ...]
    gust_mph: tuple[float | None, ...]
    rain_in: tuple[float | None, ...]
    snow_in: tuple[float | None, ...]

    @property
    def hours(self) -> int:
        return len(self.wind_mph)
