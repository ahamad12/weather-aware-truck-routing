# Architecture

Status: the risk and ranking rules and the database tables are built and tested. The other
backend modules are placeholders. Requirements, data model, API and screen are specified in [spec/](../spec/README.md).

## Backend request flow

```
urls -> view -> serializer (validate) -> trips/services/planner
                                           routing -> sampling -> weather -> safety (risk, ranking)
                                              |                     |
                                      providers/routing     providers/weather
```

| Layer            | May depend on             | Never does                       |
| ---------------- | ------------------------- | -------------------------------- |
| `trips` views    | serializers, planner      | business rules                   |
| `trips/services` | providers, safety, models | touch HTTP requests or responses |
| `providers`      | domain types              | make decisions                   |
| `safety`         | standard library          | import Django                    |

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

## API

The contract is [spec/openapi.yaml](../spec/openapi.yaml).
