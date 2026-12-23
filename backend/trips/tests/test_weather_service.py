from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from providers.errors import ProviderUnavailable
from providers.types import HourlySeries
from safety.risk import Weather
from trips.exceptions import BeyondForecast, WeatherMissing
from trips.models import ForecastPoint
from trips.services.weather import (
    CACHE_MAX_AGE,
    ForecastWeather,
    cell_of,
    forecast_last_hour,
    nearest_neighbour_cell,
    pick_weather,
    weather_at,
)

pytestmark = pytest.mark.django_db

HOUR = timedelta(hours=1)
NOW = datetime(2026, 12, 23, 10, 0, tzinfo=UTC)
NOON = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)
EPOCH = datetime(2026, 12, 24, 0, 0, tzinfo=UTC)

DENVER = (39.71, -104.98)
DENVER_NEARBY = (39.73, -104.99)  # same 0.1 degree cell as DENVER
DENVER_CELL = (39.7, -105.0)
CHICAGO = (41.88, -87.63)
CHICAGO_CELL = (41.9, -87.6)


def picked(series, eta, **kwargs):
    return pick_weather(series, eta, **kwargs).weather


def weathers(*args, **kwargs):
    return [result.weather for result in weather_at(*args, **kwargs)]


def series_for(start: datetime, hours: int, *, wind_offset: float = 0.0, **gaps) -> HourlySeries:
    """Values that name their hour h (hours since 24 Dec 00:00 UTC): wind 10 + h, gusts 30 + h,
    rain h / 100 and snow h / 10. Any window gives the same value for the same hour.
    """
    moments = [start + HOUR * i for i in range(hours)]
    h = [(m - EPOCH) / HOUR for m in moments]
    series = {
        "wind_mph": [10 + x + wind_offset for x in h],
        "gust_mph": [30 + x for x in h],
        "rain_in": [x / 100 for x in h],
        "snow_in": [x / 10 for x in h],
    }
    for name, indexes in gaps.items():
        for i in indexes:
            series[name][i] = None
    return HourlySeries(start, **{name: tuple(values) for name, values in series.items()})


class FakeForecast:
    """Stands in for Open-Meteo and remembers what it was asked.

    `gaps_by_call` says which hours to leave empty in each request in turn, and the last one
    repeats: `{"wind_mph": [moment, ...]}`. `gap_cells` limits the gaps to those cells. Wind also
    differs by cell (100 mph per degree east of -105), so the cell a value came from shows.
    """

    def __init__(self, *gaps_by_call, gap_cells=None):
        self.calls = []
        self.gaps_by_call = gaps_by_call or ({},)
        self.gap_cells = gap_cells

    def __call__(self, points, start, end):
        gaps = self.gaps_by_call[min(len(self.calls), len(self.gaps_by_call) - 1)]
        self.calls.append((list(points), start, end))
        hours = int((end - start) / HOUR) + 1
        result = []
        for lat, lon in points:
            leave_out = gaps if self.gap_cells is None or (lat, lon) in self.gap_cells else {}
            indexes = {
                field: [i for i in (int((m - start) / HOUR) for m in moments) if 0 <= i < hours]
                for field, moments in leave_out.items()
            }
            result.append(series_for(start, hours, wind_offset=(lon + 105) * 100, **indexes))
        return result


# cell_of and the forecast limit ------------------------------------------------------------


@pytest.mark.parametrize(
    ("lat", "lon", "cell"),
    [
        (39.71, -104.98, (39.7, -105.0)),
        (39.749, -104.951, (39.7, -105.0)),
        (39.76, -104.96, (39.8, -105.0)),
        (41.88, -87.63, (41.9, -87.6)),
    ],
)
def test_a_place_belongs_to_the_nearest_tenth_of_a_degree(lat, lon, cell):
    assert cell_of(lat, lon) == cell


def test_cells_are_exact_floats_so_the_unique_database_key_always_matches():
    assert cell_of(39.7000001, -105.0000001) == (397 / 10, -1050 / 10)


