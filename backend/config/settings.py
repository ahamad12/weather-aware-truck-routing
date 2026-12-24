"""Django settings. Deployment-specific values come from environment variables."""

from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent
env = environ.Env()
environ.Env.read_env(BASE_DIR / ".env")

DEBUG = env.bool("DJANGO_DEBUG", default=False)

SECRET_KEY = env("DJANGO_SECRET_KEY", default="dev-only-insecure-key" if DEBUG else "")

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
# Render and Vercel name the deployment's own addresses here.
HOST_VARIABLES = (
    "RENDER_EXTERNAL_HOSTNAME",
    "VERCEL_URL",
    "VERCEL_BRANCH_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
)
ALLOWED_HOSTS += [host for name in HOST_VARIABLES if (host := env(name, default=""))]
CORS_ALLOWED_ORIGINS = env.list("CORS_ALLOWED_ORIGINS", default=[])

INSTALLED_APPS = [
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "trips",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # Serves the built React app, when there is one (see WHITENOISE_ROOT below).
    "whitenoise.middleware.WhiteNoiseMiddleware",
    # The heatmap is a few hundred kilobytes of numbers, which compress to a fraction of that.
    "django.middleware.gzip.GZipMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# Trips and cached forecasts live in PostgreSQL (see spec/data-model.md).
DATABASES = {"default": env.db("DATABASE_URL")}

# Outside services. The TomTom key stays in backend/.env and is never committed.
TOMTOM_API_KEY = env("TOMTOM_API_KEY", default="")
OPEN_METEO_URL = env("OPEN_METEO_URL", default="https://api.open-meteo.com/v1/forecast")
OPEN_METEO_BATCH_SIZE = env.int("OPEN_METEO_BATCH_SIZE", default=100)
# The slowest test trip took 25 s to route (docs/routing-test.md).
PROVIDER_TIMEOUT_S = env.float("PROVIDER_TIMEOUT_S", default=60.0)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "UNAUTHENTICATED_USER": None,
    # JSON only: the app has no use for DRF's browsable pages.
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "EXCEPTION_HANDLER": "trips.exceptions.api_exception_handler",
    # Per IP address and per minute. Planning a trip is the costly call (docs/decisions.md).
    "DEFAULT_THROTTLE_RATES": {
        "trips": env("TRIPS_RATE_LIMIT", default="6/min"),
        "places": env("PLACES_RATE_LIMIT", default="60/min"),
        "heatmap": env("HEATMAP_RATE_LIMIT", default="10/min"),
    },
    # Behind a hosting proxy, set this to the number of proxies so the real address is used.
    "NUM_PROXIES": env.int("NUM_PROXIES", default=None),
}

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_TZ = True

STATIC_URL = "static/"

# In production one service answers for both halves: the API under /api and the built React app
# everywhere else. In development the Vite server does the second part, and there is no build.
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if not DEBUG and FRONTEND_DIST.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST
    WHITENOISE_INDEX_FILE = True
    # Vite puts a hash of the content in these names, so browsers may keep them for good.
    WHITENOISE_IMMUTABLE_FILE_TEST = r"^/assets/"
