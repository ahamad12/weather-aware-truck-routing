"""The heatmap: weather for every cell around the routes, for hours 0 to 48 after departure."""

from datetime import UTC, datetime, timedelta

import pytest

from providers.errors import ProviderUnavailable
from providers.types import HourlySeries
from safety.risk import RiskLevel, Weather, assess
from trips.domain import TripInput
from trips.models import ForecastPoint
from trips.services.heatmap import HOURS, MAX_CELLS, build_heatmap
from trips.services.planner import plan_trip
from trips.services.weather import forecast_last_hour
from trips.tests.fakes import (
    CALM,
    DENVER,
    KANSAS_CITY,
    MODERATE_WIND,
    NOW,
    SEVERE_WIND,
    FakeFind,
    FakeWeather,
)

pytestmark = pytest.mark.django_db

HOUR = timedelta(hours=1)
DEPARTURE = datetime(2026, 12, 24, 13, 0, tzinfo=UTC)  # 06:00 in Denver
LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel


def trip_input(**changes) -> TripInput:
    fields = {
        "origin": DENVER,
        "destination": KANSAS_CITY,
        "departure_local": "2026-12-24T06:00",
        "load_lb": 20_000,
        "interval_miles": 25,
    } | changes
    return TripInput(**fields)


def planned(*, load_lb=20_000, routes=None):
    trip = plan_trip(
        trip_input(load_lb=load_lb),
        now=NOW,
        find=FakeFind(routes),
        weather=FakeWeather(),
    )
    return trip


class FakeForecast:
    """Stands in for Open-Meteo. The weather depends on the place's latitude, rounded to 0.1, and
    is the same every hour unless `hourly` says otherwise. Remembers how it was called."""

    def __init__(self, by_lat=None, default=CALM, *, hourly=None, error=None, gaps=()):
        self.by_lat = by_lat or {}
        self.default = default
        self.hourly = hourly  # (lat, hour index) -> Weather, for weather that changes
        self.error = error
        self.gaps = set(gaps)  # hour indexes with no forecast at all
        self.calls = []

    def __call__(self, points, start, end):
        self.calls.append((list(points), start, end))
        if self.error:
            raise self.error
        hours = int((end - start) / HOUR) + 1
        return [self._series(lat, start, hours) for lat, _ in points]

    def _series(self, lat, start, hours):
        def weather(i):
            if self.hourly and (round(lat, 1), i) in self.hourly:
                return self.hourly[(round(lat, 1), i)]
            return self.by_lat.get(round(lat, 1), self.default)

        def values(name):
            return tuple(
                None if i in self.gaps else getattr(weather(i), name) for i in range(hours)
            )

        return HourlySeries(
            start,
            wind_mph=values("wind_mph"),
            gust_mph=values("gust_mph"),
            rain_in=values("rain_in_per_hr"),
            snow_in=values("snow_in_per_hr"),
        )


def build(trip=None, forecast=None, now=NOW):
    forecast = forecast or FakeForecast()
    return build_heatmap(trip or planned(), now=now, fetch=forecast), forecast


def column_for(heatmap, lat):
    """The index of the cell whose centre is nearest this latitude, on the first column found."""
    return min(range(len(heatmap.cells)), key=lambda i: abs(heatmap.cells[i][0] - lat))


# Shape ----------------------------------------------------------------------------------------


def test_there_is_a_list_of_values_for_each_of_the_49_hours_with_one_value_per_cell():
    heatmap, _ = build()

    assert HOURS == 49
    for grid in (heatmap.risk, heatmap.wind_mph, heatmap.rain_in_per_hr, heatmap.snow_in_per_hr):
        assert len(grid) == 49
        assert all(len(hour) == len(heatmap.cells) for hour in grid)


def test_hour_zero_is_the_departure_time():
    heatmap, _ = build()

    assert heatmap.start_at == DEPARTURE


def test_it_stays_within_the_cell_cap():
    heatmap, _ = build()

    assert 0 < len(heatmap.cells) <= MAX_CELLS


def test_cells_cover_all_three_routes():
    heatmap, _ = build()

    lats = {round(lat, 1) for lat, _ in heatmap.cells}
    assert {40.0, 40.5, 41.0} <= lats


def test_the_cell_size_is_reported():
    heatmap, _ = build()

    assert heatmap.cell_size_degrees == pytest.approx(0.1)


# Fetching -------------------------------------------------------------------------------------


