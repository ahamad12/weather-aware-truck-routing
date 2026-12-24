"""Batch and cache forecasts, and pick the forecast hour for each checkpoint ETA.

Open-Meteo stamps each hour in UTC. Wind is a reading taken at the stamp. Gusts, rain and snow
describe the hour *before* the stamp, so 14:20 falls in the hour stamped 15:00 (R11).

A forecast can have gaps. They are handled in a fixed order (R19), and weather that is not the
forecast for that exact place and hour is flagged as estimated:
fetch again, then fill a short gap from the hours either side, then use the next cell over, and
only then fail the trip. A gap is never scored as calm weather.
"""

from collections.abc import Callable, Collection, Sequence
from datetime import UTC, datetime, timedelta
from typing import NamedTuple

from django.conf import settings

from providers.types import HourlySeries, LatLon
from providers.weather import fetch_hourly
from safety.risk import Weather

from ..exceptions import BeyondForecast, WeatherMissing
from ..models import ForecastPoint
from .geometry import haversine_m

# Forecasts are saved for one 0.1 degree cell, about 7 miles north to south.
CELLS_PER_DEGREE = 10
# Open-Meteo forecasts this many days, counting today.
FORECAST_DAYS = 16
# A saved forecast is reused for this long.
CACHE_MAX_AGE = timedelta(hours=1)
HOUR = timedelta(hours=1)
# A run of missing hours this short is filled from the real hours either side of it.
MAX_FILLED_GAP_HOURS = 2
# When a gap sends us back for a second look, fetch this much extra on each side, so the real
# hours either side of the gap are there to fill it from.
GAP_PADDING = (MAX_FILLED_GAP_HOURS + 1) * HOUR

Cell = tuple[float, float]
# Latitude, longitude, and the moment the truck is there (with a time zone).
Sample = tuple[float, float, datetime]
Fetch = Callable[[Sequence[LatLon], datetime, datetime], list[HourlySeries]]


class ForecastWeather(NamedTuple):
    """The weather for one place and time, and whether any of it is an estimate."""

    weather: Weather
    # True if a gap was filled from nearby hours, or the forecast is for a neighbouring cell.
    estimated: bool


def weather_at(
    samples: Sequence[Sample], *, now: datetime | None = None, fetch: Fetch = fetch_hourly
) -> list[ForecastWeather]:
    """The forecast weather at each place and time, in input order.

    Raises `BeyondForecast` if any ETA is after the forecast ends, `ProviderUnavailable` if
    Open-Meteo fails, and `WeatherMissing` if a gap cannot be dealt with (see the module notes).
    """
    if not samples:
        return []
    now = now or datetime.now(UTC)
    etas = [_in_utc(eta) for _, _, eta in samples]

    last_allowed = forecast_last_hour(now)
    if max(ceil_hour(eta) for eta in etas) > last_allowed:
        raise BeyondForecast(
            f"The weather forecast only reaches {FORECAST_DAYS} days ahead, and this trip arrives "
            f"after it ends on {last_allowed:%B} {last_allowed.day} (UTC). "
            "Choose an earlier departure."
        )

    first = min(floor_hour(eta) for eta in etas)
    last = max(ceil_hour(eta) for eta in etas)
    cells = [cell_of(lat, lon) for lat, lon, _ in samples]
    forecasts = forecasts_for_cells(set(cells), first, last, now=now, fetch=fetch)

    picked: dict[int, ForecastWeather] = {}

    def own_cell(i: int) -> HourlySeries:
        return forecasts[cells[i]]

    # Room either side of a gap, so the real hours around it are there to fill it from.
    wide_first, wide_last = first - GAP_PADDING, min(last + GAP_PADDING, last_allowed)
    pending = _pick_all(range(len(samples)), own_cell, etas, picked, fill_gaps=False)

    if pending:
        # 1. Fetch the affected cells again, ignoring the saved copy.
        forecasts |= forecasts_for_cells(
            {cells[i] for i in pending}, wide_first, wide_last, now=now, fetch=fetch, refresh=True
        )
        pending = _pick_all(pending, own_cell, etas, picked, fill_gaps=False)

    if pending:
        # 2. Fill a short gap from the worse of the real hours either side of it.
        pending = _pick_all(pending, own_cell, etas, picked, fill_gaps=True)

    if pending:
        # 3. Use the neighbouring cell that is nearest the place.
        nearby = {i: nearest_neighbour_cell(*samples[i][:2]) for i in pending}
        forecasts |= forecasts_for_cells(
            set(nearby.values()), wide_first, wide_last, now=now, fetch=fetch
        )
        pending = _pick_all(
            pending, lambda i: forecasts[nearby[i]], etas, picked, fill_gaps=True, estimated=True
        )

    if pending:
        raise WeatherMissing
    return [picked[i] for i in range(len(samples))]


