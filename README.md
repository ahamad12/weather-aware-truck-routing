# Weather-Aware Truck Routing

A web app that helps a truck driver choose the safest route, based on the weather along the way,
the load weight and the travel time.

**[Open the live app](https://weather-aware-truck-routing-nine-rho.vercel.app)**

![San Francisco to Reno: three routes coloured by risk over a weather heatmap, with the recommendation on the left](docs/images/desktop.png)

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Risk and recommendation rules](#risk-and-recommendation-rules)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [API](#api)
- [Testing](#testing)
- [Deployment](#deployment)
- [Assumptions and trade-offs](#assumptions-and-trade-offs)
- [Known limits](#known-limits)

## Features

- **Three truck routes** for the truck's size and weight. When the routing service offers fewer than
  three distinct routes, the app generates more and labels them.
- **Weather at the right time.** The forecast is checked every 10, 25 or 50 miles, for the hour the
  truck is expected to be there.
- **A recommendation with its reason**, such as "1 h 5 min longer than the fastest route, but avoids
  42 Severe miles". When no route is safe, it says not to drive.
- **An interactive map** with every route coloured by risk, and the ETA and forecast at each
  checkpoint.
- **A weather heatmap** along the trip, with a slider for hours 0 to 48 after departure and views for
  risk, wind, rain and snow.
- **Shareable trips.** Each planned trip has its own link, which always shows the same result.

The layout adapts to phones, and everything can be reached by keyboard.

<img src="docs/images/phone.png" alt="The same trip on a phone, with the map above the time slider" width="280">

## How it works

```mermaid
flowchart LR
    form["Trip form<br/>(React)"] --> api["REST API<br/>(Django)"]
    api --> routes["Find 3 routes"]
    routes --> points["Place checkpoints<br/>with ETAs"]
    points --> weather["Look up the forecast<br/>at each ETA"]
    weather --> risk["Score risk"]
    risk --> rank["Rank and explain"]
    rank --> db[("PostgreSQL")]
    db --> map["Map, route cards<br/>and heatmap"]
    routes -.- tomtom(["TomTom"])
    weather -.- meteo(["Open-Meteo"])
```

| Part     | Built with                                                                     |
| -------- | ------------------------------------------------------------------------------ |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query, MapLibre GL             |
| Backend  | Python, Django, Django REST Framework                                          |
| Database | PostgreSQL, for saved trips and cached forecasts                               |
| Services | TomTom (routes and place search), Open-Meteo (weather), OpenFreeMap (base map) |

```
backend/
  safety/       Risk and ranking rules in plain Python, with no web or network code
  providers/    One adapter for each outside service
  trips/        Models, API and the steps that plan a trip
  config/       Settings and root URLs
frontend/src/
  components/   Screens and map, grouped by area
  lib/          Pure logic: formatting, risk, map data
  hooks/        Data loading and playback
  services/     API calls
```

Two choices shape the design:

- **One set of risk rules.** Checkpoints and the heatmap are scored by the same code, so the same
  weather always gets the same level.
- **A slider that never waits.** All 49 hours arrive in one response. Moving the slider repaints one
  small canvas, with no network request and no re-render of the map or page.

## Risk and recommendation rules

Each checkpoint takes the worst of its wind, rain and snow levels.

| Condition    | Low        | Moderate     | High         | Severe       | No Travel    |
| ------------ | ---------- | ------------ | ------------ | ------------ | ------------ |
| Wind (mph)   | under 25   | 25 to 34     | 35 to 44     | 45 to 54     | 55 and above |
| Rain (in/hr) | under 0.10 | 0.10 to 0.25 | 0.25 to 0.50 | 0.50 to 1.00 | above 1.00   |
| Snow (in/hr) | under 0.5  | 0.5 to 1.0   | 1.0 to 2.0   | 2.0 to 3.0   | above 3.0    |

Heavy loads raise the wind level:

- 45 to 54 mph with more than 30,000 lb is No Travel.
- 35 to 44 mph with more than 40,000 lb is Severe.

Routes are compared in this order. A rule is used only when every rule above it ties:

1. Fewest No Travel miles
2. Fewest Severe miles
3. Fewest High miles
4. Lowest average risk
5. Shortest travel time

## Getting started

You need [Node.js 24](https://nodejs.org), [Python 3.14](https://www.python.org/downloads/),
[Docker](https://www.docker.com/get-started/) and a free
[TomTom API key](https://developer.tomtom.com/). Weather and map tiles need no key.

**1. Clone the repository and start the database**

```shell
git clone https://github.com/ahamad12/weather-aware-truck-routing.git
cd weather-aware-truck-routing
npm install
npm run db
```

**2. Start the backend** at http://localhost:8000

Windows (PowerShell):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

macOS or Linux:

```shell
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
```

Open `backend/.env`, set `TOMTOM_API_KEY` to your key, then run:

```shell
python manage.py migrate
python manage.py runserver
```

**3. Start the frontend** in a second terminal, from the repository root

```shell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## Configuration

The backend reads these from `backend/.env` or the environment.

| Variable               | Purpose                                                    | Default                |
| ---------------------- | ---------------------------------------------------------- | ---------------------- |
| `DATABASE_URL`         | PostgreSQL connection string                               | Required               |
| `DJANGO_SECRET_KEY`    | Django secret key                                          | Required in production |
| `TOMTOM_API_KEY`       | Routes and place search                                    | Required to plan trips |
| `DJANGO_DEBUG`         | Development mode                                           | `false`                |
| `DJANGO_ALLOWED_HOSTS` | Host names the API answers to                              | `localhost,127.0.0.1`  |
| `CORS_ALLOWED_ORIGINS` | Other sites that may call the API                          | None                   |
| `TRIPS_RATE_LIMIT`     | Trips planned per visitor                                  | `6/min`                |
| `PLACES_RATE_LIMIT`    | Place searches per visitor                                 | `60/min`               |
| `HEATMAP_RATE_LIMIT`   | Heatmaps per visitor                                       | `10/min`               |
| `NUM_PROXIES`          | Proxies in front of the app, to find the visitor's address | Not set                |

## API

| Method and path               | Purpose                                 |
| ----------------------------- | --------------------------------------- |
| `GET /api/places?q=denver`    | Suggest places in the lower 48 states   |
| `POST /api/trips`             | Plan, score, rank and save a trip       |
| `GET /api/trips/{id}`         | Open a saved trip                       |
| `GET /api/trips/{id}/heatmap` | Weather around the routes, hour by hour |
| `GET /api/health/`            | Check that the service is up            |

```shell
curl -X POST http://localhost:8000/api/trips \
  -H "Content-Type: application/json" \
  -d '{
    "origin": {"name": "Denver, Colorado", "lat": 39.74, "lon": -104.98},
    "destination": {"name": "Chicago, Illinois", "lat": 41.88, "lon": -87.63},
    "departure_local": "2027-01-04T06:00",
    "load_lb": 42000,
    "interval_miles": 25
  }'
```

`departure_local` is the time at the origin. It must be in the future and within the 16-day forecast.
Every error has a `code` and a `message` that is safe to show to the driver.

## Testing

From the repository root, with the database running:

```shell
npm run check
```

This checks formatting, linting and types, then runs about 1,000 tests. They cover every risk
threshold and ranking rule, gaps in the forecast, clock changes, outside services failing, and API
responses against the OpenAPI specification. No test calls a real outside service.

GitHub Actions runs the same checks and a production build on every push to `main` and every pull
request.

## Deployment

The live app runs on [Vercel](https://vercel.com), with PostgreSQL on [Neon](https://neon.com). Both
have free plans.

1. Create a Neon project and copy its connection string.
2. Import this repository into Vercel and keep the root directory.
3. Set `DATABASE_URL`, `TOMTOM_API_KEY` and `DJANGO_SECRET_KEY`, then deploy. Each build runs the
   database migrations.

The repository also has a `Dockerfile` that serves the whole app from one container, and a Render
blueprint that uses it.

## Assumptions and trade-offs

The brief leaves some questions open. These are the answers built into the app.

| Question                                    | Choice                                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Where do No Travel miles rank?              | First. The brief's ranking does not mention them, but a route that must not be driven cannot win.                                     |
| Can saved time outweigh risk?               | No. The rules apply strictly in order, so time only breaks ties. The reason says how much longer the route takes.                     |
| Which level does a shared edge get?         | The higher one: rain of 0.25 in/hr is High.                                                                                           |
| Do gusts count?                             | Sustained wind sets the level. Worse gusts add a warning.                                                                             |
| What if the forecast has a gap?             | It is never scored as Low. The app asks again, estimates from the nearest hours or area and says so, or stops with a message.         |
| What if every route ends in the same storm? | That last stretch is shown but not compared, so route length alone cannot pick the winner.                                            |
| How different must routes be?               | They share at most 80% of their road. Up to 95% is allowed only when there would otherwise be fewer than three.                       |
| How heavy is the truck?                     | The routing service is told the load plus 35,000 lb for the empty truck.                                                              |
| Are rest breaks included?                   | No. ETAs assume non-stop driving, and the app says so.                                                                                |
| Why not MapLibre's own heatmap layer?       | It colours by how close points are, not by their values, so it would show the wrong risk. The app draws one square for each forecast. |

## Known limits

- **Very long trips are slow.** Seattle to Miami takes about 45 seconds. With checkpoints every 10
  miles it can also reach the weather service's free limit. The app then offers Retry and keeps what
  it already fetched.
- **The heatmap is coarser on long trips.** It uses at most 300 squares, so each covers more ground.
- **Request limits are approximate.** They are counted in each server process, so several processes
  together allow a little more.
