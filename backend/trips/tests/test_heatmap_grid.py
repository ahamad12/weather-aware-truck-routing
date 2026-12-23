"""The grid of cells laid over the corridor around the routes (R28)."""

import math

import pytest

from trips.services.heatmap import MAX_CELLS, corridor_grid

# Lines are (lat, lon) points, as everywhere in the services.
SHORT = [(40.0, -100.0), (40.0, -99.0)]


def line_east(lat: float, lon0: float, lon1: float, steps: int = 200):
    return [(lat, lon0 + (lon1 - lon0) * i / steps) for i in range(steps + 1)]


def line_between(a, b, steps: int = 400):
    return [
        (a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
        for i in range(steps + 1)
    ]


def inside_a_cell(grid, point) -> bool:
    half = grid.size / 2 + 1e-9
    return any(
        abs(lat - point[0]) <= half and abs(lon - point[1]) <= half for lat, lon in grid.cells
    )


def test_a_short_trip_uses_the_finest_cells_which_are_a_tenth_of_a_degree():
    grid = corridor_grid([SHORT])

    assert grid.size == pytest.approx(0.1)


def test_cell_centres_sit_on_multiples_of_the_cell_size_so_they_line_up_with_saved_forecasts():
    grid = corridor_grid([line_east(40.03, -100.04, -98.0)])

    for lat, lon in grid.cells:
        assert lat / grid.size == pytest.approx(round(lat / grid.size))
        assert lon / grid.size == pytest.approx(round(lon / grid.size))


def test_every_point_of_every_route_is_inside_a_cell():
    routes = [
        line_east(40.0, -100.0, -95.0),
        line_east(40.7, -100.0, -95.0),
        line_between((40.0, -100.0), (41.5, -96.0)),
    ]

    grid = corridor_grid(routes)

    assert all(inside_a_cell(grid, point) for route in routes for point in route)


def test_the_corridor_reaches_a_cell_either_side_of_the_road():
    grid = corridor_grid([line_east(40.0, -100.0, -99.0)])

    lats = {lat for lat, _ in grid.cells}
    assert min(lats) == pytest.approx(39.9)
    assert max(lats) == pytest.approx(40.1)


def test_the_corridor_reaches_a_cell_before_the_start_and_after_the_end():
    grid = corridor_grid([line_east(40.0, -100.0, -99.0)])

    lons = {lon for _, lon in grid.cells}
    assert min(lons) == pytest.approx(-100.1)
    assert max(lons) == pytest.approx(-98.9)


def test_a_cell_is_listed_once_when_routes_share_a_road():
    route = line_east(40.0, -100.0, -99.0)

    assert corridor_grid([route, route]).cells == corridor_grid([route]).cells


def test_routes_apart_each_get_their_own_cells_and_nothing_between_them():
    north = line_east(45.0, -100.0, -99.0)
    south = line_east(35.0, -100.0, -99.0)

    grid = corridor_grid([north, south])

    lats = {lat for lat, _ in grid.cells}
    assert not any(40.0 < lat < 44.0 for lat in lats)
    assert any(lat > 44.0 for lat in lats) and any(lat < 36.0 for lat in lats)


def test_a_long_trip_gets_larger_cells_so_it_stays_within_the_cap():
    # Roughly New York to Los Angeles: 40 degrees of longitude and 6 of latitude.
    routes = [
        line_between((40.7, -74.0), (34.0, -118.2), steps=3000),
        line_between((41.5, -74.0), (35.0, -118.2), steps=3000),
        line_between((39.5, -74.0), (33.0, -118.2), steps=3000),
    ]

    grid = corridor_grid(routes)

    assert 0 < len(grid.cells) <= MAX_CELLS
    assert grid.size > 0.1
    assert all(inside_a_cell(grid, point) for route in routes for point in route)


def test_the_cell_size_is_always_a_whole_number_of_tenths_of_a_degree():
    routes = [line_between((40.7, -74.0), (34.0, -118.2), steps=3000)]

    size = corridor_grid(routes).size

    assert size * 10 == pytest.approx(round(size * 10))


def test_it_picks_the_smallest_size_that_fits_the_cap():
    routes = [line_between((40.7, -74.0), (34.0, -118.2), steps=3000)]
    grid = corridor_grid(routes)

    finer = corridor_grid(routes, max_cells=10**6, min_size_tenths=round(grid.size * 10) - 1)

    assert len(finer.cells) > MAX_CELLS


def test_the_cap_can_be_set_lower():
    grid = corridor_grid([line_east(40.0, -100.0, -90.0)], max_cells=50)

    assert len(grid.cells) <= 50
    assert grid.size > 0.1


def test_cells_come_in_a_fixed_order_south_to_north_then_west_to_east():
    grid = corridor_grid([line_between((40.0, -100.0), (41.0, -99.0))])

    assert grid.cells == sorted(grid.cells)


def test_the_same_routes_always_give_the_same_grid():
    routes = [line_between((40.0, -100.0), (41.0, -95.0))]

    assert corridor_grid(routes) == corridor_grid(routes)


def test_a_route_of_one_point_still_gets_a_block_of_cells():
    grid = corridor_grid([[(40.0, -100.0)]])

    assert len(grid.cells) == 9


def test_no_routes_is_an_error_not_an_empty_map():
    with pytest.raises(ValueError):
        corridor_grid([])


def test_no_cell_is_further_from_the_road_than_a_cell_and_a_half_each_way():
    route = line_east(40.0, -100.0, -97.0)
    grid = corridor_grid([route])

    for lat, lon in grid.cells:
        nearest = min(math.hypot(lat - p[0], lon - p[1]) for p in route)
        # A cell next to a cell the road passes through: one and a half cells off in each direction.
        assert nearest <= grid.size * 1.5 * math.sqrt(2) + 1e-9
