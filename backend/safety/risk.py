"""Weather risk rules from the assessment brief.

Pure Python with no web or network code, so checkpoints and the heatmap can
share it and every threshold can be tested directly.
"""

import math
from dataclasses import dataclass
from enum import IntEnum


class RiskLevel(IntEnum):
    LOW = 1
    MODERATE = 2
    HIGH = 3
    SEVERE = 4
    NO_TRAVEL = 5


# Where Moderate, High, Severe and No Travel begin.
WIND_BANDS_MPH = (25, 35, 45, 55)
RAIN_BANDS_IN_PER_HR = (0.10, 0.25, 0.50, 1.00)
SNOW_BANDS_IN_PER_HR = (0.5, 1.0, 2.0, 3.0)

# "Greater than" limits: a load of exactly this weight is not affected.
SEVERE_WIND_LOAD_LIMIT_LB = 30_000
HIGH_WIND_LOAD_LIMIT_LB = 40_000

# Light trailers tip over more easily than heavy ones, the opposite of what the brief's load rules
# cover, so this only warns and never changes a level. Both numbers are our own defaults.
LIGHT_LOAD_LIMIT_LB = 10_000
LIGHT_LOAD_WIND_WARNING_MPH = WIND_BANDS_MPH[1]


@dataclass(frozen=True)
class Weather:
    wind_mph: float
    gust_mph: float
    rain_in_per_hr: float
    snow_in_per_hr: float


@dataclass(frozen=True)
class RiskAssessment:
    wind: RiskLevel
    rain: RiskLevel
    snow: RiskLevel
    gust_warning: bool
    light_load_warning: bool

    @property
    def level(self) -> RiskLevel:
        """The worst single condition decides the overall level."""
        return max(self.wind, self.rain, self.snow)


def classify_wind(wind_mph: float, load_lb: float) -> RiskLevel:
    _require_measurement("wind", wind_mph)
    _require_measurement("load", load_lb)

    level = RiskLevel(1 + sum(wind_mph >= start for start in WIND_BANDS_MPH))
    if level == RiskLevel.SEVERE and load_lb > SEVERE_WIND_LOAD_LIMIT_LB:
        return RiskLevel.NO_TRAVEL
    if level == RiskLevel.HIGH and load_lb > HIGH_WIND_LOAD_LIMIT_LB:
        return RiskLevel.SEVERE
    return level


def classify_rain(in_per_hr: float) -> RiskLevel:
    _require_measurement("rain", in_per_hr)
    return _classify_precipitation(in_per_hr, RAIN_BANDS_IN_PER_HR)


def classify_snow(in_per_hr: float) -> RiskLevel:
    _require_measurement("snow", in_per_hr)
    return _classify_precipitation(in_per_hr, SNOW_BANDS_IN_PER_HR)


def assess(weather: Weather, load_lb: float) -> RiskAssessment:
    """Score one place at one time.

    Sustained wind sets the wind level. Gusts only raise a warning, when they
    would have scored worse than the sustained wind. A light load in strong wind or gusts also
    only warns.
    """
    wind = classify_wind(weather.wind_mph, load_lb)
    return RiskAssessment(
        wind=wind,
        rain=classify_rain(weather.rain_in_per_hr),
        snow=classify_snow(weather.snow_in_per_hr),
        gust_warning=classify_wind(weather.gust_mph, load_lb) > wind,
        light_load_warning=load_lb <= LIGHT_LOAD_LIMIT_LB
        and max(weather.wind_mph, weather.gust_mph) >= LIGHT_LOAD_WIND_WARNING_MPH,
    )


def _classify_precipitation(rate: float, bands: tuple[float, ...]) -> RiskLevel:
    """The brief lists shared edges (0.10-0.25, 0.25-0.50), so the higher band
    wins, except that No Travel starts strictly above its limit."""
    *lower_bands, no_travel_limit = bands
    if rate > no_travel_limit:
        return RiskLevel.NO_TRAVEL
    return RiskLevel(1 + sum(rate >= start for start in lower_bands))


def _require_measurement(name: str, value: float | None) -> None:
    """Missing weather must never be scored as Low."""
    if value is None or not math.isfinite(value) or value < 0:
        raise ValueError(f"{name} must be a non-negative number, got {value!r}")