@pytest.mark.parametrize(
    "now", [datetime(2026, 12, 23, 0, 0, tzinfo=UTC), datetime(2026, 12, 23, 23, 59, tzinfo=UTC)]
)
def test_the_forecast_reaches_the_end_of_the_16th_day_including_today(now):
    # 23 Dec is day 1 and 7 Jan is day 16.
    assert forecast_last_hour(now) == datetime(2027, 1, 7, 23, 0, tzinfo=UTC)


# pick_weather: which forecast hour is used for an ETA --------------------------------------

SERIES = series_for(datetime(2026, 12, 24, 12, 0, tzinfo=UTC), 6)  # hours 12:00 to 17:00


def at(hour, minute=0, second=0):
    return datetime(2026, 12, 24, hour, minute, second, tzinfo=UTC)


def test_an_eta_on_the_hour_uses_that_hours_values():
    assert picked(SERIES, at(14)) == Weather(
        wind_mph=24, gust_mph=44, rain_in_per_hr=0.14, snow_in_per_hr=1.4
    )


def test_wind_is_blended_between_the_hours_around_the_eta():
    # 14:20 is a third of the way from the 14:00 reading (24) to the 15:00 reading (25).
    assert picked(SERIES, at(14, 20)).wind_mph == pytest.approx(24 + 1 / 3)
    assert picked(SERIES, at(14, 30)).wind_mph == pytest.approx(24.5)
    assert picked(SERIES, at(14, 59)).wind_mph == pytest.approx(24 + 59 / 60)


@pytest.mark.parametrize("eta", [at(14, 0, 30), at(14, 1), at(14, 20), at(14, 59), at(14, 59, 59)])
def test_gusts_rain_and_snow_use_the_hour_that_contains_the_eta(eta):
    # Those three are totals for the hour *before* their stamp. Any time from just after 14:00 to
    # 15:00 lies in the hour stamped 15:00.
    weather = picked(SERIES, eta)

    assert (weather.gust_mph, weather.rain_in_per_hr, weather.snow_in_per_hr) == (45, 0.15, 1.5)


def test_seconds_count_towards_the_blend():
    assert picked(SERIES, at(14, 0, 30)).wind_mph == pytest.approx(24 + 30 / 3600)


def test_the_values_are_passed_on_in_the_units_the_provider_was_asked_for():
    series = HourlySeries(at(12), (60.0,), (75.0,), (0.5,), (2.0,))

    assert picked(series, at(12)) == Weather(60.0, 75.0, 0.5, 2.0)


def test_the_eta_is_an_instant_so_its_time_zone_does_not_matter():
    denver = ZoneInfo("America/Denver")
    same_moment = datetime(2026, 12, 24, 7, 20, tzinfo=denver)  # 14:20 UTC

    assert picked(SERIES, same_moment) == picked(SERIES, at(14, 20))


def test_the_repeated_hour_when_clocks_fall_back_is_two_different_hours():
    # 01:30 in Chicago happens at 06:30 UTC and again at 07:30 UTC on 1 Nov 2026.
    chicago = ZoneInfo("America/Chicago")
    first = datetime(2026, 11, 1, 1, 30, tzinfo=chicago, fold=0)
    second = datetime(2026, 11, 1, 1, 30, tzinfo=chicago, fold=1)
    series = series_for(datetime(2026, 11, 1, 0, 0, tzinfo=UTC), 12)

    assert picked(series, second).gust_mph - picked(series, first).gust_mph == 1


def test_an_eta_without_a_time_zone_is_refused():
    with pytest.raises(ValueError):
        picked(SERIES, datetime(2026, 12, 24, 14, 0))


@pytest.mark.parametrize(
    ("gaps", "eta"),
    [
        ({"wind_mph": [2]}, at(14)),  # wind missing at the hour used
        ({"wind_mph": [3]}, at(14, 20)),  # wind missing at the later hour of the blend
        ({"wind_mph": [2]}, at(14, 20)),  # wind missing at the earlier hour of the blend
        ({"gust_mph": [3]}, at(14, 20)),
        ({"rain_in": [3]}, at(14, 20)),
        ({"snow_in": [3]}, at(14, 20)),
    ],
)
def test_a_gap_in_a_value_that_is_needed_is_an_error_never_calm_weather(gaps, eta):
    with pytest.raises(WeatherMissing):
        picked(series_for(at(12), 6, **gaps), eta)


