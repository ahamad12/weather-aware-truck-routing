"""Per-address request limits, so one visitor cannot use up the routing and weather quotas.

Each limit is a DRF rate such as "6/min", set by environment variable in settings. Counts are kept
in each server process's memory, so with several workers the real limit is a little higher.
"""

from rest_framework.throttling import AnonRateThrottle


class TripsThrottle(AnonRateThrottle):
    """Planning a trip is slow and uses the routing and weather quotas, so it gets a tight limit."""

    scope = "trips"


class PlacesThrottle(AnonRateThrottle):
    """Typing in the place box sends many small requests, so this limit is looser."""

    scope = "places"


class HeatmapThrottle(AnonRateThrottle):
    """A heatmap can look up the weather for 300 places, so it gets a limit of its own."""

    scope = "heatmap"
