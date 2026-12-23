# Weather-Aware Truck Routing

React + Django app that helps a truck driver choose the safest route based on weather,
load weight and travel time.

> Status: the risk and ranking rules and the database tables are built. Routing, weather, the
> map layers and the heatmap are not built yet.

## Structure

```
backend/
  config/            settings and root URLs
  safety/            risk and ranking rules, plain Python
  trips/             models, API and the steps that plan a trip
  providers/         one adapter each for routing, places and weather
frontend/src/        components, hooks, services, constants, types, providers, __tests__
spec/                requirements, data model, API contract and screen
docs/                plan, research, architecture and decisions
```

See [docs/architecture.md](docs/architecture.md) for the request flow and layer rules.

## Run locally (PowerShell)

Requires Node 24, Python 3.14, Docker and, optionally, [graphify](https://pypi.org/project/graphifyy/).

One-time setup at the repo root installs Prettier and the Git hooks:

```powershell
npm install
```

Database, PostgreSQL in Docker on port 5440:

```powershell
npm run db
```

Backend, on http://localhost:8000:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
python manage.py migrate
python manage.py runserver
```

Frontend, on http://localhost:5173:

```powershell
cd frontend
npm install
npm run dev
```

Request limits are per IP address: 6 trip plans, 60 place searches and 10 heatmaps a minute, set
by `TRIPS_RATE_LIMIT`, `PLACES_RATE_LIMIT` and `HEATMAP_RATE_LIMIT` in `backend/.env`. Counts are kept in each server
process, so several workers allow a little more. Planning a long trip can take about a minute, so
run gunicorn with `--timeout 120`.

## Checks

The backend tests need the database: run `npm run db` first.

```powershell
npm run check
```

```powershell
npm run format
```

| Git hook    | Runs                                         |
| ----------- | -------------------------------------------- |
| pre-commit  | lint and format staged files, then typecheck |
| pre-push    | frontend and backend tests                   |
| post-commit | rebuilds the graphify knowledge graph        |

GitHub Actions repeats the checks and a production build on every push to `main` and on pull requests.
