# TACTICLY · Football Intelligence Hackathon

## Objective
Identify the most impactful players relative to their teams
in the Egyptian Premier League 2025-26 season.

## Methodology
- Individual Performance Score
- Team Contribution Score
- Team-Relative Impact
- Contextual Adjustments
- Statistical Validation
- Explainability and Uncertainty Analysis

Full method: [docs/PRODUCT-AND-METHOD.md](docs/PRODUCT-AND-METHOD.md).
Score = 30% Individual Performance (IPS) + 30% Team Contribution (TCS) + 40% Team-Relative Impact (RIS); every weight can be changed in the Model lab.

## Run the app

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
streamlit run app.py
```

The app opens at http://localhost:8501. Run the tests with `pytest`.

> **Demo mode.** Until the official data is added, the app shows real club and player identities with **synthetic statistics**. Rankings do not represent actual player performance, and every page says so.

## Use the official data

1. Turn the KoraStats files into one JSON file that follows [docs/DATA-CONTRACT.md](docs/DATA-CONTRACT.md).
2. Save it as `data/processed/tacticly-data.json`. The app uses it instead of the demo, and the demo notice disappears when `meta.source` is `"official"`.
3. `data/raw/` and `data/processed/` are git-ignored, so the official data is never committed.

To try a file without saving it, use **Method → Connect a dataset**. The plan for the pipeline is in [docs/INTEGRATION-PLAN.md](docs/INTEGRATION-PLAN.md).

## Where things are

| Path | What it holds |
|---|---|
| `app.py` | Entry point: page navigation and sidebar |
| `views/` | One file per page: `final_six`, `rankings`, `discovery`, `compare`, `clubs`, `lab`, `method`, `fan_zone`, `player` |
| `tacticly/engine.py` | Scoring: percentiles, IPS, TCS, RIS, the combined score, weight stability, weight map |
| `tacticly/model.py` | Evidence checks, Discovery labels, explanations, presets, product name (`BRAND`) and feature switches (`FEATURES`) |
| `tacticly/data.py` | Loading and validating a dataset; data tiers A/B/C |
| `tacticly/state.py` | Session state and cached scoring |
| `tacticly/charts.py` | Plotly charts |
| `tacticly/ui.py`, `tacticly/assets.py` | Shared page pieces, portraits, club badges, the Impact Fingerprint |
| `tacticly/fanzone.py` | Fan Zone games and saved progress (`outputs/fanzone.json`) |
| `data/demo/` | Synthetic demo dataset and licensed portraits with credits |
| `tests/` | Engine parity with the original prototype, page and game tests |
| `tools/` | Node generator for the demo dataset (`node tools/generate-demo-data.mjs`) |
| `prototype/index.html` | The original single-file web prototype, kept for reference |
| `docs/` | Method, data contract, integration plan, changelog |

## Technology Stack
- Python 3.10
- Pandas and NumPy
- Scikit-learn
- LightGBM
- DuckDB
- Streamlit
- Plotly

## Dataset
Official KoraStats competition dataset. Until it is connected, a synthetic dataset with real identities is used (see above).

## Credits
Player portraits are cropped from freely licensed photographs on Wikimedia Commons; each credit and licence is listed in the app (Method → Picture credits). Club badges are drawn in club colours, not official logos.
