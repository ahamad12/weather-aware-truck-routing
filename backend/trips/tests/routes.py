"""Routes for tests, built without calling the routing service."""

import math

from providers.types import ProgressMark, ProviderRoute

M = 1609.344  # metres in a mile


def east_route(
    miles: float,
    travel_s: float | None = None,
    marks=None,
    n: int = 200,
    polyline_scale: float = 1.0,
    lat: float = 40.0,
    lon0: float = -100.0,
) -> ProviderRoute:
    """A route due east along a parallel, `miles` long as the routing service counts it.

    `marks` are (miles, seconds) progress points. By default time runs steadily. The drawn line is
    `polyline_scale` times the stated length, as a real polyline differs slightly from its total.
    """
    degrees = miles * M * polyline_scale / (111_195 * math.cos(math.radians(lat)))
    points = tuple((lat, lon0 + degrees * i / (n - 1)) for i in range(n))
    travel_s = travel_s or (marks[-1][1] if marks else 36_000)
    marks = marks or [(0, 0), (miles, travel_s)]
    progress = tuple(
        ProgressMark(round(i / (len(marks) - 1) * (n - 1)), mi * M, s)
        for i, (mi, s) in enumerate(marks)
    )
    return ProviderRoute(points, miles * M, travel_s, progress)
