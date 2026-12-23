"""Run route selection against live TomTom for the 7 test trips (task 5 of the plan).

    python manage.py try_routes            all 7 trips
    python manage.py try_routes denver     only trips whose name contains "denver"

Each trip costs at least one TomTom request, and up to seven when routes must be generated.
"""

import time
from itertools import combinations

from django.core.management.base import BaseCommand

from providers.routing import fetch_truck_routes
from trips.services.geometry import shared_fraction
from trips.services.routing import find_routes

# 35,000 lb load plus the assumed 35,000 lb empty truck, as in docs/routing-test.md.
GROSS_LB = 70_000

CITIES = {
    "Kansas City": (39.0997, -94.5786),
    "St. Louis": (38.6270, -90.1994),
    "Salt Lake City": (40.7608, -111.8910),
    "Boise": (43.6150, -116.2023),
    "Dallas": (32.7767, -96.7970),
    "Atlanta": (33.7490, -84.3880),
    "Denver": (39.7392, -104.9903),
    "Chicago": (41.8781, -87.6298),
    "Los Angeles": (34.0522, -118.2437),
    "New York": (40.7128, -74.0060),
    "Seattle": (47.6062, -122.3321),
    "Miami": (25.7617, -80.1918),
}
TRIPS = [
    ("Kansas City", "St. Louis"),
    ("Salt Lake City", "Boise"),
    ("Dallas", "Atlanta"),
    ("Denver", "Chicago"),
    ("Los Angeles", "Chicago"),
    ("New York", "Los Angeles"),
    ("Seattle", "Miami"),
]


class Command(BaseCommand):
    help = "Find routes for the 7 test trips with live TomTom and print how many distinct ones."

    def add_arguments(self, parser):
        parser.add_argument("filter", nargs="?", default="", help="only trips containing this text")

    def handle(self, *args, filter="", **options):
        trips = [t for t in TRIPS if filter.lower() in " ".join(t).lower()]
        self.stdout.write(
            "| Trip | Routes | Generated | Extra time vs fastest | Most shared road "
            "| Requests | Time |\n| --- | --- | --- | --- | --- | --- | --- |"
        )
        for origin, destination in trips:
            self.stdout.write(self.run_trip(origin, destination))

    def run_trip(self, origin: str, destination: str) -> str:
        requests = []

        def counting_fetch(*args, **kwargs):
            requests.append(kwargs.get("via"))
            return fetch_truck_routes(*args, **kwargs)

        started = time.monotonic()
        try:
            result = find_routes(
                CITIES[origin], CITIES[destination], GROSS_LB, fetch=counting_fetch
            )
        except Exception as error:  # a dev tool: show what failed and carry on with the next trip
            failure = f"failed: {type(error).__name__}"
            return f"| {origin} to {destination} | {failure} | | | | {len(requests)} | |"
        elapsed = time.monotonic() - started

        routes = result.routes
        fastest = routes[0].route.travel_s
        extra = ", ".join(f"{(c.route.travel_s / fastest - 1) * 100:.0f}%" for c in routes[1:])
        shared = [
            max(
                shared_fraction(a.route.points, b.route.points),
                shared_fraction(b.route.points, a.route.points),
            )
            for a, b in combinations(routes, 2)
        ]
        generated = sum(c.source == "generated" for c in routes)
        return (
            f"| {origin} to {destination} | {len(routes)} | {generated} | {extra or '-'} | "
            f"{max(shared, default=0) * 100:.0f}% | {len(requests)} | {elapsed:.0f} s |"
        )