def test_the_whole_48_hours_are_asked_for_once_for_each_cell_in_batches(settings):
    heatmap, forecast = build()

    asked = [point for points, _, _ in forecast.calls for point in points]
    assert len(asked) == len(set(asked)) <= len(heatmap.cells)
    assert all(len(points) <= settings.OPEN_METEO_BATCH_SIZE for points, _, _ in forecast.calls)
    assert {(start, end) for _, start, end in forecast.calls} == {
        (DEPARTURE, DEPARTURE + 48 * HOUR)
    }


def test_a_second_heatmap_uses_the_saved_forecasts_and_asks_for_nothing():
    trip = planned()
    build(trip)

    _, again = build(trip)

    assert again.calls == []
    assert ForecastPoint.objects.exists()


def test_a_weather_service_failure_is_an_error_not_a_calm_map():
    with pytest.raises(ProviderUnavailable):
        build(forecast=FakeForecast(error=ProviderUnavailable("weather")))


# The weather ----------------------------------------------------------------------------------


def test_values_are_the_forecast_for_each_cell():
    forecast = FakeForecast({40.0: Weather(12.34, 20, 0.123, 0.45)}, default=CALM)

    heatmap, _ = build(forecast=forecast)

    i = column_for(heatmap, 40.0)
    assert heatmap.wind_mph[0][i] == pytest.approx(12.34)
    assert heatmap.rain_in_per_hr[0][i] == pytest.approx(0.123)
    assert heatmap.snow_in_per_hr[0][i] == pytest.approx(0.45)


def test_risk_is_the_worst_of_wind_rain_and_snow_as_a_number_from_1_to_5():
    forecast = FakeForecast(
        {40.0: Weather(5, 5, 0.3, 0), 40.5: Weather(5, 5, 0, 2.5), 41.0: Weather(5, 5, 0, 0)}
    )

    heatmap, _ = build(forecast=forecast)

    assert heatmap.risk[0][column_for(heatmap, 40.0)] == HIGH  # rain 0.3 in/hr
    assert heatmap.risk[0][column_for(heatmap, 40.5)] == SEVERE  # snow 2.5 in/hr
    assert heatmap.risk[0][column_for(heatmap, 41.0)] == LOW
    assert all(isinstance(level, int) for level in heatmap.risk[0])


def test_risk_uses_the_trips_load_for_wind():
    # 50 mph wind: Severe for a light load, No Travel above 30,000 lb.
    forecast = FakeForecast(default=SEVERE_WIND)

    light, _ = build(planned(load_lb=20_000), forecast)
    heavy, _ = build(planned(load_lb=35_000), FakeForecast(default=SEVERE_WIND))

    assert set(light.risk[0]) == {SEVERE}
    assert set(heavy.risk[0]) == {NO_TRAVEL}


def test_the_heatmap_agrees_with_the_checkpoints_for_the_same_weather():
    weather = FakeWeather({40.0: SEVERE_WIND, 40.5: MODERATE_WIND, 41.0: CALM})
    trip = plan_trip(trip_input(), now=NOW, find=FakeFind(), weather=weather)
    forecast = FakeForecast({40.0: SEVERE_WIND, 40.5: MODERATE_WIND, 41.0: CALM})

    heatmap, _ = build(trip, forecast)

    for route in trip.routes.all():
        for checkpoint in route.checkpoints.all():
            i = min(
                range(len(heatmap.cells)),
                key=lambda c: (
                    (heatmap.cells[c][0] - checkpoint.lat) ** 2
                    + (heatmap.cells[c][1] - checkpoint.lon) ** 2
                ),
            )
            worst = max(checkpoint.wind_level, checkpoint.rain_level, checkpoint.snow_level)
            assert heatmap.risk[0][i] == worst, (route.rank, checkpoint.mile)


def test_the_weather_changes_from_hour_to_hour():
    forecast = FakeForecast(
        hourly={(40.0, 0): CALM, (40.0, 5): Weather(5, 5, 0, 1.2)}  # snow arrives at hour 5
    )

    heatmap, _ = build(forecast=forecast)

    i = column_for(heatmap, 40.0)
    assert heatmap.risk[0][i] == LOW
    assert heatmap.risk[5][i] == HIGH
    assert heatmap.snow_in_per_hr[5][i] == pytest.approx(1.2)


