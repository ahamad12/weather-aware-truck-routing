# Weather-Aware Truck Routing

React + Django app that helps a truck driver choose the safest route based on weather,
load weight and travel time.

> Status: scaffold only. Routing, weather, risk and recommendation logic are not built yet.

## Structure

```
backend/                 Django + DRF API (stateless, no database)
  config/                settings and root URLs
  trips/                 HTTP layer: views, URLs, tests
    services/            geocoding, routing, sampling, weather, risk, recommendation
frontend/                React + TypeScript (Vite)
  src/api/               backend client
  src/features/          one folder per feature (trip-form, route-map)
docs/                    assessment notes and decisions
```

## Run locally (PowerShell)

Backend, on http://localhost:8000:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
python manage.py runserver
```

Frontend, on http://localhost:5173:

```powershell
cd frontend
npm install
npm run dev
```

## Checks

```powershell
cd backend; pytest; ruff check .
```

```powershell
cd frontend; npm run lint; npm run build
```
