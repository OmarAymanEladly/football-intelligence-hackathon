# Connecting the official dataset

## Verdict

**Six to seven hours is realistic for a team of three or four if the files are clean season totals or player-match rows.** With raw events it is realistic only if substitution times and line-ups are present and the team accepts the fallbacks below.

**For one developer, aim for tier C plus a hand-checked Final Six.** Adjusted participation, resampling and shot maps are extras at that staffing.

The reason it fits at all: the scoring engine is already written in Python ([`tacticly/engine.py`](../tacticly/engine.py)), so the pipeline only has to produce names, positions, minutes and counts before real rankings appear. The main risks are not code. They are **assigning positions** and **understanding the column definitions**.

All times here are planning judgements for people doing the work, made without seeing the data.

## Architecture

```
official files ──► Python pipeline ──► data/processed/tacticly-data.json ──► streamlit run app.py
  (unknown)          (to write)          contract v1.0                         (done)
```

No database or API is needed. Streamlit is the only server, and it runs on the laptop for the demo.

### Layers in the repository

| Layer | File | Changes tomorrow? |
|---|---|---|
| 1 DataSource | `tacticly/data.py` `load_raw`: the official file, otherwise the demo | No |
| 2 Adapter | `tacticly/data.py` `normalise`, `for_tier`: validates, translates positions, fills team totals, detects the tier | Perhaps new position codes |
| 3 State | `tacticly/state.py`: model settings in `st.session_state`, cached scoring | No |
| 4 Engine | `tacticly/engine.py`: all scoring and weight stability | Only role weights or metric lists |
| 4b Model | `tacticly/model.py`: evidence, classification, explanations, presets | Wording only |
| 5 Visual components | `tacticly/assets.py`, `tacticly/ui.py`, `tacticly/charts.py`: portraits, badges, rosette, Plotly charts | No |
| 6 Pages | `views/*.py`, wired up in `app.py` | Text only |
| 7 Fan Zone | `tacticly/fanzone.py`, `views/fan_zone.py` | No. `FEATURES["fanZone"] = False` removes it |

### What runs where

| Pipeline, once | App, live |
|---|---|
| Reading and cleaning files, ids, duplicates | Per-90, percentiles, opportunity adjustment |
| Position assignment | IPS, TCS, RIS, CPIS and ranks |
| Season counts, team totals, minutes | Weight changes, eligibility, weight map |
| Adjusted participation (ridge) | Replacement gap, squad margin |
| Resampled seasons, split-half check | Evidence grades, explanations, comparison |
| Match index, xG model if needed | Filters, search, games |

**Keep one scoring engine.** The pipeline should `from tacticly.engine import score_league` rather than re-implement scores. [`tools/generate-demo-data.mjs`](../tools/generate-demo-data.mjs) still contains a working weighted ridge and bootstrap to port. `tests/test_engine.py` checks the Python engine against the original JavaScript engine for every player and field; keep it passing when you change either.

### Suggested pipeline files

| File | Output |
|---|---|
| `pipeline/01_inspect.py` | Columns, row counts, missing values, number of matches per club |
| `pipeline/02_clean.py` | `players`, `teams`, `matches`, `appearances` tables |
| `pipeline/positions.csv` | Hand-checked role per player |
| `pipeline/03_aggregate.py` | Season counts and team totals |
| `pipeline/04_participation.py` | `participation` |
| `pipeline/05_resample.py` | `bootstrap`, `validation` |
| `pipeline/06_export.py` | `data/processed/tacticly-data.json` |

## Which scenario are we in?

Decide in the first hour. The site detects the tier by itself.

| | A: rich | B: moderate | C: limited |
|---|---|---|---|
| You have | Events with times, line-ups, substitutions | Player-match and team-match rows | Season totals |
| Team-relative impact | On/off by segment, adjusted | With/without by match, adjusted | Replacement gap and squad margin |
| Uncertainty | Resampled seasons, weights, metric removal | Same, wider | Weights and metric removal only |
| Page loss | None (shot map only if coordinates exist) | Shot map | Form, match relationship, Match replay, shot map |
| What to tell the judges | Full method | "Match-level participation is coarser" | "The data cannot support with/without claims, so we do not make them" |

Preview each one today: **Method → What if the dataset is thinner?**

## Feature feasibility

Category: **A** ready today · **B** needs real data · **C** depends on what the data contains · **D** optional or future. "Work left" is backend / frontend.

