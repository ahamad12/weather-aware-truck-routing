"""Time zones for places and departure times (R4, R27)."""

from datetime import UTC, datetime
from functools import lru_cache
from zoneinfo import ZoneInfo

from timezonefinder import TimezoneFinder

from trips.exceptions import InvalidInput

DEPARTURE_FORMAT = "%Y-%m-%dT%H:%M"


@lru_cache(maxsize=1)
def _finder() -> TimezoneFinder:
    # Loading the map takes a few seconds, so do it once, and only when first needed.
    return TimezoneFinder()


def time_zone_at(lat: float, lon: float) -> str:
    """The IANA time zone name of a place on land, such as "America/Denver".

    Raises ValueError for the open ocean.
    """
    name = _finder().timezone_at_land(lat=lat, lng=lon)
    if name is None:
        raise ValueError(f"no time zone at {lat}, {lon}")
    return name


def local_to_utc(departure_local: str, time_zone: str) -> datetime:
    """Turn the driver's departure, as typed at the origin, into UTC.

    A time the clocks skip (02:30 when they jump from 02:00 to 03:00) never happens, so it is
    refused. A time that happens twice (01:30 when the clocks fall back) means the first one.
    """
    try:
        naive = datetime.strptime(departure_local, DEPARTURE_FORMAT)
    except ValueError:
        raise InvalidInput(
            "Departure must be a date and time such as 2026-12-24T06:00.",
            {"departure_local": "Use the form YYYY-MM-DDTHH:MM."},
        ) from None

    zone = ZoneInfo(time_zone)
    local = naive.replace(tzinfo=zone, fold=0)
    try:
        utc = local.astimezone(UTC)
    except OverflowError:  # the last hours of the year 9999
        raise InvalidInput(
            "That departure date is too far away.",
            {"departure_local": "Pick a date within the forecast."},
        ) from None
    # A skipped time comes back as a different clock reading, so the round trip gives it away.
    if utc.astimezone(zone).replace(tzinfo=None) != naive:
        raise InvalidInput(
            "That departure time does not exist at the origin, because the clocks skip it.",
            {"departure_local": "The clocks skip this time. Pick a different time."},
        )
    return utc
