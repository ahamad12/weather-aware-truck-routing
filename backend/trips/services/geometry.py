"""Distances and shapes along routes. Pure Python with no Django or network code.

Routes are lists of (latitude, longitude) points. A route through a via point repeats the point
where its legs meet, so every function here tolerates repeated points.
"""

import math
from bisect import bisect_right
from collections import defaultdict
from collections.abc import Sequence
from itertools import pairwise
from typing import Literal

from providers.types import LatLon

EARTH_RADIUS_M = 6_371_000
M_PER_DEG_LAT = math.pi * EARTH_RADIUS_M / 180

# Two roads closer than this count as the same road.
SHARED_ROAD_TOLERANCE_M = 150
# Spacing of the points used to compare routes. Finer than the tolerance, so no stretch is skipped.
COMPARE_STEP_M = 100


def haversine_m(a: LatLon, b: LatLon) -> float:
    """Great-circle distance in metres."""
    lat_a, lon_a, lat_b, lon_b = map(math.radians, (*a, *b))
    h = (
        math.sin((lat_b - lat_a) / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin((lon_b - lon_a) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(h))


def route_length_m(points: Sequence[LatLon]) -> float:
    return sum(haversine_m(a, b) for a, b in pairwise(points))


def resample(points: Sequence[LatLon], step_m: float) -> list[LatLon]:
    """Points every `step_m` along the route, from its first point to its last.

    The last gap is shorter than `step_m` unless the route length is an exact multiple.
    """
    if step_m <= 0:
        raise ValueError("step_m must be positive")

    result = [points[0]]
    next_at = step_m  # distance from the start of the current segment to the next sample
    for a, b in pairwise(points):
        length = haversine_m(a, b)
        if length == 0:
            continue
        while next_at <= length:
            t = next_at / length
            result.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            next_at += step_m
        next_at -= length

    # Close the route at its real end, unless a sample already landed there.
    if haversine_m(result[-1], points[-1]) > 1e-6:
        result.append(points[-1])
    return result


def shared_fraction(
    a: Sequence[LatLon],
    b: Sequence[LatLon],
    tolerance_m: float = SHARED_ROAD_TOLERANCE_M,
) -> float:
    """The share of route `a` that runs along route `b`, from 0 to 1.

    Not symmetric: a short route inside a long one is fully shared from the short one's side only.
    Callers that need "these overlap too much" should take the larger of both directions.
    """
    samples_a = resample(a, COMPARE_STEP_M)
    samples_b = resample(b, COMPARE_STEP_M)

    # Cells at least `tolerance_m` wide everywhere on route b, so a point's neighbours within the
    # tolerance are always in its own cell or the 8 around it. Longitude degrees shrink with
    # latitude, so size them for the northernmost point.
    widest_lat = max(abs(lat) for lat, _ in samples_b)
    cell_lat = tolerance_m / M_PER_DEG_LAT
    cell_lon = tolerance_m / (M_PER_DEG_LAT * max(math.cos(math.radians(widest_lat)), 1e-6))

    def cell(point: LatLon) -> tuple[int, int]:
        return math.floor(point[0] / cell_lat), math.floor(point[1] / cell_lon)

    grid: dict[tuple[int, int], list[LatLon]] = defaultdict(list)
    for point in samples_b:
        grid[cell(point)].append(point)

    def near_b(point: LatLon) -> bool:
        row, col = cell(point)
        return any(
            haversine_m(point, other) <= tolerance_m
            for d_row in (-1, 0, 1)
            for d_col in (-1, 0, 1)
            for other in grid.get((row + d_row, col + d_col), ())
        )

    return sum(near_b(point) for point in samples_a) / len(samples_a)


def offset_point(
    points: Sequence[LatLon],
    at_fraction: float,
    distance_m: float,
    side: Literal["left", "right"],
) -> LatLon:
    """A point `distance_m` to one side of the route, `at_fraction` of the way along it.

    Left and right are as seen when driving from the start to the end. It is a straight line to
    the side and may not be on a road; the routing service snaps it.
    """
    if not 0 <= at_fraction <= 1:
        raise ValueError("at_fraction must be between 0 and 1")

    target = route_length_m(points) * at_fraction
    travelled = 0.0
    anchor, heading = points[0], None
    for a, b in pairwise(points):
        length = haversine_m(a, b)
        if length == 0:
            continue
        heading = _bearing_deg(a, b)
        if travelled + length >= target:
            t = (target - travelled) / length
            anchor = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            break
        travelled += length
        anchor = b

    if heading is None:
        raise ValueError("route has no length")
    return _destination(anchor, heading + (-90 if side == "left" else 90), distance_m)


def cumulative_distances_m(points: Sequence[LatLon], total_m: float) -> list[float]:
    """The distance along the route at each point, from 0 to `total_m`.

    The line is measured point to point and then scaled so it ends at `total_m`, the length the
    routing service reports. Its polyline and its total differ slightly, and the total is what its
    travel times are measured against.
    """
    distances = [0.0]
    for a, b in pairwise(points):
        distances.append(distances[-1] + haversine_m(a, b))
    if distances[-1] == 0 or total_m <= 0:
        raise ValueError("the route has no length")
    scale = total_m / distances[-1]
    return [d * scale for d in distances]


def point_at_distance(
    points: Sequence[LatLon], cumulative_m: Sequence[float], distance_m: float
) -> LatLon:
    """The point `distance_m` along the route, from `cumulative_distances_m`.

    A repeated point has the same distance as the one before it and is skipped over.
    """
    total = cumulative_m[-1]
    if not 0 <= distance_m <= total + 1e-6:
        raise ValueError(f"{distance_m} m is off the route, which is {total} m long")

    i = bisect_right(cumulative_m, distance_m) - 1  # the last point at or before the distance
    if i >= len(points) - 1:
        return points[-1]
    a, b = points[i], points[i + 1]
    t = (distance_m - cumulative_m[i]) / (cumulative_m[i + 1] - cumulative_m[i])
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def simplify_line(
    points: Sequence[LatLon], max_points: int = 2_000, first_tolerance_m: float = 30
) -> list[LatLon]:
    """Drop points that barely change the shape, for drawing the route on a map.

    Uses the Douglas-Peucker method: a point is kept only if it lies further than the tolerance from
    the straight line between the points kept around it. The tolerance doubles until at most
    `max_points` are left. The ends are always kept. Each round starts from the last one's result,
    so the shape can drift from the original by up to about twice the final tolerance.
    """
    kept = list(points)
    tolerance = first_tolerance_m
    while len(kept) > max_points:
        kept = _douglas_peucker(kept, tolerance)
        tolerance *= 2
    return kept


def _douglas_peucker(points: Sequence[LatLon], tolerance_m: float) -> list[LatLon]:
    # A flat local map is accurate enough for distances of a few hundred metres.
    lat0 = points[0][0]
    k = math.cos(math.radians(lat0)) * M_PER_DEG_LAT
    xy = [((lon * k), (lat * M_PER_DEG_LAT)) for lat, lon in points]

    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    pending = [(0, len(points) - 1)]
    while pending:
        first, last = pending.pop()
        if last - first < 2:
            continue
        ax, ay = xy[first]
        dx, dy = xy[last][0] - ax, xy[last][1] - ay
        length2 = dx * dx + dy * dy
        farthest, farthest_i = -1.0, first
        for i in range(first + 1, last):
            px, py = xy[i][0] - ax, xy[i][1] - ay
            if length2 == 0:
                distance = math.hypot(px, py)
            else:
                t = max(0.0, min(1.0, (px * dx + py * dy) / length2))
                distance = math.hypot(px - t * dx, py - t * dy)
            if distance > farthest:
                farthest, farthest_i = distance, i
        if farthest > tolerance_m:
            keep[farthest_i] = True
            pending += [(first, farthest_i), (farthest_i, last)]
    return [point for point, kept in zip(points, keep, strict=True) if kept]


def _bearing_deg(a: LatLon, b: LatLon) -> float:
    lat_a, lat_b = math.radians(a[0]), math.radians(b[0])
    d_lon = math.radians(b[1] - a[1])
    y = math.sin(d_lon) * math.cos(lat_b)
    x = math.cos(lat_a) * math.sin(lat_b) - math.sin(lat_a) * math.cos(lat_b) * math.cos(d_lon)
    return math.degrees(math.atan2(y, x)) % 360


def _destination(start: LatLon, bearing_deg: float, distance_m: float) -> LatLon:
    lat, lon = math.radians(start[0]), math.radians(start[1])
    bearing = math.radians(bearing_deg)
    angle = distance_m / EARTH_RADIUS_M
    new_lat = math.asin(
        math.sin(lat) * math.cos(angle) + math.cos(lat) * math.sin(angle) * math.cos(bearing)
    )
    new_lon = lon + math.atan2(
        math.sin(bearing) * math.sin(angle) * math.cos(lat),
        math.cos(angle) - math.sin(lat) * math.sin(new_lat),
    )
    return math.degrees(new_lat), math.degrees(new_lon)