| Feature | Data needed | Work left | Best / expected / worst | Importance | Risk | Cat. |
|---|---|---|---|---|---|---|
| File inspection and cleaning | Everything | High / none | 0.75 / 1.5 / 3 h | Critical | High | B |
| Position assignment | Position or average location | Medium / none | 0.5 / 1 / 2 h | Critical | High | B |
| Season counts and export | Player totals or events | Medium / none | 0.5 / 1 / 2 h | Critical | Medium | B |
| Final Six, rankings, profile, comparison | The above | None / low | 0.25 / 0.5 / 1 h | Critical | Low | B |
| Role metric adjustment | Knowing which columns exist | None / low | 0.25 / 0.5 / 1 h | Critical | Medium | B |
| Club dependency map | Team totals | Low / none | 0.1 / 0.25 / 0.5 h | High | Low | B |
| Weight map, presets, metric removal | None beyond scores | None | 0 | High | Low | A |
| Adjusted participation, match level | Who played each match | Medium / none | 0.5 / 1 / 2 h | High | Medium | C |
| Adjusted participation, segment level | Substitutions, red cards, timed shots | High / none | 1.5 / 2.5 / 4 h | High | High | C |
| Resampled seasons | Match-level rows | Medium / none | 0.5 / 1 / 2 h | High | Medium | C |
| Split-half check | Match dates | Low / none | 0.25 / 0.5 / 1 h | Medium | Low | C |
| xG, if not supplied | Shot locations and outcomes | Medium / none | 0.75 / 1.5 / 2.5 h | Medium | Medium | C |
| Form and match relationship | Player-match rows | Medium / none | 0.5 / 0.75 / 1.5 h | Medium | Low | C |
| Shot map | Shot coordinates | Low / none | 0.25 / 0.5 / 1 h | Low | Low | C |
| Hand-written Final Six reasons | Final scores | None / low | 0.5 / 1 / 1.5 h | Critical | Low | B |
| Fan Zone games | Scores | None | 0 | Low | Low | A |
| Arabic interface, accounts, live results, video | Outside the dataset | High | Not tomorrow | Low | High | D |

**Totals** (these overlap in a team, and add up for one person):

| | Best | Expected | Worst |
|---|---|---|---|
| One developer, tier C | 3 h | 5.5 h | 10 h |
| One developer, tier B | 4.5 h | 8 h | 15 h |
| One developer, tier A | 6 h | 10 h | 18 h |
| Three or four people, tier C | 2 h | 3.5 h | 6 h |
| Three or four people, tier B | 3 h | 5 h | 8 h |
| Three or four people, tier A | 4 h | 6.5 h | 10 h |

### Simplify, defer, remove

- **Simplify:** match-level participation before segment level. 60 resamples before 200.
- **Defer:** own xG model, shot map, opponent-adjusted match index.
- **Remove from tomorrow:** server, database, accounts, live data, machine-learning player values, Arabic version.
- **Stop improving now:** Fan Zone. It carries little weight in the judging criteria.

## Data needed by page

| Page | Must have | Better with | If missing |
|---|---|---|---|
| Final Six | id, name, club, position, minutes, counts | participation, bootstrap | RIS uses gap and squad margin |
| Rankings | Same | club minutes | Switch eligibility to absolute minutes |
| Player | Same, team totals | participation, playerMatches, matches, shots | Each panel says what is unavailable |
| Compare | Same | bootstrap | No range bars |
| Discovery | Same | participation | Still works |
| Clubs | Team totals or a full squad list | points, xG for/against, participation | Rows show as unavailable |
| Model lab | Scores | bootstrap | "Resampled" column is empty |
| Method | `meta` | validation | "Not supplied" |
| Fan Zone | Scores | playerMatches, matches | Match replay explains why it is off |

## Seven-hour roadmap

Roles: **D** data engineer, **A** analyst/modeller, **F** frontend, **P** football lead and presenter. With three people, P and F merge after hour 4.

| Time | D | A | F | P | Checkpoint |
|---|---|---|---|---|---|
| 0:00–0:45 | Open every file, run `01_inspect` | Match columns to the contract | Load the template, confirm import works | Read column definitions, list questions for organisers | **Tier decided** |
| 0:45–2:00 | Clean, join, minutes, duplicates | Remove or swap role metrics that do not exist | Fix aliases and labels | Check positions for every player over 500 min | Player table frozen |
| 2:00–2:30 | Export tier C file | Check five players by hand against the source | Load in the site, sweep all pages | Does each top five look sane? | **Real rankings on screen** |
| 2:30–4:00 | Line-ups and substitutions | Match-level participation | Colours, names, long text, small roles | Note odd results with a reason | Tier B or A file |
| 4:00–5:00 | Player-match rows, shots | Resampling and split-half | Load, test each page | Draft reasons for the six | **MVP deadline 5:00** |
| 5:00–5:30 | Re-run everything from raw files | Weight sensitivity notes | Fix defects only | Write the six headlines | **Feature freeze 5:30** |
| 5:30–6:30 | Freeze the output, back it up | Re-check numbers spoken in the pitch | Full test, record a backup video | Rehearse twice | Final file |
| 6:30–7:00 | Buffer | Buffer | Buffer | Final rehearsal | Submit |

