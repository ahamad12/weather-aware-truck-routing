import pytest
from django.core.cache import cache

from trips.throttles import HeatmapThrottle, PlacesThrottle, TripsThrottle


@pytest.fixture(autouse=True)
def no_request_limits(monkeypatch):
    """Tests send many requests from one address, so limits are lifted unless a test sets them."""
    monkeypatch.setitem(TripsThrottle.THROTTLE_RATES, "trips", "10000/min")
    monkeypatch.setitem(PlacesThrottle.THROTTLE_RATES, "places", "10000/min")
    monkeypatch.setitem(HeatmapThrottle.THROTTLE_RATES, "heatmap", "10000/min")
    cache.clear()
    yield
    cache.clear()


@pytest.fixture(autouse=True)
def no_real_network_calls(monkeypatch):
    """A test that reaches a real outside service would use up quota, so it fails instead."""
    from providers import http

    real_get = http.get

    def get(service, url, params, client=None):
        if client is None:
            raise AssertionError(f"This test tried a real {service} request. Fake it.")
        return real_get(service, url, params, client)

    monkeypatch.setattr(http, "get", get)
