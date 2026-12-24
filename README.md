# Weather-Aware Truck Routing

A React and Django app that helps a truck driver choose the safest route, based on the weather
along the way, the load weight and the travel time.

## What it does

- Takes an origin, a destination, a departure date and time (origin local time) and a load weight.
- Finds up to 3 truck routes. Where the routing service returns fewer than 3 distinct ones, it
  makes extra routes through a side point and labels them "Generated".
- Checks the forecast every 10, 25 or 50 miles, at the time the truck is expected to be there.
- Scores each checkpoint, ranks the routes and recommends one, with the reason in words. If every
  route crosses No Travel weather, it says not to drive.
- Shows the routes, checkpoints, risk levels and ETAs on a map, with a weather heatmap along the
  corridor and a slider for hours 0 to 48 after departure.

## How risk is scored

| Condition    | Moderate from | High from | Severe from | No Travel  |
| ------------ | ------------- | --------- | ----------- | ---------- |
| Wind (mph)   | 25            | 35        | 45          | 55 and up  |
| Rain (in/hr) | 0.10          | 0.25      | 0.50        | above 1.00 |
| Snow (in/hr) | 0.5           | 1.0       | 2.0         | above 3.0  |

- Severe wind with a load over 30,000 lb is No Travel. High wind with a load over 40,000 lb is
  Severe.
- A checkpoint takes the worst of its wind, rain and snow levels.
- Missing weather is never scored as Low. The app asks again, fills a gap of up to 2 hours with the
  worse neighbouring hour, then tries the neighbouring forecast cell, and otherwise fails with a
  message. Estimated values are flagged on screen.

Routes are ranked by fewest No Travel miles, then fewest Severe miles, fewest High miles, lowest
average risk and shortest travel time. The rules are applied strictly in that order.

## Choices to know about

- **Time only breaks ties.** A route that takes hours longer wins if its average risk is lower, even
  slightly. The recommendation says how much longer it takes.
- **A shared destination storm is not compared.** When every route ends in the same Moderate, High
  or Severe weather, the last checkpoint's share of the road is left out of the ranking, so route
  length alone cannot pick the winner.
- **No Travel ranks first.** The brief's ranking list does not mention it.
- **Sustained wind sets the level.** Gusts in a worse band add a warning only.
- **A value on a shared edge takes the higher band**, so 0.25 in/hr of rain is High.
- **The router is told the load plus 35,000 lb** for the empty truck, which is an assumption.
- **No rest breaks.** ETAs assume non-stop driving, and the screen says so.
- **Lower 48 states only.**
- **The heatmap is drawn from real values**, one square for one forecast. MapLibre's own heatmap
  layer colours by how close points are, which would show the wrong risk.

More in [docs/decisions.md](docs/decisions.md) and [spec/requirements.md](spec/requirements.md).

## Known limits

- **Very long trips at 10 miles can need a second try.** Seattle to Miami asks for more forecast
  places than Open-Meteo's free tier allows in a minute. The app says the weather service is
  unavailable and keeps what it already fetched, so Retry after a minute finishes the job.
- **Slider speed.** On Seattle to Miami, dragging and playing hold 60 frames a second on a laptop.
  With the processor slowed 4 times, playing still does, but fast dragging drops to about 10.

## Services

| Job                        | Service                                  |
| -------------------------- | ---------------------------------------- |
| Truck routes, place search | TomTom (free key needed)                 |
| Weather                    | Open-Meteo (no key, limited per address) |
| Base map                   | OpenFreeMap tiles with MapLibre (no key) |

## Structure

```
backend/
  config/            settings and root URLs
  safety/            risk and ranking rules, plain Python
  trips/             models, API and the steps that plan a trip
  providers/         one adapter each for routing, places and weather
frontend/src/        components, hooks, services, constants, lib, types, providers, __tests__
spec/                requirements, data model, API contract and screen
docs/                plan, research, architecture and decisions
```

See [docs/architecture.md](docs/architecture.md) for the request flow and layer rules, and
[spec/openapi.yaml](spec/openapi.yaml) for the API.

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

Put your TomTom key in `TOMTOM_API_KEY` in `backend/.env`.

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

## Deploy (Vercel and Neon, free)

`vercel.json` describes two services on one address: the built React app, and Django under `/api`.
The database is PostgreSQL at Neon.

1. At neon.com create a project in AWS US West (Oregon) and copy its connection string.
2. At vercel.com import this repository and keep the root directory.
3. Add `DATABASE_URL` (the Neon string), `TOMTOM_API_KEY` and `DJANGO_SECRET_KEY` (a long random
   value), then deploy. Each build runs the database migrations.

Request limits are counted in each function instance's memory, so they are looser here than on one
server.

## Deploy (Render and Neon, both free)

`Dockerfile` builds the React app and runs it with Django as one service; `render.yaml` describes
that service to Render.

1. Create a database at neon.com and copy its connection string.
2. At render.com choose New, then Blueprint, and pick this repository.
3. When asked, paste the connection string into `DATABASE_URL` and your key into `TOMTOM_API_KEY`.

The free service sleeps after 15 minutes without visitors and takes about a minute to wake.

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
