# TACTICLY data contract v1.0

The app reads one object in this shape. The pipeline's only job is to produce it. Working example: [`data/demo/demo-dataset.json`](../data/demo/demo-dataset.json). Validation lives in [`tacticly/data.py`](../tacticly/data.py) (`normalise`).

## How to load it

| Way | What to do | Use it for |
|---|---|---|
| Default file | Save the JSON as `data/processed/tacticly-data.json`. The app prefers it over the demo when it exists. The folder is git-ignored, so official data never reaches the repository | The real league |
| Upload | Method → Connect a dataset → choose a `.json` file. Lasts for that browser session | Quick checks while the pipeline is changing |

A dataset that fails validation is refused with the reason, and the demo league stays on screen. Set `meta.source` to `"official"`; with any other value the app shows the DEMO MODE notice.

## The three rules that matter most

1. **Leave out what you do not have.** A missing field is reweighted around. A `0` is treated as a real zero and will punish the player.
2. **Send season counts, not per-90s or percentages.** The site does the per-90, percentile, possession and shrinkage steps.
3. **One row per player per club.** If someone moved mid-season, send two rows with different ids (`p12-ahly`, `p12-smouha`). Shares and participation belong to one club.

## Labels

**Required** to load · **Optional** improves the result · **Calculated** by the site, do not send · **Pipeline** calculated in Python · **Event** needs event-level data · **Match** needs line-ups or player-match rows · **Unknown** cannot be confirmed until the files are opened

## `meta`

| Field | Label | Notes |
|---|---|---|
| `schemaVersion` | Optional | `"1.0"` |
| `source` | Required | `"official"` |
| `label`, `competition`, `season` | Optional | Shown in the top strip and data status |
| `tier` | Calculated | Worked out from which `participation` blocks exist |

## `teams[]`

| Field | Label | Notes |
|---|---|---|
| `id`, `name` | Required | Ids unique |
| `matches` **or** `minutesAvailable` | Required in practice | Needed for the share-of-minutes eligibility rule. `minutesAvailable` defaults to `matches × 90`. Clubs play different numbers of matches after the split, so do not assume one value |
| `possession` | Optional | Season average, 0–100. Missing: opportunity adjustment is switched off (50%) for that club, with a warning |
| `points`, `w`, `d`, `l`, `gf`, `ga`, `group` | Optional | Club page |
| `xgFor`, `xgAgainst` | Optional, Event / Unknown | Club page |
| `colors` | Optional | Two hex colours for the drawn badge |
| `logo` | Optional | Image address or data URI. Replaces the drawn badge everywhere. Only with permission from the club |
| `totals.{field}` | Optional | Team totals for: `xg xa progPasses progCarries tackles interceptions recoveries blocks clearances aerialsWon saves crossesClaimed sweeper`. Missing: summed from the players, which is only right if **every** player is in the file, including those with few minutes |

## `players[]`

| Field | Label | Notes |
|---|---|---|
| `id`, `name`, `teamId` | Required | `teamId` must exist in `teams` |
| `position` | Required | `GK FB CB DM AM FW`. Common codes are translated (`LB RB LWB RWB → FB`, `CDM CM → DM`, `CAM → AM`, `ST CF LW RW → FW`). **Check every central midfielder by hand**: this choice decides two of the six categories |
| `minutes` | Required | Missing means the player is left out of rankings |
| `age`, `foot`, `apps`, `starts` | Optional | Profile header |
| `photo` | Optional | Image address or data URI. If absent, a built-in portrait is used when name and club match, otherwise initials |
| `stats.{field}` | See next table | Season counts |
| `explanation.headline` | Optional | Replaces the generated headline. Worth writing by hand for the final six |

### `stats`: season counts and where they are used

