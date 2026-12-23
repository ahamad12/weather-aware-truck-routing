# Architecture

Status: the backend is built and tested up to the trip endpoint (`POST /api/trips`,
`GET /api/trips/{id}`). The heatmap endpoint and the frontend are not built yet. Requirements, data model, API and screen are specified in [spec/](../spec/README.md).

## Backend request flow

```
urls -> view -> serializer (validate) -> trips/services/planner
                                           routing -> sampling -> weather -> safety (risk, ranking)
                                              |                     |
                                      providers/routing     providers/weather
```

`plan_trip` runs these steps in order, and saves only if every one works:

1. Refuse an origin and destination under a mile apart, find the origin's time zone, turn the
   departure into UTC, refuse a past departure or one beyond the forecast (before any routing call).
2. `find_routes` for the load plus an assumed 35,000 lb empty truck: up to 3 distinct routes.
3. `place_checkpoints` for each route (`PlannedCheckpoint`: mile, position, ETA from the router's
   own progress marks).
4. One `weather_at` call for every checkpoint of every route.
5. `assess` each checkpoint, `summarise_route`, `recommend` (ranking and the reason).
6. Notices, then one transaction that saves the trip, routes in rank order and checkpoints, each
   with its own time zone.

The output serializer builds the response from the saved rows, so opening a trip again gives the
same answer as planning it. Request limits are per IP address and per minute (`trips/throttles.py`),
counted in each server process's memory.

| Layer            | May depend on             | Never does                       |
| ---------------- | ------------------------- | -------------------------------- |
| `trips` views    | serializers, planner      | business rules                   |
| `trips/services` | providers, safety, models | touch HTTP requests or responses |
| `providers`      | domain types              | make decisions                   |
| `safety`         | standard library          | import Django                    |

Types that an adapter returns (`ProviderRoute`, and later the hourly forecast) live in
`providers/types.py`, so `providers` never imports from `trips`. `trips/domain.py` holds only the
types the planner builds from them. Adapters raise the errors in `providers/errors.py`; the API
layer turns those into the codes in `spec/openapi.yaml`.

## Frontend layers (`frontend/src`)

| Folder                              | Holds                                             |
| ----------------------------------- | ------------------------------------------------- |
| `components/<area>`                 | UI, grouped by area (`trips`, `map`)              |
| `components/ui`                     | shadcn/ui parts, copied in (not linted by hand)   |
| `lib`                               | pure logic with tests: formatting, risk, map data |
| `hooks`                             | every `use*` hook, exported from `index.ts`       |
| `services/api`, `services/<domain>` | transport, and one service per backend domain     |
| `constants`                         | endpoints and values shared across files          |
| `types/<domain>`                    | shared types                                      |
| `providers`, `config`, `styles`     | app-wide context, environment, CSS                |
| `__tests__`                         | tests, mirroring the source tree                  |

Add `utils/` (generic helpers) when there is something to put in it. Map code stays thin: what is
drawn comes from pure functions in `lib/` (`mapData`, `routeSegments`), which carry the tests.

## API

The contract is [spec/openapi.yaml](../spec/openapi.yaml).
