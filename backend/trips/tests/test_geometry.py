import math
import time

import pytest

from trips.services.geometry import (
    cumulative_distances_m,
    haversine_m,
    offset_point,
    point_at_distance,
    resample,
    route_length_m,
    shared_fraction,
    simplify_line,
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


# Position along a route ------------------------------------------------------------------------


def test_cumulative_distances_start_at_zero_and_end_at_the_given_total():
    line = east_line(40, -100, -99)

    cumulative = cumulative_distances_m(line, total_m=90_000)

    assert len(cumulative) == len(line)
    assert cumulative[0] == 0
    assert cumulative[-1] == pytest.approx(90_000)
    assert cumulative == sorted(cumulative)


def test_cumulative_distances_are_scaled_to_the_providers_total():
    line = east_line(40, -100, -99)
    actual = route_length_m(line)

    scaled = cumulative_distances_m(line, total_m=actual * 1.01)
    plain = cumulative_distances_m(line, total_m=actual)

    assert scaled[10] == pytest.approx(plain[10] * 1.01)


def test_cumulative_distances_repeat_at_a_repeated_point():
    line = [(40.0, -100.0), (40.0, -99.9), (40.0, -99.9), (40.0, -99.8)]

    cumulative = cumulative_distances_m(line, total_m=1_000)

    assert cumulative[1] == cumulative[2]


def test_a_route_with_no_length_has_no_distances():
    with pytest.raises(ValueError):
        cumulative_distances_m([(40.0, -100.0), (40.0, -100.0)], total_m=0)


def test_point_at_distance_follows_the_route_around_a_corner():
    # 1 degree of latitude north, then 1 degree of longitude east: the first leg is about 111 km.
    line = [(40.0, -100.0), (41.0, -100.0), (41.0, -99.0)]
    cumulative = cumulative_distances_m(line, total_m=route_length_m(line))
    leg_m = haversine_m(line[0], line[1])

    quarter = point_at_distance(line, cumulative, leg_m / 2)
    corner = point_at_distance(line, cumulative, leg_m)
    later = point_at_distance(line, cumulative, cumulative[-1])

    assert quarter == pytest.approx((40.5, -100.0), abs=1e-6)
    assert corner == pytest.approx((41.0, -100.0), abs=1e-6)
    assert later == line[-1]


def test_point_at_distance_skips_repeated_points():
    line = [(40.0, -100.0), (40.0, -99.9), (40.0, -99.9), (40.0, -99.8)]
    cumulative = cumulative_distances_m(line, total_m=route_length_m(line))
    half = cumulative[-1] / 2

    assert point_at_distance(line, cumulative, half) == pytest.approx((40.0, -99.9), abs=1e-6)
    just_after = point_at_distance(line, cumulative, half + 100)
    assert just_after[1] > -99.9


def test_point_at_distance_at_the_ends():
    line = east_line(40, -100, -99)
    cumulative = cumulative_distances_m(line, total_m=route_length_m(line))

    assert point_at_distance(line, cumulative, 0) == line[0]
    assert point_at_distance(line, cumulative, cumulative[-1]) == line[-1]


@pytest.mark.parametrize("distance", [-1, 1_000_000])
def test_point_at_distance_refuses_a_distance_off_the_route(distance):
    line = east_line(40, -100, -99)
    cumulative = cumulative_distances_m(line, total_m=route_length_m(line))

    with pytest.raises(ValueError):
        point_at_distance(line, cumulative, distance)


# Simplifying a line for drawing ----------------------------------------------------------------


def distance_to_polyline_m(point, polyline):
    """Shortest distance in metres from a point to a polyline, on a flat local map."""
    lat0 = point[0]
    k = math.cos(math.radians(lat0))

    def xy(p):
        return ((p[1] - point[1]) * k * M_PER_DEG_LAT, (p[0] - point[0]) * M_PER_DEG_LAT)

    best = math.inf
    for a, b in zip(polyline, polyline[1:], strict=False):
        (ax, ay), (bx, by) = xy(a), xy(b)
        dx, dy = bx - ax, by - ay
        length2 = dx * dx + dy * dy
        t = 0 if length2 == 0 else max(0, min(1, -(ax * dx + ay * dy) / length2))
        best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best


def noisy(points, metres):
    """Move each point a deterministic few metres, like the wobble of a road centre line."""
    shift = metres / M_PER_DEG_LAT
    return [(lat + shift * math.sin(i * 7.3), lon) for i, (lat, lon) in enumerate(points)]


def test_a_line_with_few_enough_points_is_left_alone():
    line = east_line(40, -100, -99, n=50)

    assert simplify_line(line, max_points=2000) == line


def test_a_straight_road_with_a_little_wobble_becomes_its_two_ends():
    line = noisy(east_line(40, -100, -98, n=1000), metres=5)

    simplified = simplify_line(line, max_points=10)

    assert simplified == [line[0], line[-1]]


def test_a_corner_is_kept():
    north = [(40.0 + i * 0.001, -100.0) for i in range(500)]
    east = [(north[-1][0], -100.0 + i * 0.001) for i in range(1, 500)]
    line = north + east

    simplified = simplify_line(line, max_points=10)

    assert simplified == [line[0], north[-1], line[-1]]


def test_both_ends_are_always_kept_and_the_limit_is_respected():
    line = [(40 + 0.05 * math.sin(i / 30), -100 + i * 0.001) for i in range(5_000)]

    simplified = simplify_line(line, max_points=100)

    assert len(simplified) <= 100
    assert simplified[0] == line[0]
    assert simplified[-1] == line[-1]


def test_the_simplified_line_stays_close_to_the_original():
    # A wave 5 km tall, so about 100 points are needed to follow it closely.
    line = [(40 + 0.045 * math.sin(i / 60), -100 + i * 0.001) for i in range(3_000)]

    simplified = simplify_line(line, max_points=300)

    assert len(simplified) <= 300
    assert max(distance_to_polyline_m(p, simplified) for p in line) < 500


def test_a_very_long_route_is_cut_down_quickly():
    line = noisy([(40 + 0.5 * math.sin(i / 2_000), -120 + i * 0.0008) for i in range(57_000)], 20)

    started = time.perf_counter()
    simplified = simplify_line(line, max_points=2_000)
    elapsed = time.perf_counter() - started

    assert len(simplified) <= 2_000
    assert elapsed < 5  # a quadratic version would take minutes
