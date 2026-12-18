# TACTICLY: changes

## Streamlit version (18 December 2026)

The web prototype was ported to a Streamlit app in this repository. Same method, same data, same pages; the original file is kept in `prototype/index.html`.

| Area | Now |
|---|---|
| Run | `streamlit run app.py` |
| Scoring | `tacticly/engine.py`, a line-by-line port of the JavaScript engine. `tests/test_engine.py` compares it with scores exported from the original for every player and every field, in data tiers A, B and C and with a changed model: identical |
| Data | `data/demo/demo-dataset.json` (synthetic, seed 57). An official file at `data/processed/tacticly-data.json` is used instead when present, and that folder is git-ignored |
| Pages | Final Six, Rankings, Discovery, Compare, Clubs, Model lab, Method, Fan Zone, plus a player profile at `/player?id=…` |
| Discovery chart | The original chart: IPS against RIS split at the positional average (50), with the red hidden-gems area |
| Charts | Plotly. The rosette, portraits and badges are SVG/HTML images |
| Model settings | Kept in `st.session_state`, so they apply to every page until restored |
| Fan Zone | All six games, the points ledger and "paid once" rules are unchanged. Progress is saved to `outputs/fanzone.json` (git-ignored) instead of browser storage. There is still no clear-progress button |
| Light and dark | Both themes are defined in `.streamlit/config.toml`; switch in the app menu, Settings |

**Checked:** 26 automated tests (`pytest`), covering engine parity, every page rendering, player profiles in all six roles, a game action in each game being saved, tier C with a custom model, and classification counts matching the web version (essential 19, gem 7, known 6, strong 12, lower 66, insufficient 10). Each page was also opened in a browser at 1440 px in light and dark mode.

**Known differences from the web prototype**

- Fan Zone progress belongs to the machine running the app. On a shared deployment, every visitor would share it.
- Hover tooltips on the rosette were dropped, because Streamlit removes inline SVG; the rosette is drawn as an image.
- The light/dark switch is Streamlit's own menu rather than a button in the header.
- The "download contract template" button was not ported; `data/demo/demo-dataset.json` is the working example.

---

# Web prototype revision (17 December 2026)

17 December 2026. The existing app was modified, not rebuilt. The scoring method, pages, navigation and import format are the same as before.

**Every statistic, score and result on screen is synthetic.** Only the club and player identities are real.

## 1. What was modified

| Area | Change |
|---|---|
| Name and logo | WATAD is now TACTICLY everywhere. The name is stored once (`BRAND` in `index.html`), so another spelling is a one-line change; the browser-tab text in `<title>` is the only other place. The logo is a T built from two wide players and a central playmaker in the centre circle |
| Clubs and players | Ten highest finishers of the 2025–26 Egyptian Premier League and 220 players from their squads |
| Demo notice | The exact DEMO MODE sentence stays at the top of every page while demo data is loaded, and disappears with official data |
| Light mode | White page and cards, soft grey borders, dark text. Dark mode is unchanged |
| Portraits | Circular photos with club badge on the Final Six, rankings, profiles, comparison, Discovery and games. 49 players have a freely licensed photo; the others show initials in club colours. A broken image also falls back to initials |
| Shot map | Removed from the demo. Profiles now show goals against xG, shots on target against shots, and assists against xA |
| Rankings | Top ten in every role and every ranking type, with "View all". A message explains why when fewer than ten are eligible |
| Discovery | New rules, sliders, counts, table and "Why this classification?". The chart is the original one, split at the positional average (50), so a player's area on the chart can differ from their label |
| Fan Zone | Saved games, back arrow, Resume, points history. The reset button is gone |
| Method page | Definitions of every robustness figure, live data checks, module status, picture credits |

## 2. Analytical errors corrected

- **Ambiguous negative "xG".** Raw xG was never negative. The negative figures were xG minus xGA and the regression coefficient, both badly labelled. They now read "xG Difference (xG − xGA)" and "regression coefficient".
- **Impossible inputs.** The generator refuses to write a file containing one. On import, a negative count, a non-number, or a part larger than its whole (such as more shots on target than shots) is set to missing and listed. It is never turned positive or shown as zero.
- **Tie-breaks.** Conventional, IPS and TCS rankings used team-relative impact to break ties, which let one ranking leak into another. They now use minutes.
- **Invented shot locations** are no longer generated.
- **Hardcoded validation figures** were removed from the build. They now come from the dataset.
- **"Most overlooked"** on the home page used its own formula. It now uses the Discovery rules.
- **Weight frequency and weight-map area** looked contradictory. The page now explains that one counts 36 tested mixes and the other measures the whole triangle.

