"""Run the trip planning steps in order.

departure time -> routes -> checkpoints and ETAs -> weather -> risk -> ranking -> saved trip
"""

from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from typing import NamedTuple

from django.db import transaction

from safety.ranking import (
    Recommendation,
    RouteSummary,
    ScoredCheckpoint,
    recommend,
    summarise_route,
)
from safety.risk import RiskAssessment, RiskLevel, Weather, assess

from ..domain import CandidateRoute, PlannedCheckpoint, RouteSet, TripInput
from ..exceptions import BeyondForecast, InvalidInput
from ..models import Checkpoint, Route, Trip
from .geometry import haversine_m, simplify_line
from .routing import find_routes
from .sampling import METRES_PER_MILE, place_checkpoints
from .timezones import local_to_utc, time_zone_at
from .weather import ForecastWeather, forecast_last_hour, weather_at

# The router needs the whole truck, and the brief gives only the load (R6, an assumption).
EMPTY_TRUCK_LB = 35_000
MAX_GROSS_LB = 80_000
# Places closer than this are the same place as far as a trip is concerned.
MIN_TRIP_MILES = 1
# The saved line is for drawing only (spec/data-model.md).
MAX_GEOMETRY_POINTS = 2_000

FindRoutes = Callable[[tuple[float, float], tuple[float, float], float], RouteSet]
GetWeather = Callable[..., list[ForecastWeather]]


def plan_trip(
    trip_input: TripInput,
    *,
    now: datetime | None = None,
    find: FindRoutes = find_routes,
    weather: GetWeather = weather_at,
) -> Trip:
    """Plan, score and rank the routes for a trip, and save it.

    Raises `InvalidInput` for a request that cannot be planned, `BeyondForecast` if the weather
    forecast does not reach the trip, and the routing and weather errors for a service that fails.
    Nothing is saved unless every step works.
    """
    now = now or datetime.now(UTC)
    origin, destination = trip_input.origin, trip_input.destination

    if haversine_m((origin.lat, origin.lon), (destination.lat, destination.lon)) < (
        MIN_TRIP_MILES * METRES_PER_MILE
    ):
        raise InvalidInput(
            "The origin and destination are the same place.",
            {"destination": "Pick a destination at least a mile from the origin."},
        )

    departure_at, origin_zone = _departure(trip_input, now)

    gross_lb = trip_input.load_lb + EMPTY_TRUCK_LB
    route_set = find((origin.lat, origin.lon), (destination.lat, destination.lon), gross_lb)
    candidates = route_set.routes
    checkpoints = [
        place_checkpoints(c.route, trip_input.interval_miles, departure_at) for c in candidates
    ]

    # One request for every checkpoint of every route, so places the routes share are fetched once.
    samples = [
        (cp.lat, cp.lon, cp.eta) for route_checkpoints in checkpoints for cp in route_checkpoints
    ]
    forecasts = weather(samples, now=now)

    stops, summaries = _score(candidates, checkpoints, forecasts, trip_input.load_lb)
    recommendation = recommend(summaries)

    notices = _notices(route_set, gross_lb, forecasts)
    return _save(trip_input, departure_at, origin_zone, candidates, stops, recommendation, notices)


def _departure(trip_input: TripInput, now: datetime) -> tuple[datetime, str]:
    """The departure in UTC and the origin's time zone, or an error if it cannot be used."""
    origin = trip_input.origin
    try:
        origin_zone = time_zone_at(origin.lat, origin.lon)
    except ValueError:
        raise InvalidInput(
            "The origin is not on land.", {"origin": "Pick a place on land."}
        ) from None

    departure_at = local_to_utc(trip_input.departure_local, origin_zone)
    # Minute precision, so a departure typed as "now" is still allowed a few seconds later.
    if departure_at < now.replace(second=0, microsecond=0):
        raise InvalidInput(
            "The departure is in the past.", {"departure_local": "Pick a time that has not passed."}
        )
    # Stop before the slow routing request if the forecast cannot reach the trip at all.
    if departure_at > forecast_last_hour(now):
        raise BeyondForecast(
            "The weather forecast does not reach that far ahead. Choose an earlier departure."
        )
    return departure_at, origin_zone


class _Stop(NamedTuple):
    """A checkpoint with the weather forecast for it and how risky that weather is."""

    checkpoint: PlannedCheckpoint
    weather: Weather
    assessment: RiskAssessment


