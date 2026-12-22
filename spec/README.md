# Specification

What we are building and how to tell it is right. When code and spec disagree, fix one of them in the same change.

| File                               | Holds                                         |
| ---------------------------------- | --------------------------------------------- |
| [requirements.md](requirements.md) | What the app must do, as numbered checks      |
| [data-model.md](data-model.md)     | Database tables, ERD and storage rules        |
| [openapi.yaml](openapi.yaml)       | The API between React and Django              |
| [screen.md](screen.md)             | Screen layout, states, colours and map layers |

The risk and ranking rules are already code: `backend/safety/`. Requirements R12 to R25 describe them.

## Technology

| Part        | Choice                                | Why                                                                 |
| ----------- | ------------------------------------- | ------------------------------------------------------------------- |
| Backend     | Django 5.2 LTS, Django REST Framework | The brief asks for Django. 5.2 gets security fixes until April 2028 |
| Database    | PostgreSQL                            | Stores trips and cached forecasts. No Redis or job queue            |
| Time zones  | timezonefinder                        | Finds a place's time zone without an outside call                   |
| Frontend    | React, TypeScript, Vite               | The brief asks for React                                            |
| Server data | TanStack Query                        | Handles loading, errors and caching for the few API calls           |
| Styling     | Tailwind CSS                          |                                                                     |
| Map         | MapLibre GL JS with OpenFreeMap tiles | Free, no key                                                        |
| Tests       | pytest, Vitest, one Playwright path   |                                                                     |

## Layout

    backend/
      config/      Django settings and URLs
      safety/      Risk and ranking rules, no Django imports (built)
      trips/       Models, API and the steps that plan a trip
      providers/   One adapter each for routing, places and weather
    frontend/
    spec/

`trips` calls `providers` and `safety`. Neither of those knows about `trips`.