def test_gaps_in_hours_that_are_not_needed_do_not_matter():
    series = series_for(at(12), 6, wind_mph=[0, 5], gust_mph=[0, 2], rain_in=[1], snow_in=[4])

    assert picked(series, at(14, 20)).gust_mph == 45


def test_a_gap_at_the_later_wind_hour_does_not_matter_when_the_eta_is_on_the_hour():
    series = series_for(at(12), 6, wind_mph=[3])

    assert picked(series, at(14)).wind_mph == 24


@pytest.mark.parametrize("eta", [at(11, 30), at(17, 30), at(18), at(9)])
def test_an_eta_outside_the_hours_we_have_is_an_error(eta):
    with pytest.raises(WeatherMissing):
        picked(SERIES, eta)


# weather_at: the forecast limit ------------------------------------------------------------


@pytest.mark.parametrize(
    "eta",
    [
        datetime(2027, 1, 7, 23, 0, 1, tzinfo=UTC),  # a second after the last forecast hour
        datetime(2027, 1, 8, 0, 0, tzinfo=UTC),
        datetime(2027, 2, 1, 12, 0, tzinfo=UTC),
    ],
)
def test_an_eta_after_the_forecast_ends_is_refused_before_anything_is_fetched(eta):
    fetch = FakeForecast()

    with pytest.raises(BeyondForecast):
        weather_at([(*DENVER, NOON), (*CHICAGO, eta)], now=NOW, fetch=fetch)

    assert fetch.calls == []
    assert ForecastPoint.objects.count() == 0


@pytest.mark.parametrize(
    "eta",
    [
        datetime(2027, 1, 7, 22, 30, tzinfo=UTC),
        datetime(2027, 1, 7, 23, 0, tzinfo=UTC),  # the last hour exactly
    ],
)
def test_the_last_forecast_hour_can_still_be_used(eta):
    weather_at([(*DENVER, eta)], now=NOW, fetch=FakeForecast())


# weather_at: fetching and caching ----------------------------------------------------------


def test_places_in_one_cell_share_one_fetch_and_one_forecast():
    fetch = FakeForecast()

    a, b = weathers(
        [(*DENVER, NOON + timedelta(minutes=20)), (*DENVER_NEARBY, NOON + timedelta(minutes=20))],
        now=NOW,
        fetch=fetch,
    )

    assert len(fetch.calls) == 1
    assert fetch.calls[0][0] == [DENVER_CELL]  # asks for the cell, not for each place
    assert a == b
    # 12:20: wind is a third of the way from the 12:00 reading (22) to the 13:00 one (23). The
    # rest come from the hour stamped 13:00.
    assert a == Weather(
        wind_mph=pytest.approx(22 + 1 / 3), gust_mph=43, rain_in_per_hr=0.13, snow_in_per_hr=1.3
    )


def test_every_cell_goes_in_one_request_covering_the_hours_of_every_eta():
    fetch = FakeForecast()

    denver, chicago = weathers(
        [(*DENVER, NOON), (*CHICAGO, NOON + timedelta(hours=5, minutes=20))], now=NOW, fetch=fetch
    )

    assert len(fetch.calls) == 1
    points, start, end = fetch.calls[0]
    assert points == [DENVER_CELL, CHICAGO_CELL]
    # From the earliest ETA's hour to the hour that covers the latest: 12:00 to 18:00.
    assert (start, end) == (NOON, NOON + 6 * HOUR)
    assert denver.gust_mph == 42  # 30 + 12
    assert chicago.gust_mph == 48  # the hour stamped 18:00


def test_batches_fetched_before_a_refusal_are_kept_so_a_retry_asks_for_less(settings):
    settings.OPEN_METEO_BATCH_SIZE = 1
    fetch = FakeForecast()
    samples = [(*DENVER, NOON), (*CHICAGO, NOON)]

    def refuse_the_second(points, start, end):
        if fetch.calls:
            raise ProviderUnavailable("weather")
        return fetch(points, start, end)

    with pytest.raises(ProviderUnavailable):
        weather_at(samples, now=NOW, fetch=refuse_the_second)
    weather_at(samples, now=NOW, fetch=fetch)

    assert [points for points, _, _ in fetch.calls] == [[DENVER_CELL], [CHICAGO_CELL]]