def _score(
    candidates: Sequence[CandidateRoute],
    checkpoints: Sequence[Sequence[PlannedCheckpoint]],
    forecasts: Sequence[ForecastWeather],
    load_lb: int,
) -> tuple[list[list[_Stop]], list[RouteSummary]]:
    """Assess the weather at every checkpoint, then summarise each route by risk."""
    routes: list[list[_Stop]] = []
    summaries: list[RouteSummary] = []
    start = 0
    for index, (candidate, route_checkpoints) in enumerate(
        zip(candidates, checkpoints, strict=True)
    ):
        mine = forecasts[start : start + len(route_checkpoints)]
        start += len(route_checkpoints)
        stops = [
            _Stop(cp, forecast.weather, assess(forecast.weather, load_lb))
            for cp, forecast in zip(route_checkpoints, mine, strict=True)
        ]
        routes.append(stops)
        # The id is the position in fastest-first order, so a complete tie keeps that order.
        summaries.append(
            summarise_route(
                str(index),
                candidate.route.travel_s / 60,
                [ScoredCheckpoint(stop.checkpoint.mile, stop.assessment.level) for stop in stops],
            )
        )
    return routes, summaries


def _notices(
    route_set: RouteSet, gross_lb: float, forecasts: Sequence[ForecastWeather]
) -> list[str]:
    notices = []
    if route_set.fewer_than_three:
        notices.append("fewer_than_three_routes")
    if gross_lb > MAX_GROSS_LB:
        notices.append("over_80000_lb_total")
    if any(forecast.estimated for forecast in forecasts):
        notices.append("weather_estimated")
    return notices


@transaction.atomic
def _save(
    trip_input: TripInput,
    departure_at: datetime,
    origin_zone: str,
    candidates: Sequence[CandidateRoute],
    stops: Sequence[Sequence[_Stop]],
    recommendation: Recommendation,
    notices: list[str],
) -> Trip:
    """Save the trip, its routes in rank order, and every checkpoint, or nothing at all."""
    origin, destination = trip_input.origin, trip_input.destination
    trip = Trip.objects.create(
        origin_name=origin.name,
        origin_lat=origin.lat,
        origin_lon=origin.lon,
        origin_time_zone=origin_zone,
        destination_name=destination.name,
        destination_lat=destination.lat,
        destination_lon=destination.lon,
        departure_at=departure_at,
        load_lb=trip_input.load_lb,
        interval_miles=trip_input.interval_miles,
        reason=recommendation.reason,
        notices=notices,
    )

    rows: list[Checkpoint] = []
    for rank, summary in enumerate(recommendation.ranked, start=1):
        index = int(summary.route_id)
        candidate = candidates[index]
        miles = summary.miles_by_level
        route = Route.objects.create(
            trip=trip,
            rank=rank,
            source=candidate.source,
            distance_miles=candidate.route.distance_m / METRES_PER_MILE,
            travel_minutes=summary.travel_minutes,
            low_miles=miles[RiskLevel.LOW],
            moderate_miles=miles[RiskLevel.MODERATE],
            high_miles=miles[RiskLevel.HIGH],
            severe_miles=miles[RiskLevel.SEVERE],
            no_travel_miles=miles[RiskLevel.NO_TRAVEL],
            geometry=_geojson(candidate.route.points),
        )
        zone = origin_zone
        for sequence, stop in enumerate(stops[index]):
            cp, weather, risk = stop
            try:
                zone = time_zone_at(cp.lat, cp.lon)
            except ValueError:
                pass  # over open water, such as a long bridge: keep the zone of the one before
            rows.append(
                Checkpoint(
                    route=route,
                    sequence=sequence,
                    mile=cp.mile,
                    lat=cp.lat,
                    lon=cp.lon,
                    time_zone=zone,
                    eta=cp.eta,
                    wind_mph=weather.wind_mph,
                    gust_mph=weather.gust_mph,
                    rain_in_per_hr=weather.rain_in_per_hr,
                    snow_in_per_hr=weather.snow_in_per_hr,
                    wind_level=int(risk.wind),
                    rain_level=int(risk.rain),
                    snow_level=int(risk.snow),
                    gust_warning=risk.gust_warning,
                    light_load_warning=risk.light_load_warning,
                )
            )
    Checkpoint.objects.bulk_create(rows, batch_size=1_000)
    return trip


def _geojson(points: Sequence[tuple[float, float]]) -> dict:
    """A simplified line for drawing. GeoJSON puts longitude first."""
    return {
        "type": "LineString",
        "coordinates": [[lon, lat] for lat, lon in simplify_line(points, MAX_GEOMETRY_POINTS)],
    }
