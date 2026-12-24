from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest

from trips.exceptions import InvalidInput
from trips.services.timezones import local_to_utc, time_zone_at


@pytest.mark.parametrize(
    ("lat", "lon", "zone"),
    [
        (39.74, -104.98, "America/Denver"),
        (41.88, -87.63, "America/Chicago"),
        (40.71, -74.01, "America/New_York"),
        (47.61, -122.33, "America/Los_Angeles"),
        (33.45, -112.07, "America/Phoenix"),  # Arizona keeps the same time all year
        (31.76, -106.49, "America/Denver"),  # El Paso is on Mountain time, unlike the rest of Texas
        (37.03, -76.08, "America/New_York"),  # the Chesapeake Bay Bridge-Tunnel is over water
    ],
)
def test_time_zone_at_a_place(lat, lon, zone):
    assert time_zone_at(lat, lon) == zone


def test_the_open_ocean_has_no_time_zone():
    with pytest.raises(ValueError):
        time_zone_at(30.0, -40.0)


@pytest.mark.parametrize(
    ("local", "zone", "expected_utc"),
    [
        ("2026-12-24T06:00", "America/Denver", datetime(2026, 12, 24, 13, 0, tzinfo=UTC)),  # MST
        ("2026-07-01T06:00", "America/Denver", datetime(2026, 7, 1, 12, 0, tzinfo=UTC)),  # MDT
        ("2026-07-01T06:00", "America/Phoenix", datetime(2026, 7, 1, 13, 0, tzinfo=UTC)),
        ("2026-12-24T06:00", "America/New_York", datetime(2026, 12, 24, 11, 0, tzinfo=UTC)),
    ],
)
def test_local_departure_becomes_utc(local, zone, expected_utc):
    result = local_to_utc(local, zone)

    assert result == expected_utc
    assert result.utcoffset().total_seconds() == 0


def test_the_same_utc_moment_is_a_different_wall_time_in_each_zone():
    # Leaving Chicago at 06:00 is 05:00 on the clocks in Denver, one zone west.
    departure = local_to_utc("2026-12-24T06:00", time_zone_at(41.88, -87.63))
    in_denver = departure.astimezone(ZoneInfo(time_zone_at(39.74, -104.98)))

    assert in_denver.hour == 5


@pytest.mark.parametrize(
    ("local", "expected_utc"),
    [
        ("2026-03-08T01:59", datetime(2026, 3, 8, 7, 59, tzinfo=UTC)),  # last minute of CST
        ("2026-03-08T03:00", datetime(2026, 3, 8, 8, 0, tzinfo=UTC)),  # first minute of CDT
    ],
)
def test_times_either_side_of_spring_forward_are_fine(local, expected_utc):
    assert local_to_utc(local, "America/Chicago") == expected_utc


@pytest.mark.parametrize("local", ["2026-03-08T02:00", "2026-03-08T02:30", "2026-03-08T02:59"])
def test_a_time_the_clocks_skip_is_refused_and_names_the_field(local):
    with pytest.raises(InvalidInput) as raised:
        local_to_utc(local, "America/Chicago")

    assert "departure_local" in raised.value.fields


def test_a_time_that_happens_twice_uses_the_first_one():
    # 01:30 happens in CDT (UTC-5) and then again an hour later in CST (UTC-6).
    result = local_to_utc("2026-11-01T01:30", "America/Chicago")

    assert result == datetime(2026, 11, 1, 6, 30, tzinfo=UTC)


def test_a_skipped_time_in_arizona_does_not_exist_because_arizona_never_changes():
    assert local_to_utc("2026-03-08T02:30", "America/Phoenix") == datetime(
        2026, 3, 8, 9, 30, tzinfo=UTC
    )


def test_a_date_too_far_away_to_convert_is_refused():
    with pytest.raises(InvalidInput) as raised:
        local_to_utc("9999-12-31T23:59", "America/Denver")

    assert "departure_local" in raised.value.fields


@pytest.mark.parametrize("bad", ["2026-12-24", "2026-12-24 06:00", "2026-13-01T06:00", "tomorrow"])
def test_text_that_is_not_a_local_date_and_time_is_refused(bad):
    with pytest.raises(InvalidInput) as raised:
        local_to_utc(bad, "America/Denver")

    assert "departure_local" in raised.value.fields
