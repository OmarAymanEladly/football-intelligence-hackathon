# Football Intelligence Hackathon

## Objective
Identify the most impactful players relative to their teams
in the Egyptian Premier League 2025-26 season.

## The app: Tacticly

Tacticly is our Interactive Player Impact Intelligence Platform. It picks one player for each of six positions,
explains why, and shows how firm each pick is.

| Page | What it answers |
| --- | --- |
| Final Six | Who mattered most to their own club in each position, and why |
| Rankings, Player, Compare | How players differ, and what each score is made of |
| Discovery | Who the usual statistics miss |
| Clubs | Where a club depends on one player |
| Model lab | Which picks hold when the assumptions change |
| Method | How the score works, what it cannot say, and the state of the data |
| Fan Zone | Games that use the same numbers |

> **Demo data.** The clubs, players, photos and logos are real. Every statistic and result is synthetic until the official
> KoraStats dataset is connected, so the rankings say nothing about real performances. The footer of every page says so.

### Run it

You need [Docker](https://docs.docker.com/get-docker/).

```sh
cd app
docker compose up --build
```

Open <http://localhost:8080>. The first start creates the database and loads the demo league.

### Work on it

You need Docker, Node 22.18 or later, and Python 3.13. These commands are for PowerShell.

```powershell
cd app
docker compose up -d db                      # Postgres on port 5433

cd backend
py -3.13 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\alembic upgrade head           # create the tables
.venv\Scripts\python -m tacticly_api.import_dataset data/demo-dataset.json
.venv\Scripts\uvicorn main:app --reload      # http://localhost:8000/api/docs
```

In a second terminal:

```powershell
cd app\frontend
npm ci
npm run dev                                  # http://localhost:5173
```

On macOS or Linux, use `.venv/bin/` instead of `.venv\Scripts\` and `cp` instead of `copy`.

| Check | Where | Command |
| --- | --- | --- |
| Types, then production build | `app/frontend` | `npm run build` |
| Scores, pages, games, pictures | `app/frontend` | `npm test` |
| Database and API (needs the `db` container) | `app/backend` | `.venv\Scripts\python -m pytest` |

### Put it online

See [docs/DEPLOY-VERCEL.md](docs/DEPLOY-VERCEL.md).

### How it fits together

```
app/
  backend/            read-only FastAPI service on Postgres
    tacticly_api/     tables, import command, API
    data/             the demo dataset
    tools/            builds the demo dataset and the web pictures
  frontend/           React app
    src/engine/       scoring and data checks, no user interface
    src/model/        explanations, classification, settings
    src/pages/        one file per page
    src/fan/          rules of the Fan Zone games
  player pictures/    original photos, one folder per club
  team logos/         original logos
  docker-compose.yml  runs everything locally
docs/                 deployment guide
notebooks/            analysis
```

- Scores are calculated in the browser, because the Model lab recalculates them while you move a slider.
- Postgres holds football data only. Settings, saved comparisons and Fan Zone progress stay in each visitor's browser.
- If the API does not answer, the app uses a copy of the demo data that ships with it and says so.

### Load another dataset

The app reads one JSON file that follows data contract v1.0. The fields are defined in
[types.ts](app/frontend/src/engine/types.ts), and the Method page can download a small example.

```powershell
cd app\backend
.venv\Scripts\python -m tacticly_api.import_dataset path\to\file.json --check   # only checks the file
.venv\Scripts\python -m tacticly_api.import_dataset path\to\file.json           # replaces the current dataset
```

The file is checked first. If anything is wrong, the database stays as it was. To try a file without a database, use
"Connect a dataset" on the Method page. It stays in that browser tab.

**Do not commit official KoraStats data.** This repository is public.

### Rebuild the demo data

```powershell
python app\backend\tools\build_roster.py     # squads and web pictures, needs Pillow
cd app\frontend
npm run demo-data                            # statistics and results
```

The statistics are random. Real minutes only decide how often a player is picked.

## Methodology
- Individual Performance Score
- Team Contribution Score
- Team-Relative Impact
- Contextual Adjustments
- Statistical Validation
- Explainability and Uncertainty Analysis

## Technology Stack
- App: React, TypeScript, Vite, FastAPI, PostgreSQL, Docker, Vercel
- Analysis: Python 3.10, Pandas, NumPy, Scikit-learn, LightGBM, DuckDB (root `requirements.txt`)

## Dataset
Official KoraStats competition dataset.

## Picture credits
Player photos come from FotMob and FilGoal, club logos from TheSportsDB and FilGoal. They belong to their owners, and
permission to reuse them has not been confirmed. Check with the organisers before a public launch.