def forecasts_for_cells(
    cells: Collection[Cell],
    first_hour: datetime,
    last_hour: datetime,
    *,
    now: datetime,
    fetch: Fetch = fetch_hourly,
    refresh: bool = False,
) -> dict[Cell, HourlySeries]:
    """A forecast for every cell covering `first_hour` to `last_hour`, from the saved copy where
    it is fresh enough and from Open-Meteo for the rest. `refresh` skips the
    saved copy.

    Used by the checkpoints and the heatmap.
    """
    wanted = set(cells)
    found: dict[Cell, HourlySeries] = {}
    if not refresh:
        saved = ForecastPoint.objects.filter(
            cell_lat__in={lat for lat, _ in wanted}, cell_lon__in={lon for _, lon in wanted}
        )
        for row in saved:
            cell = (row.cell_lat, row.cell_lon)
            if cell in wanted and _covers(row, first_hour, last_hour, now):
                found[cell] = _series_from_row(row)

    missing = sorted(wanted - found.keys())
    # One batch at a time, each saved as it arrives: a long trip can reach Open-Meteo's limit part
    # way through, and a retry then only asks for what is still missing.
    size = settings.OPEN_METEO_BATCH_SIZE
    for i in range(0, len(missing), size):
        batch = missing[i : i + size]
        fetched = fetch(batch, first_hour, last_hour)
        ForecastPoint.objects.bulk_create(
            [
                _row_from_series(cell, series, now)
                for cell, series in zip(batch, fetched, strict=True)
            ],
            update_conflicts=True,
            unique_fields=["cell_lat", "cell_lon"],
            update_fields=["start_hour", "fetched_at", "hourly"],
        )
        found |= dict(zip(batch, fetched, strict=True))
    return found


def pick_weather(
    series: HourlySeries, eta: datetime, *, fill_gaps: bool = False
) -> ForecastWeather:
    """The weather for one ETA from one place's forecast.

    Wind is blended between the readings before and after the ETA. Gusts, rain and snow are taken
    from the hour that contains it. Raises `WeatherMissing` for a gap, or an hour we do not have,
    unless `fill_gaps` allows a short gap to be filled (then `estimated` is True).
    """
    eta = _in_utc(eta)
    lower, upper = floor_hour(eta), ceil_hour(eta)
    estimated = False

    def value(values: tuple[float | None, ...], hour: datetime) -> float:
        nonlocal estimated
        number, guessed = _value_at(series, values, hour, fill_gaps)
        estimated = estimated or guessed
        return number

    wind = value(series.wind_mph, lower)
    if upper != lower:
        later = value(series.wind_mph, upper)
        wind += (later - wind) * ((eta - lower) / HOUR)

    weather = Weather(
        wind_mph=wind,
        gust_mph=value(series.gust_mph, upper),
        rain_in_per_hr=value(series.rain_in, upper),
        snow_in_per_hr=value(series.snow_in, upper),
    )
    return ForecastWeather(weather, estimated)


def cell_of(lat: float, lon: float) -> Cell:
    """The 0.1 degree cell a place belongs to, as exact floats so database keys always match."""
    return (
        round(lat * CELLS_PER_DEGREE) / CELLS_PER_DEGREE,
        round(lon * CELLS_PER_DEGREE) / CELLS_PER_DEGREE,
    )


