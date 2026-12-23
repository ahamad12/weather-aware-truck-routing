from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    # No trailing slash, to match spec/openapi.yaml.
    path("places", views.places, name="places"),
    path("trips", views.trips, name="trips"),
    path("trips/<str:trip_id>", views.trip_detail, name="trip-detail"),
    path("trips/<str:trip_id>/heatmap", views.trip_heatmap, name="trip-heatmap"),
]
