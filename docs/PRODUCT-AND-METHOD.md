# TACTICLY: product, method and coverage

**Real identities, synthetic statistics:** 10 clubs, 220 players and 114 simulated matches. The results below describe the simulation, not Egyptian football. See [CHANGELOG.md](CHANGELOG.md) for the latest revision.

## Concept

TACTICLY looks for the players their clubs leaned on most, which is a different question from who was best.

**Identity.** The logo is a T made from a formation: two wide players, a playmaker in the centre circle, and the line that links them. Light mode is white; dark mode is deep navy. Blue, green and red always mean the same three things: individual performance, team contribution, team-relative impact. Each player gets an **Impact Fingerprint**, a rosette where petals show role metrics, the inner ring shows share of team work, and the outer ring shows team-relative evidence.

## Pages

| Page | Question it answers |
|---|---|
| Final Six | Who leads each role, and why? |
| Rankings | What changes between conventional, individual, team and contextual views? |
| Player | What is the evidence for and against this player? |
| Compare | Two or three players in one role: who leads where, and what does that depend on? |
| Discovery | Who is essential, who is a hidden gem, and by which rule? |
| Clubs | Which processes depend on one person? (coach, sporting director and fan wording) |
| Model lab | Do the conclusions survive other weights, thresholds and missing metrics? |
| Method | How is it calculated, how was it checked, what can it not say? Data status and import |
| Fan Zone | Six small games that use the same numbers and never affect them |

The app is a Streamlit app (`streamlit run app.py`). The original single-file web prototype is kept in [`prototype/index.html`](../prototype/index.html) for reference.

## Method in short

**CPIS = 30% IPS + 30% TCS + 40% RIS**

| Part | What it measures | How |
|---|---|---|
| IPS, individual performance | How good at their own job? | Weighted percentiles of 6–8 role metrics against the same role |
| TCS, team contribution | How much of the team's work runs through them? | 60% season share of team processes, 40% rate adjusted for possession |
| RIS, team-relative impact | How different is the team around them, and who could step in? | 55% adjusted participation, 30% gap to the club's cover, 15% margin over own squad |

- **Eligible** means at least 40% of the club's available minutes. After 20 rounds the real league split into groups of 7 and 14, so clubs played different numbers of matches and a fixed minute count would not be fair.
- Scores are pulled towards the role average when minutes are low: `minutes / (minutes + 300)`.
- Each part is put on the same scale (average 50, spread 18), so a 30% weight really has 30% influence.
- Missing metrics are reweighted, never counted as zero.
- Possession-adjustment stops defenders in teams without the ball from looking busier than they are.

### Changes from the original proposal

| Proposal | Now | Why |
|---|---|---|
| RIS as 70/30 participation and replacement | 55/30/15 with a squad margin | Keeps some team-relative evidence for players with no recorded cover |
| Raw team-mates as replacements | Co-starters left out | A partner centre-back is not cover |
| Fixed minutes threshold | Share of own club's minutes | Unequal number of matches |

## How it was checked

| Check | Result on simulated data | What it means |
|---|---|---|
| Can it find planted impact? (26 simulated leagues, average rank correlation) | Conventional 0.25, IPS 0.30, TCS 0.27, RIS 0.45, CPIS 0.42 | CPIS beat conventional statistics in 26 of 26 leagues |
| First half against second half of the season | IPS 0.28, TCS 0.30 | Weak in this simulated season. Half a season is not enough to rank players firmly |
| Overlap between parts | 0.59, 0.55, 0.34 | Related but not the same |

**Read these with care.** The simulation shares the model's own view of how impact works, so it is an easy test. 0.42 leaves most of the variation unexplained. RIS alone did slightly better than the full blend; the blend is kept because the challenge asks for all three dimensions, not because it predicts better.

## Limits

- It measures association in one season. It does not show what would happen if a player left.
- "Leads in 89% of weight mixes" means the result does not depend much on the weights. It is **not** an 89% chance of being the best.
- A goalkeeper's share of saves mostly reflects minutes played, and an ever-present player has no "without" sample.
- Adjusted participation from one season is noisy, especially for team-mates who always play together.
- Resampling on demo data demonstrates the method only, because the matches are synthetic.
- Leadership, off-ball positioning and tactical instructions are not recorded.
- Role weights are football judgements. The Model lab exists so people can disagree with them.
- The replacement gap describes the current squad, not the transfer market.