def test_a_second_trip_over_the_same_cells_and_hours_uses_the_saved_forecast():
    fetch = FakeForecast()
    samples = [(*DENVER, NOON), (*CHICAGO, NOON + timedelta(hours=3))]

    first = weathers(samples, now=NOW, fetch=fetch)
    second = weathers(samples, now=NOW + timedelta(minutes=30), fetch=fetch)

    assert len(fetch.calls) == 1
    assert second == first


def test_a_saved_forecast_is_used_for_less_than_an_hour():
    fetch = FakeForecast()
    samples = [(*DENVER, NOON)]
    weather_at(samples, now=NOW, fetch=fetch)

    weather_at(samples, now=NOW + CACHE_MAX_AGE - timedelta(seconds=1), fetch=fetch)
    assert len(fetch.calls) == 1

    later = NOW + CACHE_MAX_AGE + timedelta(seconds=1)
    weather_at(samples, now=later, fetch=fetch)

    assert len(fetch.calls) == 2
    # The row is replaced, not duplicated.
    [row] = ForecastPoint.objects.all()
    assert row.fetched_at == later


def test_a_saved_forecast_covering_the_hours_needed_is_used():
    fetch = FakeForecast()
    # Saves hours 12:00 to 17:00.
    weather_at([(*DENVER, NOON), (*DENVER, NOON + 5 * HOUR)], now=NOW, fetch=fetch)

    weather_at([(*DENVER, NOON + 2 * HOUR)], now=NOW, fetch=fetch)  # inside
    weather_at([(*DENVER, NOON), (*DENVER, NOON + 5 * HOUR)], now=NOW, fetch=fetch)  # exactly it

    assert len(fetch.calls) == 1


@pytest.mark.parametrize(
    "eta",
    [
        NOON + 6 * HOUR,  # a later hour than the saved forecast reaches
        NOON + timedelta(hours=5, minutes=1),  # 17:01 is in the hour stamped 18:00
        NOON - HOUR,  # an earlier hour than it starts at
        NOON - timedelta(minutes=1),  # 11:59 blends the 11:00 reading
    ],
)
def test_a_saved_forecast_that_does_not_reach_the_hours_needed_is_fetched_again(eta):
    fetch = FakeForecast()
    weather_at([(*DENVER, NOON), (*DENVER, NOON + 5 * HOUR)], now=NOW, fetch=fetch)

    weather_at([(*DENVER, eta)], now=NOW, fetch=fetch)

    assert len(fetch.calls) == 2
    assert ForecastPoint.objects.count() == 1


def test_only_the_cells_that_are_missing_are_fetched():
    fetch = FakeForecast()
    weather_at([(*DENVER, NOON)], now=NOW, fetch=fetch)

    weather_at([(*DENVER, NOON), (*CHICAGO, NOON)], now=NOW, fetch=fetch)

    assert fetch.calls[1][0] == [CHICAGO_CELL]
    assert ForecastPoint.objects.count() == 2


def test_the_saved_row_holds_the_cell_start_fetch_time_and_four_lists():
    weather_at([(*DENVER, NOON + timedelta(minutes=20))], now=NOW, fetch=FakeForecast())

    [row] = ForecastPoint.objects.all()
    assert (row.cell_lat, row.cell_lon) == DENVER_CELL
    assert row.start_hour == NOON
    assert row.fetched_at == NOW
    assert set(row.hourly) == {"wind", "gust", "rain", "snow"}
    assert row.hourly["wind"] == [22, 23]  # hours 12:00 and 13:00
    assert row.hourly["gust"] == [42, 43]


def test_a_failed_request_raises_and_saves_nothing():
    def down(points, start, end):
        raise ProviderUnavailable("weather")

    with pytest.raises(ProviderUnavailable):
        weather_at([(*DENVER, NOON)], now=NOW, fetch=down)

    assert ForecastPoint.objects.count() == 0


def test_no_samples_means_no_work():
    fetch = FakeForecast()

    assert weather_at([], now=NOW, fetch=fetch) == []
    assert fetch.calls == []