def nearest_neighbour_cell(lat: float, lon: float) -> Cell:
    """Of the 8 cells around a place's own cell, the one whose centre is nearest the place."""
    cell_lat, cell_lon = cell_of(lat, lon)
    row, col = round(cell_lat * CELLS_PER_DEGREE), round(cell_lon * CELLS_PER_DEGREE)
    around = [
        ((row + d_row) / CELLS_PER_DEGREE, (col + d_col) / CELLS_PER_DEGREE)
        for d_row in (-1, 0, 1)
        for d_col in (-1, 0, 1)
        if (d_row, d_col) != (0, 0)
    ]
    return min(around, key=lambda cell: haversine_m((lat, lon), cell))


def forecast_last_hour(now: datetime) -> datetime:
    """The last hour Open-Meteo can give: the end of today plus 15 more days, in UTC."""
    today = _in_utc(now).replace(hour=0, minute=0, second=0, microsecond=0)
    return today + timedelta(days=FORECAST_DAYS) - HOUR


def _pick_all(
    indices: Collection[int],
    series_of: Callable[[int], HourlySeries],
    etas: Sequence[datetime],
    picked: dict[int, ForecastWeather],
    *,
    fill_gaps: bool,
    estimated: bool = False,
) -> list[int]:
    """Pick the weather for each sample that can be picked, and return the indexes that cannot."""
    still_missing = []
    for i in indices:
        try:
            result = pick_weather(series_of(i), etas[i], fill_gaps=fill_gaps)
        except WeatherMissing:
            still_missing.append(i)
        else:
            picked[i] = ForecastWeather(result.weather, result.estimated or estimated)
    return still_missing


def _value_at(
    series: HourlySeries, values: tuple[float | None, ...], hour: datetime, fill_gaps: bool
) -> tuple[float, bool]:
    """The value for an hour, and whether it was filled in.

    A run of missing hours up to `MAX_FILLED_GAP_HOURS` long, with a real value on both sides, is
    filled with the larger of those two values. For wind, gusts, rain and snow larger is worse, so
    a guess never makes the weather look calmer than the hours around it.
    """
    index = (hour - series.start) // HOUR
    if not 0 <= index < len(values):
        raise WeatherMissing
    if values[index] is not None:
        return values[index], False
    if not fill_gaps:
        raise WeatherMissing

    before = index
    while before >= 0 and values[before] is None:
        before -= 1
    after = index
    while after < len(values) and values[after] is None:
        after += 1
    if before < 0 or after >= len(values) or after - before - 1 > MAX_FILLED_GAP_HOURS:
        raise WeatherMissing
    return max(values[before], values[after]), True


def _covers(row: ForecastPoint, first_hour: datetime, last_hour: datetime, now: datetime) -> bool:
    try:
        saved_hours = len(row.hourly["wind"])
    except (KeyError, TypeError):
        return False
    return (
        now - row.fetched_at < CACHE_MAX_AGE
        and row.start_hour <= first_hour
        and last_hour < row.start_hour + HOUR * saved_hours
    )


def _series_from_row(row: ForecastPoint) -> HourlySeries:
    hourly = row.hourly
    return HourlySeries(
        start=row.start_hour,
        wind_mph=tuple(hourly["wind"]),
        gust_mph=tuple(hourly["gust"]),
        rain_in=tuple(hourly["rain"]),
        snow_in=tuple(hourly["snow"]),
    )


def _row_from_series(cell: Cell, series: HourlySeries, now: datetime) -> ForecastPoint:
    return ForecastPoint(
        cell_lat=cell[0],
        cell_lon=cell[1],
        start_hour=series.start,
        fetched_at=now,
        hourly={
            "wind": list(series.wind_mph),
            "gust": list(series.gust_mph),
            "rain": list(series.rain_in),
            "snow": list(series.snow_in),
        },
    )


def _in_utc(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        raise ValueError("times must have a time zone")
    return moment.astimezone(UTC)


def floor_hour(moment: datetime) -> datetime:
    """The whole hour at or before a moment."""
    return moment.replace(minute=0, second=0, microsecond=0)


def ceil_hour(moment: datetime) -> datetime:
    """The whole hour at or after a moment."""
    floor = floor_hour(moment)
    return floor if moment == floor else floor + HOUR
