"""One way to call an outside service, so no adapter can leak its API key."""

import logging

import httpx
from django.conf import settings

from .errors import ProviderUnavailable

logger = logging.getLogger(__name__)


def get(service: str, url: str, params: dict, client: httpx.Client | None = None) -> httpx.Response:
    """GET `url`. A connection failure or timeout becomes `ProviderUnavailable`.

    Status codes are left to the caller, because each service means something different by them.
    """
    owns_client = client is None
    client = client or httpx.Client(timeout=settings.PROVIDER_TIMEOUT_S)
    try:
        return client.get(url, params=params)
    except httpx.HTTPError:
        # The original error's text includes the request URL, and so the API key. Log only that it
        # failed, and hide the cause.
        logger.warning("The %s request failed before a response arrived", service)
        raise ProviderUnavailable(service) from None
    finally:
        if owns_client:
            client.close()
