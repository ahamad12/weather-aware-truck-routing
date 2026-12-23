"""Hourly forecasts from Open-Meteo."""

import logging
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta

import httpx
from django.conf import settings

from . import http
from .errors import ProviderUnavailable
from .types import HourlySeries, LatLon

logger = logging.getLogger(__name__)

SERVICE = "weather"
HOURLY_FIELDS = "wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"
# What Open-Meteo calls our requested units. Checked on every answer, so a change on their side
# fails loudly instead of scoring wind in the wrong unit.
EXPECTED_UNITS = {
    "wind_speed_10m": "mp/h",
    "wind_gusts_10m": "mp/h",
    "rain": "inch",
    "showers": "inch",
    "snowfall": "inch",
}
HOUR = timedelta(hours=1)


def fetch_hourly(
    points: Sequence[LatLon],
    start_hour: datetime,
    end_hour: datetime,
    *,
    client: httpx.Client | None = None,
) -> list[HourlySeries]:
    """The forecast for each point from `start_hour` to `end_hour`, both included, in input order.

    Both are whole hours in UTC. Many places go in one request, up to `OPEN_METEO_BATCH_SIZE`.
    Rain is rain plus showers, because `rain` alone leaves out the showers of a storm.
    """
    _require_whole_utc_hour("start_hour", start_hour)
    _require_whole_utc_hour("end_hour", end_hour)
    if end_hour < start_hour:
        raise ValueError("end_hour is before start_hour")

    size = settings.OPEN_METEO_BATCH_SIZE
    series: list[HourlySeries] = []
    for i in range(0, len(points), size):
        series += _fetch_batch(points[i : i + size], start_hour, end_hour, client)
    return series


def _fetch_batch(
    points: Sequence[LatLon], start_hour: datetime, end_hour: datetime, client: httpx.Client | None
) -> list[HourlySeries]:
    params = {
        "latitude": ",".join(str(lat) for lat, _ in points),
        "longitude": ",".join(str(lon) for _, lon in points),
        "hourly": HOURLY_FIELDS,
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "GMT",
        "timeformat": "unixtime",
        "start_hour": start_hour.strftime("%Y-%m-%dT%H:%M"),
        "end_hour": end_hour.strftime("%Y-%m-%dT%H:%M"),
    }
    response = http.get(SERVICE, settings.OPEN_METEO_URL, params, client)
    if response.status_code != 200:
        # 429 is the per-address limit, 400 an hour outside the forecast, 5xx their outage.
        logger.warning("Open-Meteo answered with status %s", response.status_code)
        raise ProviderUnavailable(SERVICE)

    try:
        body = response.json()
        # One place comes back as an object, several as a list.
        answers = body if isinstance(body, list) else [body]
        if len(answers) != len(points):
            raise ValueError("wrong number of locations")
        return [_parse_location(answer) for answer in answers]
    except (ValueError, KeyError, TypeError):
        logger.warning("Open-Meteo answered with a response we could not read")
        raise ProviderUnavailable(SERVICE) from None


def _parse_location(answer: dict) -> HourlySeries:
    units = answer["hourly_units"]
    if any(units[name] != unit for name, unit in EXPECTED_UNITS.items()):
        raise ValueError("unexpected units")

    hourly = answer["hourly"]
    times = hourly["time"]
    columns = {name: hourly[name] for name in EXPECTED_UNITS}
    if not times or any(len(column) != len(times) for column in columns.values()):
        raise ValueError("columns differ in length")
    if any(later - earlier != 3600 for earlier, later in zip(times, times[1:], strict=False)):
        raise ValueError("hours are not consecutive")

    return HourlySeries(
        start=datetime.fromtimestamp(times[0], UTC),
        wind_mph=tuple(columns["wind_speed_10m"]),
        gust_mph=tuple(columns["wind_gusts_10m"]),
        # Half a total is not the total, so a gap in either part is a gap in the sum.
        rain_in=tuple(
            # Rounded, or 0.194 + 0.056 falls just short of a band edge.
            None if rain is None or showers is None else round(rain + showers, 4)
            for rain, showers in zip(columns["rain"], columns["showers"], strict=True)
        ),
        snow_in=tuple(columns["snowfall"]),
    )


def _require_whole_utc_hour(name: str, moment: datetime) -> None:
    if moment.utcoffset() != timedelta(0):
        raise ValueError(f"{name} must be a time in UTC")
    if (moment.minute, moment.second, moment.microsecond) != (0, 0, 0):
        raise ValueError(f"{name} must be a whole hour")