# A gap in the forecast: fetch again, fill a short gap, use the next cell, or fail ---------------

ETA = NOON + 2 * HOUR  # 14:00 exactly, which needs every 14:00 value
REAL_AT_ETA = Weather(wind_mph=24, gust_mph=44, rain_in_per_hr=0.14, snow_in_per_hr=1.4)


def test_ordinary_weather_is_not_an_estimate():
    [result] = weather_at([(*DENVER, ETA)], now=NOW, fetch=FakeForecast())

    assert result == ForecastWeather(REAL_AT_ETA, estimated=False)


def test_a_gap_that_is_gone_when_fetched_again_gives_the_real_weather():
    fetch = FakeForecast({"wind_mph": [ETA]}, {})

    [result] = weather_at([(*DENVER, ETA)], now=NOW, fetch=fetch)

    assert result == ForecastWeather(REAL_AT_ETA, estimated=False)
    assert len(fetch.calls) == 2
    # The second request skips the saved copy and asks for 3 hours either side of the trip's hours.
    assert fetch.calls[1] == ([DENVER_CELL], ETA - 3 * HOUR, ETA + 3 * HOUR)
    [row] = ForecastPoint.objects.all()
    assert None not in row.hourly["wind"]
    assert row.start_hour == ETA - 3 * HOUR


def test_fetching_again_ignores_a_saved_copy_that_already_has_the_gap():
    gap = {"wind_mph": [ETA]}
    fetch = FakeForecast(gap, gap, {})  # the gap shows twice, then is gone
    samples = [(*DENVER, ETA)]

    [first] = weather_at(samples, now=NOW, fetch=fetch)
    # The saved copy now covers the wide window, gap and all. A second trip must not trust it.
    [second] = weather_at(samples, now=NOW + timedelta(minutes=5), fetch=fetch)

    assert first.estimated is True
    assert second == ForecastWeather(REAL_AT_ETA, estimated=False)
    assert len(fetch.calls) == 3


def test_only_the_cells_with_a_gap_are_fetched_again():
    fetch = FakeForecast({"wind_mph": [ETA]}, {}, gap_cells=[DENVER_CELL])

    denver, chicago = weather_at([(*DENVER, ETA), (*CHICAGO, ETA)], now=NOW, fetch=fetch)

    assert [c[0] for c in fetch.calls] == [[DENVER_CELL, CHICAGO_CELL], [DENVER_CELL]]
    assert not denver.estimated
    assert not chicago.estimated


def test_a_one_hour_gap_that_stays_is_filled_with_the_worse_hour_either_side_and_flagged():
    fetch = FakeForecast({"wind_mph": [ETA]})

    [result] = weather_at([(*DENVER, ETA)], now=NOW, fetch=fetch)

    assert result.estimated is True
    # The 13:00 reading is 23 and the 15:00 reading is 25.
    assert result.weather == Weather(
        wind_mph=25, gust_mph=44, rain_in_per_hr=0.14, snow_in_per_hr=1.4
    )
    assert len(fetch.calls) == 2  # the first look, and the second look that did not help


def test_a_two_hour_gap_is_filled_too():
    fetch = FakeForecast({"gust_mph": [ETA, ETA + HOUR]})

    [result] = weather_at([(*DENVER, ETA + timedelta(minutes=20))], now=NOW, fetch=fetch)

    # 14:20 uses the gust stamped 15:00. The real gusts either side are 43 (13:00) and 46 (16:00).
    assert result.weather.gust_mph == 46
    assert result.estimated is True


def test_a_gap_too_long_to_fill_uses_the_neighbouring_cell_and_is_flagged():
    gap = {"wind_mph": [ETA - HOUR, ETA, ETA + HOUR]}
    fetch = FakeForecast(gap, gap_cells=[DENVER_CELL])

    [result] = weather_at([(*DENVER, ETA)], now=NOW, fetch=fetch)

    east = (39.7, -104.9)  # the cell nearest 39.71, -104.98 after its own
    assert [c[0] for c in fetch.calls] == [[DENVER_CELL], [DENVER_CELL], [east]]
    assert result.estimated is True
    assert result.weather.wind_mph == pytest.approx(24 + 10)  # the east cell's wind runs 10 higher
    assert result.weather.gust_mph == 44


