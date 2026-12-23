"""Plan a whole trip against live TomTom and Open-Meteo (task 8 of the plan).

    python manage.py try_trip denver           trips whose name contains "denver"
    python manage.py try_trip denver --days 3  depart 3 days from now (default 1), at 06:00 local

Each trip costs 1 to 3 TomTom requests and one batch of Open-Meteo requests, and is saved to the
development database like any planned trip.
"""

import time
from datetime import UTC, datetime, timedelta

from django.core.management.base import BaseCommand

from providers.types import Place
from trips.domain import TripInput
from trips.management.commands.try_routes import CITIES, TRIPS
from trips.services.planner import plan_trip

LOAD_LB = 35_000
INTERVAL_MILES = 25


class Command(BaseCommand):
    help = "Plan the 7 test trips end to end with live services and print the result."

    def add_arguments(self, parser):
        parser.add_argument("filter", nargs="?", default="", help="only trips containing this text")
        parser.add_argument("--days", type=int, default=1, help="days from now to depart")

    def handle(self, *args, filter="", days=1, **options):
        day = (datetime.now(UTC) + timedelta(days=days)).date()
        departure = f"{day.isoformat()}T06:00"
        for origin, destination in [t for t in TRIPS if filter.lower() in " ".join(t).lower()]:
            self.run_trip(origin, destination, departure)

    def run_trip(self, origin: str, destination: str, departure: str) -> None:
        trip_input = TripInput(
            origin=Place(origin, *CITIES[origin]),
            destination=Place(destination, *CITIES[destination]),
            departure_local=departure,
            load_lb=LOAD_LB,
            interval_miles=INTERVAL_MILES,
        )
        started = time.monotonic()
        try:
            trip = plan_trip(trip_input)
        except Exception as error:  # a dev tool: say what failed and carry on
            self.stdout.write(f"{origin} to {destination}: failed, {type(error).__name__}: {error}")
            return
        seconds = time.monotonic() - started

        self.stdout.write(
            f"\n{origin} to {destination}, leaving {departure} local ({seconds:.0f} s)"
        )
        self.stdout.write(f"  reason: {trip.reason}")
        self.stdout.write(f"  notices: {trip.notices or '-'}   id: {trip.id}")
        for route in trip.routes.all():
            levels = "  ".join(
                f"{name} {miles:.0f}"
                for name, miles in [
                    ("low", route.low_miles),
                    ("mod", route.moderate_miles),
                    ("high", route.high_miles),
                    ("severe", route.severe_miles),
                    ("no travel", route.no_travel_miles),
                ]
                if miles
            )
            self.stdout.write(
                f"  #{route.rank} {route.source:9} {route.distance_miles:5.0f} mi "
                f"{route.travel_minutes / 60:5.1f} h  {route.checkpoints.count():3} checkpoints  "
                f"[{levels}]"
            )
