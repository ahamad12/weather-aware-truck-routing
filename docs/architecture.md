# Architecture

Status: the structure is in place; apart from the health check, the modules are placeholders.

## Backend request flow

```
urls -> view -> serializer (validate) -> services/planner
                                           routing -> sampling -> weather -> risk -> recommendation
                                              |                     |
                                        clients/tomtom     clients/open_meteo
```

| Layer       | May depend on        | Never does                       |
| ----------- | -------------------- | -------------------------------- |
| `views.py`  | serializers, planner | business rules                   |
| `services/` | clients, domain      | touch HTTP requests or responses |
| `clients/`  | domain               | make decisions                   |
| `domain.py` | standard library     | import Django                    |

`sampling`, `risk` and `recommendation` are pure functions, so they are tested without a network.

## Frontend layers (`frontend/src`)

| Folder                              | Holds                                         |
| ----------------------------------- | --------------------------------------------- |
| `components/<area>`                 | UI, grouped by area (`trips`, `map`)          |
| `hooks`                             | every `use*` hook, exported from `index.ts`   |
| `services/api`, `services/<domain>` | transport, and one service per backend domain |
| `constants`                         | endpoints and values shared across files      |
| `types/<domain>`                    | shared types                                  |
| `providers`, `config`, `styles`     | app-wide context, environment, CSS            |
| `__tests__`                         | tests, mirroring the source tree              |

Add `lib/` (domain logic) and `utils/` (generic helpers) when there is something to put in them.

## Planned API

- `GET /api/places/?q=chic` returns place suggestions.
- `POST /api/trips/plan/` takes origin, destination, departure time with a UTC offset, load
  weight and sampling interval (10, 25 or 50 miles). It returns ranked routes with checkpoints,
  plus one heatmap dataset for all 49 forecast hours so the slider needs no further requests.