## Coverage of the official challenge

| Requirement | Where | Status |
|---|---|---|
| Six positional categories | Rankings | Done, demo data |
| Highest team-relative impact player per category | Final Six | Done, demo data |
| Compare leading players from different clubs | Compare (opens with the leader and the best player from another club) | Done |
| Individual contribution against team performance | Player: match relationship, on/off, shares. Clubs: dependency map | Done; needs match rows in the real data |
| Indicators and methodology | Method, with a worked example per player | Done |
| Sensitivity to assumptions | Model lab | Done |
| Strengths, limitations, uncertainty | Player, Compare, Method | Done |
| Final Six with football reasons | Final Six, Player | Generated from the numbers. **Write the final versions by hand** through `explanation.headline` |
| Dimension A, individual | IPS | Done |
| Dimension B, team contribution | TCS | Done |
| Dimension C, team-relative | RIS | Done; strength depends on the data tier |

| Judging criterion | Points | Strongest evidence to show |
|---|---|---|
| Football and positional understanding | 20 | Role metrics, conventional-against-impact chart, written reasons |
| Methodology and contextualisation | 25 | Team shares, possession adjustment, co-starter rule |
| Validation and robustness | 15 | Weight map, metric removal, resampling, the honest simulation result |
| Explainability | 15 | Worked example, evidence bullets, "What it cannot say" |
| Functionality and usability | 15 | Live sliders, comparison, search, import |
| Innovation and practical use | 10 | Fingerprint, dependency map for coaches and sporting directors |

## What was tested

Tested in headless Edge on 17 December 2026, with real clicks and page reloads:

- 26 pages in both themes at 390, 1024 and 1440 px: no script errors, no broken values, no sideways scrolling.
- Discovery: every label and explanation was worked out again separately at four threshold settings, with no difference.
- Rankings: top ten and "View all" in six roles and four ranking types.
- Games: each one left, reopened and refreshed before and after answers. Repeated answers never paid twice, and the total always matched the history.
- Data: negative xG, impossible shots on target and text in a number field were all caught. A 20-club season-totals file loaded with no demo wording left on the main pages.
- Shot map: absent in the demo, and present when a test file contained coordinates.

**Not tested:** Firefox, Safari, real phones, screen readers, and any real KoraStats file.

The list above describes the web prototype. For the Streamlit app, see [CHANGELOG.md](CHANGELOG.md), section *Streamlit version*.

## Research and what it changed

| Source | Seen live? | What we took |
|---|---|---|
| [StatsBomb, understanding radars](https://blogarchive.statsbomb.com/articles/soccer/understanding-statsbomb-radars/) | Yes | Role templates, possession-adjusted defending, and a warning that some metrics show style, not quality |
| [Sofascore comparison](https://www.sofascore.com/football/player/compare?ids=891870) | Yes | Side-by-side selection |
| [Opta Analyst](https://theanalyst.com/) | Yes, home page | Lead with a football statement, then the number |
| [FotMob Egyptian league](https://www.fotmob.com/leagues/519/overview/premier-league) | Header only, then a CAPTCHA | Navigation structure |
| [Fantasy Premier League](https://fantasy.premierleague.com/) | Landing page only | Budget and club limits in Impact XI |
| [Wikipedia, 2025–26 Egyptian Premier League](https://en.wikipedia.org/wiki/2025%E2%80%9326_Egyptian_Premier_League) | Yes | 21 clubs, split of 7 and 14 |
| Regularised plus-minus papers ([1](https://arxiv.org/html/2407.17832v2), [2](https://arxiv.org/pdf/1706.04943)) | Search results | Ridge adjustment for team-mates and opponents |
| Understat | Offline that day | Nothing |
| WhoScored, FBref, Transfermarkt, Wyscout, Hudl, SkillCorner, UEFA, FIFA, other leagues | **Not visited** | Nothing claimed |

No public documentation of the KoraStats data format was found, which is why the contract treats its contents as unknown.
