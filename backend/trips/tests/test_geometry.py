import math

import pytest

from trips.services.geometry import (
    haversine_m,
    offset_point,
    resample,
    route_length_m,
    shared_fraction,
)

# One degree of longitude along a parallel, in metres, at a latitude.
M_PER_DEG_LAT = 111_195


def deg_lon_to_m(deg: float, lat: float) -> float:
    return deg * M_PER_DEG_LAT * math.cos(math.radians(lat))


def east_line(lat: float, lon_from: float, lon_to: float, n: int = 50):
    """A straight west-to-east line, with many points like a real route."""
    return [(lat, lon_from + (lon_to - lon_from) * i / (n - 1)) for i in range(n)]


def test_haversine_one_degree_of_latitude():
    assert haversine_m((10, 20), (11, 20)) == pytest.approx(M_PER_DEG_LAT, rel=0.001)


def test_haversine_is_symmetric_and_zero_for_the_same_point():
    kansas_city, st_louis = (39.0997, -94.5786), (38.627, -90.1994)
    assert haversine_m(kansas_city, st_louis) == pytest.approx(haversine_m(st_louis, kansas_city))
    assert haversine_m(kansas_city, kansas_city) == 0
    # Straight-line distance is shorter than the 399 km TomTom drive, and not far below it.
    assert 360_000 < haversine_m(kansas_city, st_louis) < 399_000


def test_route_length_adds_up_the_segments_and_ignores_repeated_points():
    line = east_line(40, -100, -99)
    with_repeat = [*line[:10], line[9], *line[10:]]
    assert route_length_m(with_repeat) == pytest.approx(route_length_m(line))
    assert route_length_m(line) == pytest.approx(deg_lon_to_m(1, 40), rel=0.001)


def test_resample_spaces_points_and_keeps_both_ends():
    line = east_line(40, -100, -99.9)  # about 8.5 km
    points = resample(line, 1_000)

    assert points[0] == line[0]
    assert points[-1] == line[-1]
    gaps = [haversine_m(a, b) for a, b in zip(points, points[1:], strict=False)]
    assert all(gap == pytest.approx(1_000, rel=0.01) for gap in gaps[:-1])
    assert 0 < gaps[-1] <= 1_010
    assert len(points) == math.ceil(route_length_m(line) / 1_000) + 1


def test_resample_handles_segments_longer_than_the_step_and_repeated_points():
    line = [(40.0, -100.0), (40.0, -100.0), (40.0, -99.9)]
    points = resample(line, 500)

    assert points[0] == (40.0, -100.0)
    assert points[-1] == (40.0, -99.9)
    assert len(points) > 10


def test_resample_rejects_a_bad_step():
    with pytest.raises(ValueError):
        resample(east_line(40, -100, -99), 0)


@pytest.mark.parametrize("lat", [26, 40, 48])
def test_identical_routes_share_everything(lat):
    line = east_line(lat, -100, -98)
    assert shared_fraction(line, line) == 1.0


def test_routes_five_km_apart_share_nothing():
    a = east_line(40, -100, -99)
    b = east_line(40.045, -100, -99)  # about 5 km north
    assert shared_fraction(a, b) == 0.0


def test_half_overlap_is_about_half_and_is_not_symmetric():
    long = east_line(40, -100, -99.8)
    short = east_line(40, -100, -99.9)

    assert shared_fraction(long, short) == pytest.approx(0.5, abs=0.03)
    assert shared_fraction(short, long) == 1.0


@pytest.mark.parametrize(("offset_m", "expected"), [(100, 1.0), (300, 0.0)])
def test_tolerance_decides_what_counts_as_the_same_road(offset_m, expected):
    a = east_line(40, -100, -99)
    b = east_line(40 + offset_m / M_PER_DEG_LAT, -100, -99)
    assert shared_fraction(a, b, tolerance_m=150) == expected


def test_nearby_roads_are_found_at_high_latitude_where_longitude_degrees_are_short():
    # At 48 N a degree of longitude is only 74 km, so a grid sized for 40 N would miss neighbours.
    a = [(48.0, -120.0 + 0.002 * i) for i in range(200)]
    b = [(48.0 + 120 / M_PER_DEG_LAT, -120.0 + 0.002 * i) for i in range(200)]
    assert shared_fraction(a, b, tolerance_m=150) == 1.0


def test_shared_fraction_copes_with_repeated_points_from_a_via_leg():
    a = east_line(40, -100, -99)
    with_repeat = [*a[:20], a[19], *a[20:]]
    assert shared_fraction(with_repeat, a) == 1.0


def test_offset_point_is_the_asked_distance_to_the_left_or_right_of_travel():
    line = east_line(40, -100, -98)  # heading east
    midpoint = resample(line, route_length_m(line) / 2)[1]

    left = offset_point(line, 0.5, 20_000, "left")
    right = offset_point(line, 0.5, 20_000, "right")

    # Facing east, left is north (higher latitude) and right is south.
    assert left[0] > 40 > right[0]
    assert haversine_m(left, midpoint) == pytest.approx(20_000, rel=0.01)
    assert haversine_m(right, midpoint) == pytest.approx(20_000, rel=0.01)
    assert left[1] == pytest.approx(midpoint[1], abs=0.01)


def test_offset_point_follows_the_fraction_along_the_route():
    line = east_line(40, -100, -98)
    near_start = offset_point(line, 0.25, 1_000, "left")
    near_end = offset_point(line, 0.75, 1_000, "left")

    assert near_start[1] == pytest.approx(-99.5, abs=0.01)
    assert near_end[1] == pytest.approx(-98.5, abs=0.01)


def test_offset_point_rejects_a_fraction_outside_the_route():
    with pytest.raises(ValueError):
        offset_point(east_line(40, -100, -99), 1.2, 1_000, "left")
