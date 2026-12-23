"""Validate request input and shape response output."""

from rest_framework import serializers


class PlaceQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=3, max_length=200)


class PlaceSerializer(serializers.Serializer):
    name = serializers.CharField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()
