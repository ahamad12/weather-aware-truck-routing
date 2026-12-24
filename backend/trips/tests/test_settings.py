import runpy

import pytest
from django.conf import settings


@pytest.mark.parametrize(
    "variable",
    [
        "RENDER_EXTERNAL_HOSTNAME",
        "VERCEL_URL",
        "VERCEL_BRANCH_URL",
        "VERCEL_PROJECT_PRODUCTION_URL",
    ],
)
def test_the_address_the_host_gives_the_deployment_is_allowed(monkeypatch, variable):
    monkeypatch.setenv(variable, "trip.example.com")

    loaded = runpy.run_path(str(settings.BASE_DIR / "config" / "settings.py"))

    assert "trip.example.com" in loaded["ALLOWED_HOSTS"]