**Critical path:** inspect → minutes and positions → season counts → export → real rankings → Final Six reasons. Everything else can be dropped without breaking the site.

**Independent from the start:** P can check positions from a name list. F can work with the template file. A can port the ridge and test it on the demo dataset, where it should recover planted effects.

### If time slips

| By | If this is not done | Then |
|---|---|---|
| 1:00 | Tier is unclear | Commit to tier C |
| 2:30 | No real rankings | Everyone joins D; stop all other work |
| 4:00 | Segment participation not working | Use match level |
| 4:45 | Match participation not working | Ship tier C and explain it openly |
| 5:30 | Anything unfinished | Cut it |

### If the event gives you eleven hours

| Hours | Use |
|---|---|
| 0–7 | The roadmap above, with the MVP still due at 5:00 |
| 7–8.5 | Segment-level participation and 200 resamples |
| 8.5–9.5 | Second check of positions and of any surprising leader, using match footage if allowed |
| 9.5–10.5 | Full test on the presentation laptop, backup video |
| 10.5–11 | Rehearsal only |

### Tests at each checkpoint

1. Player minutes per club sum to about 11 × 90 × matches.
2. Player goals per club plus own goals equal the club's goals.
3. No duplicate player ids. Names with several spellings are merged.
4. Every role has at least ten eligible players. If not, lower the threshold and say so.
5. Metric coverage (Method → Connect a dataset) is above 90% for the metrics used.
6. Ids, club and score match between the Final Six, rankings, profile and comparison.

## Risks

| Risk | Likelihood | Effect | Response |
|---|---|---|---|
| Positions missing or too broad ("MID") | High | Wrong DM and AM leaders | P assigns them by hand, starting with the most minutes |
| Columns without definitions | High | Wrong reading of a metric | Ask organisers in the first 30 minutes; drop what stays unclear |
| No xG or xA | Medium | Weaker AM, FW and team shares | Use shots on target and key passes, which reweight automatically. Finishing share needs xG, so also map it to shots in `PROCESSES` |
| No substitution times | Medium | No tier A | Tier B |
| Clubs with different match totals | Certain in this format | Absolute minutes favour some clubs | Share-of-minutes rule is the default |
| Goalkeepers who never miss a match | High | No "without" sample | Evidence grade drops; say it in the pitch |
| A famous name is missing from the six | Medium | Judges object | Show the Comparison page for exactly that pair |
| The leader is a near tie | High | Overclaiming | The site shows the margin; say "near tie" |
| Player photos and club logos | Medium | Rights problem | Photos are freely licensed and credited on the Method page. Keep the drawn badges unless the clubs agree to logos |
| Names spelled differently from our photo list | High | Initials instead of a photo | Set `photo`, or correct the spelling in the pipeline |
| Live demo fails | Low | Severe | File opens offline; keep a video and a second laptop |

## Optional modules

`FEATURES` in `tacticly/model.py` holds `shotMap`, `heatmap` and `passNetwork`, all set to `auto`. The shot map is built and waits for coordinates. The other two are reserved slots: they need the file format before anyone can build them.

## Assumptions

- The dataset covers the whole 2025–26 season, or says which part it covers.
- A column gives minutes, or they can be derived.
- The organisers allow the data to be shown in a local web app.
- Python 3.10 or later is on at least one laptop. Node is only needed to regenerate the demo data.

## Priorities

| P0: must work | P1: strengthens the score | P2: only if finished |
|---|---|---|
| Import, positions, minutes, six rankings | Adjusted participation | Shot map |
| Final Six with written reasons | Resampled seasons | Own xG model |
| Player profile and comparison | Split-half check | Form and match index |
| Weight sensitivity | Club dependency map with real totals | Fan Zone checks |
| Method, limits, data status | Backup video | Light-mode polish |

## Turning it into a proper repository, after the hackathon

1. Generate a JSON Schema from the contract and validate the pipeline output against it.
2. Extend `tests/` with edge cases: zero weights, missing metrics, ties, single-player roles.
3. Keep the pipeline in Python with a fixed environment and one command from raw files to output.
4. If the app is deployed for many visitors, move Fan Zone progress from `outputs/fanzone.json` to a per-user store.
5. Keep official raw data out of Git. Commit only the synthetic dataset.
6. Add a regression test: the demo dataset must always return the same Final Six.
7. Add a server only when there is a need for one, such as several seasons or shared accounts.