def test_if_nothing_helps_the_trip_fails_after_three_looks():
    gap = {"wind_mph": [ETA - HOUR, ETA, ETA + HOUR]}
    fetch = FakeForecast(gap)  # every cell has the gap

    with pytest.raises(WeatherMissing):
        weather_at([(*DENVER, ETA)], now=NOW, fetch=fetch)

    assert len(fetch.calls) == 3  # first look, fetch again, the next cell over


def test_every_place_is_dealt_with_on_its_own_in_the_same_order_as_the_input():
    fetch = FakeForecast({"wind_mph": [ETA]}, gap_cells=[DENVER_CELL])

    denver, chicago = weather_at([(*DENVER, ETA), (*CHICAGO, ETA)], now=NOW, fetch=fetch)

    assert denver.estimated is True
    assert chicago.estimated is False
    assert denver.weather.wind_mph == 25
    assert chicago.weather.wind_mph == pytest.approx(24 + (-87.6 + 105) * 100)


def test_the_last_forecast_hour_is_not_asked_past_when_looking_again():
    last = forecast_last_hour(NOW)
    fetch = FakeForecast({"wind_mph": [last]}, {})

    weather_at([(*DENVER, last)], now=NOW, fetch=fetch)

    assert fetch.calls[1][2] == last  # not last + 3 hours, which Open-Meteo would refuse


# pick_weather with gap filling on ----------------------------------------------------------


def test_filling_is_off_unless_asked_for():
    with pytest.raises(WeatherMissing):
        pick_weather(series_for(at(12), 6, wind_mph=[2]), at(14))


def test_a_filled_gap_takes_the_larger_neighbour_whichever_side_it_is_on():
    falling = HourlySeries(at(12), (30.0, None, 10.0), (0.0,) * 3, (0.0,) * 3, (0.0,) * 3)
    rising = HourlySeries(at(12), (10.0, None, 30.0), (0.0,) * 3, (0.0,) * 3, (0.0,) * 3)

    assert pick_weather(falling, at(13), fill_gaps=True).weather.wind_mph == 30
    assert pick_weather(rising, at(13), fill_gaps=True).weather.wind_mph == 30


@pytest.mark.parametrize(("gap", "fillable"), [([3], True), ([3, 4], True), ([2, 3, 4], False)])
def test_gaps_up_to_two_hours_are_filled_and_longer_ones_are_not(gap, fillable):
    series = series_for(at(12), 8, gust_mph=gap)  # hours 12:00 to 19:00
    eta = at(14, 20)  # uses the gust stamped 15:00, which is index 3

    if fillable:
        assert pick_weather(series, eta, fill_gaps=True).estimated is True
    else:
        with pytest.raises(WeatherMissing):
            pick_weather(series, eta, fill_gaps=True)


@pytest.mark.parametrize("gap", [[0], [5]])
def test_a_gap_at_the_edge_of_the_data_has_no_hour_on_one_side_so_is_not_filled(gap):
    series = series_for(at(12), 6, wind_mph=gap)

    with pytest.raises(WeatherMissing):
        pick_weather(series, at(12) if gap == [0] else at(17), fill_gaps=True)


def test_hours_that_are_not_there_at_all_are_never_filled():
    with pytest.raises(WeatherMissing):
        pick_weather(SERIES, at(20), fill_gaps=True)


def test_a_gap_in_an_hour_that_is_not_used_is_not_an_estimate():
    series = series_for(at(12), 6, gust_mph=[0], wind_mph=[5])

    assert pick_weather(series, at(14), fill_gaps=True).estimated is False


# The neighbouring cell ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("place", "neighbour"),
    [
        ((39.71, -104.98), (39.7, -104.9)),  # just east of its cell's centre
        ((39.70, -105.04), (39.7, -105.1)),  # just west
        ((39.74, -105.0), (39.8, -105.0)),  # just north
        ((39.66, -105.0), (39.6, -105.0)),  # just south
    ],
)
def test_the_nearest_neighbouring_cell_is_on_the_side_the_place_leans_towards(place, neighbour):
    assert nearest_neighbour_cell(*place) == neighbour
