"""Errors the adapters raise. Messages are safe to show the driver: no key, no URL."""


class ProviderError(Exception):
    """Base class, so callers can catch every outside-service failure at once."""


class ProviderUnavailable(ProviderError):
    """The service timed out, failed, or refused us (including running out of quota)."""

    def __init__(self, service: str, message: str | None = None):
        self.service = service  # "routing", "weather" or "places"
        self.message = message or f"The {service} service is not available right now."
        super().__init__(self.message)


class NoRouteFound(ProviderError):
    """The routing service is working but has no truck route between the two places."""

    def __init__(self) -> None:
        self.message = "No truck route was found between these places."
        super().__init__(self.message)
