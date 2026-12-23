from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    # No trailing slash, to match spec/openapi.yaml.
    path("places", views.places, name="places"),
]
