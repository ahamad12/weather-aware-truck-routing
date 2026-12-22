import math

import pytest

from safety.risk import (
    RiskLevel,
    Weather,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
)

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = RiskLevel
LIGHT_LOAD = 10_000


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, LOW),
        (24.9, LOW),
        (25, MODERATE),
        (34, MODERATE),
        (34.9, MODERATE),
        (35, HIGH),
        (44, HIGH),
        (44.9, HIGH),
        (45, SEVERE),
        (54, SEVERE),
        (54.9, SEVERE),
        (55, NO_TRAVEL),
        (90, NO_TRAVEL),
    ],
)
def test_wind_bands(mph, expected):
    assert classify_wind(mph, LIGHT_LOAD) == expected


@pytest.mark.parametrize(
    ("mph", "load_lb", "expected"),
    [
        # 45-54 mph becomes No Travel above 30,000 lb
        (45, 30_000, SEVERE),
        (45, 30_001, NO_TRAVEL),
        (54.9, 30_001, NO_TRAVEL),
        # 35-44 mph becomes Severe above 40,000 lb
        (35, 40_000, HIGH),
        (35, 40_001, SEVERE),
        (44.9, 40_001, SEVERE),
        # 30,001-40,000 lb does not change the 35-44 mph band
        (44.9, 30_001, HIGH),
        # below 35 mph the load never matters; from 55 mph it is always No Travel
        (34.9, 80_000, MODERATE),
        (24.9, 80_000, LOW),
        (55, 0, NO_TRAVEL),
    ],
)
def test_load_rules(mph, load_lb, expected):
    assert classify_wind(mph, load_lb) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, LOW),
        (0.099, LOW),
        (0.10, MODERATE),
        (0.249, MODERATE),
        (0.25, HIGH),
        (0.499, HIGH),
        (0.50, SEVERE),
        (1.00, SEVERE),
        (1.001, NO_TRAVEL),
    ],
)
def test_rain_bands(rate, expected):
    assert classify_rain(rate) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, LOW),
        (0.49, LOW),
        (0.5, MODERATE),
        (0.99, MODERATE),
        (1.0, HIGH),
        (1.99, HIGH),
        (2.0, SEVERE),
        (3.0, SEVERE),
        (3.01, NO_TRAVEL),
    ],
)
def test_snow_bands(rate, expected):
    assert classify_snow(rate) == expected


@pytest.mark.parametrize(
    ("weather", "expected"),
    [
        (Weather(10, 10, 0, 0), LOW),
        (Weather(36, 36, 0.1, 0.5), HIGH),
        (Weather(10, 10, 0.6, 0), SEVERE),
        (Weather(10, 10, 0, 3.5), NO_TRAVEL),
    ],
)
def test_worst_condition_sets_the_level(weather, expected):
    assert assess(weather, LIGHT_LOAD).level == expected


def test_load_does_not_change_rain_or_snow():
    result = assess(Weather(0, 0, 0.3, 1.5), 80_000)
    assert (result.wind, result.rain, result.snow) == (LOW, HIGH, HIGH)


def test_gusts_warn_without_changing_the_level():
    result = assess(Weather(12.5, 35.6, 0, 0), LIGHT_LOAD)
    assert result.level == LOW
    assert result.gust_warning


def test_no_gust_warning_when_gusts_share_the_wind_band():
    assert not assess(Weather(26, 33, 0, 0), LIGHT_LOAD).gust_warning


@pytest.mark.parametrize(
    ("wind", "gust", "load_lb", "expected"),
    [
        (35, 35, 10_000, True),
        (20, 35, 0, True),  # gusts alone are enough
        (34.9, 34.9, 0, False),
        (50, 60, 10_001, False),
    ],
)
def test_light_load_in_strong_wind_warns(wind, gust, load_lb, expected):
    assert assess(Weather(wind, gust, 0, 0), load_lb).light_load_warning is expected


def test_light_load_warning_does_not_change_the_level():
    result = assess(Weather(36, 36, 0, 0), 5_000)
    assert result.level == HIGH
    assert result.light_load_warning


@pytest.mark.parametrize("bad", [None, math.nan, math.inf, -1])
@pytest.mark.parametrize("position", range(4))
def test_missing_or_invalid_weather_is_refused(bad, position):
    values = [0, 0, 0, 0]
    values[position] = bad
    with pytest.raises(ValueError):
        assess(Weather(*values), LIGHT_LOAD)


@pytest.mark.parametrize("bad", [None, math.nan, -1])
def test_invalid_load_is_refused(bad):
    with pytest.raises(ValueError):
        classify_wind(10, bad)