| Fields | Used for | Label |
|---|---|---|
| `goals assists tackles interceptions clearances passes passesCompleted` | All roles; conventional ranking | Optional, very likely available |
| `sot keyPasses dribbles crosses crossesCompleted blocks aerials aerialsWon duels duelsWon recoveries turnovers` | FB, CB, DM, AM, FW | Optional, likely |
| `saves sotFaced goalsConceded cleanSheets` | GK | Optional, likely |
| `xg xa` | AM, FW, FB; team shares | Event / Unknown |
| `progPasses progCarries f3Passes boxTouches` | FB, CB, DM, AM, FW; team shares | Event / Unknown |
| `psxg crossesClaimed sweeper errors` | GK, CB | Event / Unknown |

If xG is missing but shots have locations, fit a simple shot model and say so on the Method page. If there are no locations, leave `xg` out.

### `participation` and `bootstrap`

| Field | Label | Notes |
|---|---|---|
| `participation.segment.adj`, `.se` | Pipeline, Event | Adjusted on/off coefficient in xG difference per 90, and its standard error. Needs substitution times, line-ups and timed shots. Having this makes the dataset **tier A** |
| `participation.segment.onXgd90 offXgd90 onMin offMin` | Pipeline, Event | Unadjusted on/off numbers for the evidence text |
| `participation.match.adj`, `.se` | Pipeline, Match | Same idea using who played each match. Makes it **tier B** |
| `participation.match.withPpg withoutPpg nWith nWithout` | Pipeline, Match | Points per match with and without |
| `bootstrap.segment` / `bootstrap.match` → `{ips:[], tcs:[], ris:[]}` | Pipeline | The three scores in each resampled season, same order in all three lists. 60 draws is the minimum, 200 is comfortable |

No `participation` at all is valid: that is **tier C**, and RIS uses the replacement gap and squad margin only.

## Values that are refused

Raw values cannot be negative: goals, assists, shots, shots on target, xG, xA, xGA, minutes and every other count. A negative or non-numeric value, or a part larger than its whole (shots on target above shots, completed passes above passes), is treated as missing and listed on the Method page. Fix it in the pipeline. Differences such as `adj` and `onXgd90` may be negative.

## `matches[]`, `playerMatches`, `shots[]`

| Field | Label | Notes |
|---|---|---|
| `matches[] = {id, md, phase, home, away, hg, ag, hxg, axg}` | Optional, Match | `home`/`away` are team ids. `hxg`/`axg` drive the player-to-team scatter |
| `playerMatches[playerId] = [[matchIndex, minutes, index, goals, assists], …]` | Pipeline, Match | `matchIndex` is the position in `matches[]`, starting at 0. `index` is a 0–100 percentile of role actions in that match. Drives form, match relationship and Match replay |
| `shots[] = [playerId, matchIndex, minute, x, y, xg, outcome]` | Optional, Event | `x`, `y` in metres on a 105 × 68 pitch, attacking towards x = 105. Convert 0–100 coordinates first. `outcome`: 0 off target or blocked, 1 saved, 2 goal. Shots without valid coordinates are ignored. The shot map appears by itself when some are valid, unless `meta.capabilities.shotLocations` is `false` |

## `validation`

| Field | Label | Notes |
|---|---|---|
| `bootstrapDraws`, `splitHalf.ips`, `splitHalf.tcs` | Pipeline | Shown on Method; missing shows "not supplied" |
| `recovery`, `recoveryLeagues`, `recoveryWins` | Simulation only | **Leave out for official data.** True impact is not known there |
| `componentCorrelation` | Calculated | The site works it out live |

## Calculated by the site (never send)

Per-90 values, positional percentiles, coverage, IPS, TCS, RIS, CPIS, ranks, team shares, replacement gap, margin over squad, eligibility, evidence grade, weight stability, metric-removal test, Discovery label, Rank Gain, trade-off text and evidence bullets.

## Is this contract final?

No. It is built so real files can be mapped onto it, but nobody has seen those files. Expect to add aliases and drop fields in the first hour. Change the mapping in Python first; change the contract only if a genuinely useful field has nowhere to go.
