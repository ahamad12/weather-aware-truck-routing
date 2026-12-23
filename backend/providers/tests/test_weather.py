from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs

import httpx
import pytest

from providers.errors import ProviderUnavailable
from providers.types import HourlySeries
from providers.weather import fetch_hourly

START = datetime(2026, 12, 24, 6, 0, tzinfo=UTC)
END = datetime(2026, 12, 24, 9, 0, tzinfo=UTC)
UNITS = {
    "time": "unixtime",
    "wind_speed_10m": "mp/h",
    "wind_gusts_10m": "mp/h",
    "rain": "inch",
    "showers": "inch",
    "snowfall": "inch",
}


def location(wind=(3.6, 4.2, 4.8, 5.0), gust=None, rain=None, showers=None, snow=None, units=None):
    """One location's part of an Open-Meteo response, for hours 06:00 to 09:00."""
    n = len(wind)
    times = [int((START + timedelta(hours=i)).timestamp()) for i in range(n)]
    return {
        "latitude": 39.7469,  # Open-Meteo reports the grid point it used, not what we asked for
        "longitude": -104.9871,
        "hourly_units": units or UNITS,
        "hourly": {
            "time": times,
            "wind_speed_10m": list(wind),
            "wind_gusts_10m": list(gust or [None if w is None else w + 1 for w in wind]),
            "rain": list(rain or [0.0] * n),
            "showers": list(showers or [0.0] * n),
            "snowfall": list(snow or [0.0] * n),
        },
    }


def client_returning(body, status=200, capture=None):
    def handler(request):
        if capture is not None:
            capture.append(request)
        payload = body(request) if callable(body) else body
        return httpx.Response(status, json=payload)

    return httpx.Client(transport=httpx.MockTransport(handler))


DENVER, CHICAGO = (39.74, -104.98), (41.88, -87.63)


def test_request_asks_for_mph_inches_and_utc_hours():
    seen = []
    fetch_hourly(
        [DENVER, CHICAGO], START, END, client=client_returning([location()] * 2, capture=seen)
    )

    assert len(seen) == 1
    query = parse_qs(seen[0].url.query.decode())
    assert query["wind_speed_unit"] == ["mph"]
    assert query["precipitation_unit"] == ["inch"]
    assert query["timezone"] == ["GMT"]
    assert query["timeformat"] == ["unixtime"]
    assert query["start_hour"] == ["2026-12-24T06:00"]
    assert query["end_hour"] == ["2026-12-24T09:00"]
    assert query["hourly"] == ["wind_speed_10m,wind_gusts_10m,rain,showers,snowfall"]
    assert query["latitude"] == ["39.74,41.88"]
    assert query["longitude"] == ["-104.98,-87.63"]
    assert "apikey" not in query


def test_values_are_read_per_hour_from_the_start_hour():
    body = location(wind=(10, 20, 30, 40), gust=(15, 25, 35, 45), snow=(0, 0.5, 1.0, 0))

    [series] = fetch_hourly([DENVER], START, END, client=client_returning(body))

    assert series == HourlySeries(
        start=START,
        wind_mph=(10, 20, 30, 40),
        gust_mph=(15, 25, 35, 45),
        rain_in=(0.0, 0.0, 0.0, 0.0),
        snow_in=(0, 0.5, 1.0, 0),
    )
    assert series.hours == 4


def test_rain_is_rain_plus_showers():
    # `rain` alone leaves out showers from storms, which would under-score a thunderstorm.
    body = location(rain=(0.1, 0.0, 0.2, 0.0), showers=(0.05, 0.3, 0.0, 0.0))

    [series] = fetch_hourly([DENVER], START, END, client=client_returning(body))

    assert series.rain_in == pytest.approx((0.15, 0.3, 0.2, 0.0))


def test_a_gap_stays_a_gap():
    body = location(wind=(5, None, 6, 7), rain=(0.1, 0.0, None, 0.0), showers=(0.0, None, 0.0, 0.0))

    [series] = fetch_hourly([DENVER], START, END, client=client_returning(body))

    assert series.wind_mph[1] is None
    # Rain is missing if either part is, because half a total is not the total.
    assert series.rain_in[1] is None
    assert series.rain_in[2] is None
    assert series.rain_in[0] == pytest.approx(0.1)


def test_one_location_comes_back_as_an_object_not_a_list():
    [series] = fetch_hourly([DENVER], START, END, client=client_returning(location()))

    assert series.start == START


def test_many_places_are_split_into_batches_and_keep_their_order(settings):
    settings.OPEN_METEO_BATCH_SIZE = 2
    points = [(30.0 + i, -100.0) for i in range(5)]
    seen = []

    def answer(request):
        lats = parse_qs(request.url.query.decode())["latitude"][0].split(",")
        # Tag each answer with its latitude, so order can be checked afterwards.
        return [location(wind=(float(lat),) * 4) for lat in lats]

    result = fetch_hourly(points, START, END, client=client_returning(answer, capture=seen))

    assert len(seen) == 3  # 2 + 2 + 1
    assert [s.wind_mph[0] for s in result] == [30.0, 31.0, 32.0, 33.0, 34.0]


def test_no_places_means_no_request():
    seen = []

    assert fetch_hourly([], START, END, client=client_returning([], capture=seen)) == []
    assert seen == []


@pytest.mark.parametrize(
    ("start", "end"),
    [
        (END, START),  # backwards
        (START.replace(minute=30), END),  # not a whole hour
        (START.replace(tzinfo=None), END),  # no time zone
    ],
)
def test_bad_hours_are_a_programming_error(start, end):
    with pytest.raises(ValueError):
        fetch_hourly([DENVER], start, end, client=client_returning([]))


@pytest.mark.parametrize("status", [400, 429, 500, 503])
def test_refusals_and_outages_mean_unavailable(status):
    body = {"error": True, "reason": "Daily API request limit exceeded."}

    with pytest.raises(ProviderUnavailable) as raised:
        fetch_hourly([DENVER], START, END, client=client_returning(body, status=status))

    assert raised.value.service == "weather"
    assert "limit" not in raised.value.message  # no raw provider text reaches the driver


def test_a_timeout_means_unavailable():
    def handler(request):
        raise httpx.ReadTimeout("timed out", request=request)

    with pytest.raises(ProviderUnavailable):
        fetch_hourly(
            [DENVER], START, END, client=httpx.Client(transport=httpx.MockTransport(handler))
        )


@pytest.mark.parametrize(
    "body",
    [
        {"error": True},  # no hourly data
        [location()],  # one answer for two places
        location(units=UNITS | {"wind_speed_10m": "km/h"}),  # wrong wind unit
        location(units=UNITS | {"snowfall": "cm"}),  # wrong snow unit
        location(units=UNITS | {"rain": "mm"}),  # wrong rain unit
    ],
)
def test_an_answer_we_cannot_trust_is_unavailable(body):
    with pytest.raises(ProviderUnavailable):
        fetch_hourly([DENVER, CHICAGO], START, END, client=client_returning(body))


def test_hours_that_are_not_consecutive_are_unavailable():
    body = location()
    body["hourly"]["time"][2] += 3600  # skips an hour

    with pytest.raises(ProviderUnavailable):
        fetch_hourly([DENVER], START, END, client=client_returning(body))


def test_lists_of_different_lengths_are_unavailable():
    body = location()
    body["hourly"]["wind_gusts_10m"].pop()

    with pytest.raises(ProviderUnavailable):
        fetch_hourly([DENVER], START, END, client=client_returning(body))
