# Weather-Aware Truck Routing

A React + Django web app that helps a truck driver choose the safest route based on
weather, load weight and travel time.

> Work in progress. Full documentation (architecture, risk logic, decisions) will be added here.

## Project structure

```
backend/    Django + Django REST Framework API (routing, weather, risk, recommendation)
frontend/   React + TypeScript (Vite) single-page app with map and weather heatmap
docs/       Design notes and specs
```

## Run locally

**Database** (Docker): `docker compose up -d db` starts PostgreSQL on port 5433.

**Backend** (Python 3.12+)

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env          # then fill in the values
python manage.py runserver    # http://localhost:8000/api/health/
```

**Frontend** (Node 20+)

```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

## Tests

```bash
cd backend && pytest
```
