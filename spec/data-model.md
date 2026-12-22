# Data model

A trip owns up to 3 routes, and a route owns its checkpoints. Cached forecasts stand alone, so many trips can share them.

```mermaid
erDiagram
    TRIP ||--|{ ROUTE : "has 1 to 3"
    ROUTE ||--|{ CHECKPOINT : "has 2 or more"

    TRIP {
        uuid id PK
        text origin_name
        float origin_lat
        float origin_lon
        text origin_time_zone
        text destination_name
        float destination_lat
        float destination_lon
        timestamptz departure_at
        int load_lb
        smallint interval_miles
        text reason
        jsonb notices
        timestamptz created_at
    }
    ROUTE {
        bigint id PK
        uuid trip_id FK
        smallint rank
        text source
        float distance_miles
        float travel_minutes
        float low_miles
        float moderate_miles
        float high_miles
        float severe_miles
        float no_travel_miles
        jsonb geometry
    }
    CHECKPOINT {
        bigint id PK
        bigint route_id FK
        int sequence
        float mile
        float lat
        float lon
        text time_zone
        timestamptz eta
        float wind_mph
        float gust_mph
        float rain_in_per_hr
        float snow_in_per_hr
        smallint wind_level
        smallint rain_level
        smallint snow_level
        boolean gust_warning
        boolean light_load_warning
    }
    FORECAST_POINT {
        bigint id PK
        float cell_lat
        float cell_lon
        timestamptz start_hour
        timestamptz fetched_at
        jsonb hourly
    }
```

## Rules the database enforces

| Table          | Constraint                                                                        |
| -------------- | --------------------------------------------------------------------------------- |
| Trip           | `interval_miles` is 10, 25 or 50; `load_lb` is 0 to 80,000                        |
| Route          | `(trip, rank)` is unique; `rank` is 1 to 3; `source` is `provider` or `generated` |
| Checkpoint     | `(route, sequence)` is unique; levels are 1 to 5                                  |
| Forecast point | `(cell_lat, cell_lon)` is unique                                                  |

Deleting a trip deletes its routes and checkpoints.

## Choices

- **Levels are stored as 1 to 5**, matching `RiskLevel` in `backend/safety/risk.py`. The API sends names such as `no_travel`.
- **Anything that can be worked out is not stored.** That covers a checkpoint's overall level, a route's average risk, and which route is recommended: rank 1, unless it has No Travel miles.
- **A trip is a snapshot.** Checkpoints keep the weather they were scored on, so a shared link always shows the same result. New input makes a new trip.
- **Distances and ETAs use the full route line.** `geometry` is a simplified GeoJSON line for drawing, at most 2,000 points.
- **Forecasts are cached by 0.1 degree cell**, about 7 miles north to south. A row is reused for one hour if it covers the hours needed, otherwise it is fetched again. `hourly` holds one list each for wind, gusts, rain and snow, starting at `start_hour`.
- **The heatmap is not stored.** It is built from forecast points on request.
- **Routes and checkpoints save in one transaction**, so a failed trip leaves nothing behind. The largest trip has about 850 checkpoints, saved in bulk.