def test_each_hour_is_one_hour_after_the_one_before():
    # Wind is the same as the hour number, so a mix-up of hours shows up.
    hourly = {(40.0, h): Weather(h, h, 0, 0) for h in range(60)}

    heatmap, _ = build(forecast=FakeForecast(hourly=hourly))

    i = column_for(heatmap, 40.0)
    assert [heatmap.wind_mph[h][i] for h in (0, 1, 10, 48)] == [0, 1, 10, 48]


def test_a_departure_part_way_through_an_hour_blends_wind_between_the_readings():
    trip = planned()
    trip.departure_at = DEPARTURE + timedelta(minutes=30)
    trip.save()
    hourly = {(40.0, h): Weather(10 * h, 0, 0, 0) for h in range(60)}

    heatmap, _ = build(trip, FakeForecast(hourly=hourly))

    i = column_for(heatmap, 40.0)
    assert heatmap.start_at == DEPARTURE + timedelta(minutes=30)
    assert heatmap.wind_mph[0][i] == pytest.approx(5.0)  # halfway between 0 and 10
    assert heatmap.wind_mph[1][i] == pytest.approx(15.0)


# Missing weather is clear, never Low (R32) ----------------------------------------------------


def test_an_hour_with_no_forecast_is_left_empty_not_scored_as_low():
    heatmap, _ = build(forecast=FakeForecast(gaps={10, 11, 12, 13, 14}))  # too long to fill

    for grid in (heatmap.risk, heatmap.wind_mph, heatmap.rain_in_per_hr, heatmap.snow_in_per_hr):
        assert all(value is None for value in grid[12])
        assert all(value is not None for value in grid[0])


def test_a_short_gap_is_filled_with_the_worse_hour_either_side():
    hourly = {(40.0, 9): Weather(5, 5, 0, 0), (40.0, 12): Weather(40, 40, 0, 0)}

    heatmap, _ = build(forecast=FakeForecast(hourly=hourly, gaps={10, 11}))

    i = column_for(heatmap, 40.0)
    assert heatmap.wind_mph[10][i] == pytest.approx(40.0)
    assert heatmap.risk[10][i] == HIGH  # 40 mph, never calmer than either side


def test_hours_after_the_forecast_ends_are_left_empty():
    late = forecast_last_hour(NOW) - 5 * HOUR
    trip = planned()
    trip.departure_at = late
    trip.save()

    heatmap, forecast = build(trip)

    assert all(value is not None for value in heatmap.risk[5])
    assert all(value is None for value in heatmap.risk[6])
    assert all(value is None for value in heatmap.wind_mph[48])
    assert forecast.calls[0][2] == forecast_last_hour(NOW)  # it did not ask for hours past the end


def test_hours_before_the_forecast_starts_are_left_empty_for_a_trip_opened_later():
    # The trip left yesterday morning. The forecast starts at midnight UTC today.
    now = datetime(2026, 12, 25, 10, 0, tzinfo=UTC)

    heatmap, forecast = build(now=now)

    midnight = datetime(2026, 12, 25, 0, 0, tzinfo=UTC)
    first_known = int((midnight - DEPARTURE) / HOUR)  # 11
    assert all(value is None for value in heatmap.risk[first_known - 1])
    assert all(value is not None for value in heatmap.risk[first_known])
    assert forecast.calls[0][1] == midnight


def test_a_trip_whose_whole_window_is_past_gives_an_empty_map_without_asking_for_weather():
    now = datetime(2027, 1, 20, 10, 0, tzinfo=UTC)  # long after the 48 hours

    heatmap, forecast = build(now=now)

    assert forecast.calls == []
    assert len(heatmap.risk) == 49
    assert all(value is None for hour in heatmap.risk for value in hour)


def test_empty_values_are_none_in_every_grid_together():
    heatmap, _ = build(forecast=FakeForecast(gaps={20, 21, 22, 23}))

    for hour in range(49):
        empties = [
            [v is None for v in grid[hour]]
            for grid in (
                heatmap.risk,
                heatmap.wind_mph,
                heatmap.rain_in_per_hr,
                heatmap.snow_in_per_hr,
            )
        ]
        assert all(e == empties[0] for e in empties)


def test_risk_never_goes_below_what_assess_says_for_the_same_weather():
    weather = Weather(31, 40, 0.12, 0.6)
    expected = assess(weather, 20_000).level

    heatmap, _ = build(forecast=FakeForecast(default=weather))

    assert set(heatmap.risk[0]) == {expected}