Checked and left unchanged: weights total 100%, percentiles stay within 0–100, shares use the club's own total, and removing a metric rescales the remaining weights and recalculates every dependent score.

## 3. How players are classified

Percentiles are within the player's role. All five thresholds are sliders on the Discovery page.

| Order | Label | Rule (defaults) |
|---|---|---|
| 1 | Insufficient evidence | Under 50% of club minutes, fewer than 3 of 5 evidence checks, or a missing score |
| 2 | **Essential player** | IPS ≥ 75th percentile and RIS ≥ 75th percentile |
| 3 | **Hidden gem** | IPS below 75th, RIS ≥ 75th, and Rank Gain ≥ 3 |
| 4 | Known high impact | IPS below 75th, RIS ≥ 75th, Rank Gain below 3 |
| 5 | Strong individual | IPS ≥ 75th, RIS below 75th |
| 6 | Lower relative impact | Both below 75th |

**Rank Gain = conventional rank − contextual impact rank.** From 18th to 1st is +17.

"Known high impact" was added because your four labels left out players with high impact whom conventional statistics already rate about as highly. The default is the 75th *percentile*, not a score of 75, because on our scale a score of 75 is only about the top 8%. A switch offers the score version.

## 4. How game progress is saved

- Everything is stored in the browser (`localStorage`, key `tacticly.fan`) after every action.
- Starting a game draws all its questions, options and numbers once and saves them. Pages only read that session, so leaving or refreshing returns to the same question, with the same answer and feedback.
- Model sliders and data-tier previews do not affect games. They always use the default model.
- Each round has an id, and each question, pair or player also has its own key. Both can pay once, so replaying a finished game pays only for new content.
- The total is calculated from the points ledger, and the history lists every entry.
- "Play again" appears only after a game is complete. Points and history stay.
- Saved progress from the WATAD version is carried over.

## 5. What depends on the official dataset

- Every real ranking, the real Final Six, and any statement about a real player.
- Detailed roles. Public squad lists say only "defender" or "midfielder", so 80 of the 220 demo roles are our assumption.
- With/without comparisons need line-ups. Resampled ranges and Match replay need match records.
- The shot map switches on when shots arrive with x and y coordinates. Heatmaps and passing networks are reserved slots and are **not built**.
- The ten-club limit applies only to the demo. A 20-club test file loaded and ranked correctly.

## 6. Remaining limitations

- No club logo was found under a free licence, so badges are drawn in club colours. Add official logos through `team.logo` if you have permission.
- Some portraits are several years old and show a player in another club's kit.
- Demo results do not follow the real table. The club page shows the official finish and the simulated record separately.
- The demo season was chosen from 60 random ones so that four of the six leaders have a photo and five clubs appear. This affects presentation only.
- In 26 simulated leagues the combined score tracked planted impact better than conventional statistics (0.42 against 0.25), but RIS alone did slightly better (0.45). The simulation shares the model's assumptions, so this is an easy test.
- Progress belongs to one browser on one device. Clearing browser data removes it.
- Not tested in Firefox, Safari, on real phones, with screen readers, or with a real KoraStats file.

## Sources for the demo identities

- [2025–26 Egyptian Premier League, Wikipedia](https://en.wikipedia.org/wiki/2025%E2%80%9326_Egyptian_Premier_League): final table
- [KingFut report on the title](https://www.kingfut.com/2026/05/20/zamalek-seal-egyptian-premier-league-title-on-final-day/)
- [National Football Teams, Egypt 2025](https://national-football-teams.com/leagues/57/2025_1/Egypt.html) and each club's Wikipedia page: squads and positions. Pages for Ceramica Cleopatra, Al Masry and National Bank of Egypt date from April 2026, so late changes may be missing
- Wikimedia Commons: photographs. Authors and licences are on the Method page under Picture credits
