"""The heatmap: the weather over a corridor around all of a trip's routes, for every hour from
departure to 48 hours later, in one response (R28 to R32).

The corridor is a grid of square cells. Each cell takes its forecast from the 0.1 degree forecast
cell at its centre, through the same cache and the same hour rules as the checkpoints, and is
scored with the same risk rules and the trip's own load, so a heatmap colour and a checkpoint of
the same weather always agree. Nothing is stored: it is built from saved forecasts on request.
"""

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from providers.types import LatLon
from providers.weather import fetch_hourly
from safety.risk import assess

from ..exceptions import WeatherMissing
from ..models import Trip
from .weather import Fetch, cell_of, forecast_last_hour, forecasts_for_cells, pick_weather

# Hours 0 to 48 after departure.
HOURS = 49
HOUR = timedelta(hours=1)
# The most cells in one heatmap. It bounds the size of the response and the weather lookups.
MAX_CELLS = 300
# Cells are a whole number of 0.1 degrees across, so their centres line up with the saved forecasts.
TENTH = 0.1


@dataclass(frozen=True)
class Grid:
    """Square cells `size` degrees across. `cells` are their centres as (lat, lon), south to north
    and then west to east."""

    size: float
    cells: list[LatLon]


def corridor_grid(
    lines: Sequence[Sequence[LatLon]], max_cells: int = MAX_CELLS, min_size_tenths: int = 1
) -> Grid:
    """The cells along every route, and the cell either side of each.

    Starts with 0.1 degree cells (about 7 miles) and makes them bigger, in whole tenths of a degree,
    until no more than `max_cells` are needed. So a short trip is drawn finely and a long one
    coarsely. Cell centres are multiples of the cell size.
    """
    if not lines or not any(lines):
        raise ValueError("a heatmap needs at least one route")

    tenths = max(1, min_size_tenths)
    while True:
        size = tenths * TENTH
        cells = _cells_along(lines, size)
        # Past about 60 degrees one cell covers the whole country, so this always ends.
        if len(cells) <= max_cells or size > 60:
            return Grid(size, sorted((row * size, col * size) for row, col in cells))
        tenths += 1


def _cells_along(lines: Sequence[Sequence[LatLon]], size: float) -> set[tuple[int, int]]:
    """Grid positions (row, column) of the cells the lines pass through, plus a ring around each."""
    touched: set[tuple[int, int]] = set()
    for line in lines:
        for lat, lon in _dense(line, size / 2):
            row, col = round(lat / size), round(lon / size)
            touched.update((row + dr, col + dc) for dr in (-1, 0, 1) for dc in (-1, 0, 1))
    return touched


def _dense(line: Sequence[LatLon], step_degrees: float):
    """The points of a line with extra points between them, so no gap is longer than the step and
    no cell on the way is skipped."""
    if len(line) == 1:
        yield line[0]
    for (lat_a, lon_a), (lat_b, lon_b) in zip(line, line[1:], strict=False):
        pieces = max(1, math.ceil(max(abs(lat_b - lat_a), abs(lon_b - lon_a)) / step_degrees))
        for i in range(pieces):
            t = i / pieces
            yield lat_a + (lat_b - lat_a) * t, lon_a + (lon_b - lon_a) * t
    if len(line) > 1:
        yield line[-1]


@dataclass(frozen=True)
class Heatmap:
    """Weather for every cell and hour. Each grid has one list per hour, with one value per cell in
    the order of `cells`. `None` means there is no forecast for that cell and hour."""

    start_at: datetime
    cell_size_degrees: float
    cells: list[LatLon]
    risk: list[list[int | None]]
    wind_mph: list[list[float | None]]
    rain_in_per_hr: list[list[float | None]]
    snow_in_per_hr: list[list[float | None]]


def build_heatmap(
    trip: Trip, *, now: datetime | None = None, fetch: Fetch = fetch_hourly
) -> Heatmap:
    """The heatmap for a saved trip.

    Hour 0 is the departure. A cell and hour with no forecast is left `None`, never scored as Low
    (R32): a gap longer than the checkpoints would fill, an hour after the forecast ends, and an
    hour before it starts when a trip is opened some time after it was planned. Raises
    `ProviderUnavailable` if the forecast service fails.
    """
    now = now or datetime.now(UTC)
    start = trip.departure_at.astimezone(UTC)
    lines = [
        [(lat, lon) for lon, lat in route.geometry["coordinates"]] for route in trip.routes.all()
    ]
    grid = corridor_grid(lines)
    moments = [start + HOUR * hour for hour in range(HOURS)]

    # Open-Meteo has the forecast from the start of today (UTC) to 15 days after, so hours outside
    # that cannot be filled.
    today = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    first = max(start.replace(minute=0, second=0, microsecond=0), today)
    last = min(_ceil_hour(moments[-1]), forecast_last_hour(now))

    forecast_cells = [cell_of(lat, lon) for lat, lon in grid.cells]
    forecasts = (
        forecasts_for_cells(set(forecast_cells), first, last, now=now, fetch=fetch)
        if first <= last
        else {}
    )

    risk, wind, rain, snow = ([] for _ in range(4))
    for moment in moments:
        row = [_weather_in(forecasts, cell, moment) for cell in forecast_cells]
        risk.append([None if w is None else int(assess(w, trip.load_lb).level) for w in row])
        wind.append([None if w is None else round(w.wind_mph, 1) for w in row])
        rain.append([None if w is None else round(w.rain_in_per_hr, 2) for w in row])
        snow.append([None if w is None else round(w.snow_in_per_hr, 2) for w in row])

    return Heatmap(start, grid.size, grid.cells, risk, wind, rain, snow)


def _weather_in(forecasts, cell, moment):
    """The forecast weather in one cell at one moment, or None if there is none to use."""
    series = forecasts.get(cell)
    if series is None:
        return None
    try:
        # A gap of a couple of hours is filled from the worse hour either side, as it is for a
        # checkpoint. Anything else we cannot know is left empty.
        return pick_weather(series, moment, fill_gaps=True).weather
    except WeatherMissing:
        return None


def _ceil_hour(moment: datetime) -> datetime:
    floor = moment.replace(minute=0, second=0, microsecond=0)
    return floor if moment == floor else floor + HOUR
