"""Method: how the score is built, how it is checked, and the data status (tiers, upload, self-checks, credits)."""
import json

import streamlit as st

from tacticly import state, ui
from tacticly.assets import credits
from tacticly.data import TIERS
from tacticly.engine import MAP_PROCESSES, METRICS, POS, POS_KEYS, PROCESSES, WEIGHT_GRID, combine, num
from tacticly.model import BRAND, DIM, FEATURES, fmt, lc, norm_w, pc

ui.page_setup()
L = state.league()
cfg, w = st.session_state.cfg, norm_w(st.session_state.cfg["w"])
ds, rep = L.ds, state.report()
v = ds.get("validation") or {}

a, b = st.columns([3, 1])
a.title(f"How {BRAND} works")
simple = b.segmented_control("Explanation", ["Simple", "Technical"], default="Simple", key="m_mode", required=True) == "Simple"
st.markdown("We look for the players their own clubs leaned on most: good at the job, carrying a large share of the work, and hard to cover for." if simple else
            "A transparent composite index: positional percentiles, team process shares and an adjusted participation estimate, combined with visible weights.")

cols = st.columns(3)
for c, (d, s_, t_) in zip(cols, [("ips", "How good is the player at their own job?", "Weighted mean of positional percentiles over role metrics, shrunk by minutes."),
                                  ("tcs", "How much of the team’s work runs through them?", "60% season share of team processes, 40% possession-adjusted rate of the same processes."),
                                  ("ris", "How different is the team around them, and who could step in?", "55% adjusted participation, 30% replacement gap, 15% margin over own squad.")]):
    with c, st.container(border=True):
        st.html(f'<div style="height:5px;background:{DIM[d]["c"]};border-radius:3px;margin-bottom:8px"></div>')
        st.markdown(f"#### {DIM[d]['n']}")
        st.markdown(s_ if simple else t_)
        st.caption(f"Counts for {fmt(w[d])}% of the score")

st.subheader("From raw numbers to a score")
el = f"≥ {cfg['elig']['value']}% of own club’s available minutes" if cfg["elig"]["mode"] == "share" else f"≥ {cfg['elig']['value']} minutes"
steps = [("1. Compare like with like", "Players are only judged against others in the same role, and only if they played enough.",
          f"Six positional cohorts. Eligibility: {el}. A share is fairer than a fixed number when a split season gives clubs different match counts."),
         ("2. Make the numbers fair", "Counts become “per 90 minutes”, so a regular and a rotation player can be compared.",
          "x₉₀ = 90 × count / minutes. Rates stay as percentages with at least 5 attempts. Mid-rank percentile within the cohort, reversed for negative indicators. Missing values are excluded and weights rescaled over what is present."),
         ("3. Adjust for opportunity", "Defenders in teams that rarely have the ball get more chances to tackle. We correct for that.",
          "Out-of-possession rates × 0.5 / (1 − possession); in-possession rates × 0.5 / possession, with possession bounded to 25–75%."),
         ("4. Measure the team share", "What portion of the club’s chances, progress or ball-winning came from this player?",
          "share = player count / team count for each process, season-wide, so availability counts."),
         ("5. Look at the team without them", "We compare the team’s chances with the player on and off the pitch, after allowing for team-mates, opponents and venue.",
          "Weighted ridge regression of segment xG difference per 90 on signed player participation, with club effects and home advantage (λ = 900 minutes). Tier B uses whole matches; tier C omits the term. An association, and it can be negative."),
         ("6. Look at the bench", "If the next player in line is nearly as good, losing this one hurts less.",
          "gap = IPS − minutes-weighted IPS of same-role team-mates outside the starting set. Co-starters are excluded. No alternative means no value, not zero."),
         ("7. Put everything on one ruler", "All three parts run from 0 to 100, where 50 is average for the role.",
          f"Each composite is shrunk towards the cohort mean by minutes / (minutes + {cfg['k']}), then set to mean 50, SD 18, bounded 1–99. RIS is not shrunk again because ridge already does it.")]
with st.container(border=True):
    for t, s_, t_ in steps:
        st.markdown(f"**{t}**  \n{s_ if simple else t_}")
    st.code(f"CPIS = {w['ips'] / 100:.2f} × IPS + {w['tcs'] / 100:.2f} × TCS + {w['ris'] / 100:.2f} × RIS"
            + ("     (custom, default is 0.30 / 0.30 / 0.40)" if state.is_custom() else ""), language=None)

st.subheader("What counts in each role")
pos = ui.pos_picker("m_pos", "DM")
st.caption(POS[pos]["why"])
c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### Role metrics and weights")
    st.html("".join(ui.metric_bar(METRICS[k]["label"], f"{round(x * 100)}%", x * 300, ui.IPS, METRICS[k].get("d", "")) for k, x in POS[pos]["ips"].items()))
    st.caption("Team processes for this role: " + ", ".join(f"{PROCESSES[k]['label'].lower()} {round(x * 100)}%" for k, x in POS[pos]["tcs"].items()) + ".")
with c2, st.container(border=True):
    st.markdown("#### Worked example")
    co = L.cohort(pos)
    if co:
        pid = st.selectbox("Player", [r["id"] for r in co], format_func=lambda i: L.P(i)["p"]["name"], key=f"m_worked_{pos}")
        r = L.P(pid)
        C, R = POS[pos], L.R["rulers"]
        ks = [k for k in C["ips"] if num(r["metrics"][k].get("pct"))]
        av = sum(C["ips"][k] for k in ks)
        i, t, s = R[pos + "ips"], R[pos + "tcs"], R[pos + "ris"]
        sh = r["p"]["minutes"] / (r["p"]["minutes"] + cfg["k"])
        ish, tsh = i["m"] + (r["ipsRaw"] - i["m"]) * sh, t["m"] + (r["tcsRaw"] - t["m"]) * sh
        st.code(
            "IPS\n raw = " + " + ".join(f"{C['ips'][k]:.2f}×{fmt(r['metrics'][k]['pct'], 1)}" for k in ks)
            + (f"\n       ÷ {av:.2f} available weight" if av < .999 else "")
            + f"\n     = {fmt(r['ipsRaw'], 1)}\n shrink = {fmt(i['m'], 1)} + ({fmt(r['ipsRaw'], 1)} − {fmt(i['m'], 1)}) × {fmt(sh, 2)} = {fmt(ish, 1)}"
            + f"\n IPS = 50 + 18 × ({fmt(ish, 1)} − {fmt(i['m2'], 1)}) / {fmt(i['s'], 1)} = {fmt(r['ips'], 1)}"
            + f"\n\nTCS\n raw = {cfg['shareWeight']}% × {fmt(r['shareScore'], 1)} share + {100 - cfg['shareWeight']}% × {fmt(r['rateScore'], 1)} rate = {fmt(r['tcsRaw'], 1)}"
            + f"\n TCS = 50 + 18 × ({fmt(tsh, 1)} − {fmt(t['m2'], 1)}) / {fmt(t['s'], 1)} = {fmt(r['tcs'], 1)}"
            + f"\n\nRIS\n participation {fmt(r['parts']['participation']['pct'], 1)}, gap {fmt(r['parts']['gap']['pct'], 1)}, squad margin {fmt(r['parts']['standout']['pct'], 1)} (percentiles)"
            + f"\n raw = {fmt(r['risRaw'], 1)}{' (rescaled over available parts)' if r['risCoverage'] < 1 else ''}"
            + f"\n RIS = 50 + 18 × ({fmt(r['risRaw'], 1)} − {fmt(s['m2'], 1)}) / {fmt(s['s'], 1)} = {fmt(r['ris'], 1)}"
            + f"\n\nCPIS = {w['ips'] / 100:.2f}×{fmt(r['ips'], 1)} + {w['tcs'] / 100:.2f}×{fmt(r['tcs'], 1)} + {w['ris'] / 100:.2f}×{fmt(r['ris'], 1)} = {fmt(r['cpis'], 1)}",
            language=None)

st.subheader("How we check it")
c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### Can it find impact that we planted?")
    rec = v.get("recovery")
    if rec:
        st.markdown(f"The demo statistics are simulated, so each player’s true effect is known. Over {v.get('recoveryLeagues', 1)} simulated leagues, this is how closely each ranking matched it.")
        st.html("".join(ui.metric_bar(lab, fmt(rec[k], 2), 100 * rec[k], c) for k, lab, c in
                        (("trad", "Conventional statistics", ui.GREY), ("ips", "Individual performance", ui.IPS), ("tcs", "Team contribution", ui.TCS),
                         ("ris", "Team-relative impact", ui.RIS), ("cpis", "Combined impact score", ui.ACCENT))))
        st.caption(f"Average rank correlation, where 1 is perfect. The combined score beat conventional statistics in {v.get('recoveryWins')} of {v.get('recoveryLeagues')} leagues. "
                   f"Two cautions: our simulation shares the model’s view of how impact works, and {fmt(rec['cpis'], 2)} leaves plenty unexplained."
                   + (f" RIS alone ({fmt(rec['ris'], 2)}) does at least as well as the full blend here." if rec["ris"] >= rec["cpis"] - .02 else ""))
    else:
        st.info("This check does not apply to official data, where true impact is unknown.")
with c2, st.container(border=True):
    st.markdown("#### Does it hold still?")
    cc, sp = v.get("componentCorrelation") or {}, v.get("splitHalf") or {}
    st.dataframe({"Check": ["First half against second half, IPS", "First half against second half, TCS", "Overlap between IPS and TCS",
                            "Overlap between IPS and RIS", "Overlap between TCS and RIS"],
                  "Rank correlation": [sp.get("ips"), sp.get("tcs"), cc.get("ips_tcs"), cc.get("ips_ris"), cc.get("tcs_ris")]},
                 hide_index=True, width="stretch")
    st.caption("Rank correlations inside roles. High overlap would mean two dimensions measure the same thing."
               + (" These come from synthetic matches, so they are demonstrations, not findings." if L.demo else "")
               + " Weight, metric-removal and resampling tests are live in the Model lab.")

with st.expander("How the robustness figures are made"):
    st.markdown(f"**Conventional baseline.** " + "; ".join(f"{POS[k]['name']}: {' + '.join(lc(METRICS[m]['label']) for m in POS[k]['trad'])}" for k in POS_KEYS)
                + ". Season totals (rates for percentages), each a percentile within the role, averaged 50/50. No shrinkage and no team context.")
    st.markdown(f"**Weight sensitivity.** {len(WEIGHT_GRID)} scenarios: every combination of IPS, TCS and RIS in steps of 10 points, each at least 10%, totalling 100%.")
    st.markdown("**Weight map.** The triangle is cut into 676 equal cells and scored at each centre. Its percentages are areas over all mixes, including the edges, "
                "so they differ from the 36 scenarios by design.")
    st.markdown("**Rank agreement.** Spearman rank correlation within each role, ties at their average rank, then a plain mean over the six roles.")
    st.markdown("**Removing a metric.** The other IPS weights are divided by their new total; IPS, gap, squad margin, RIS and the final score are all recalculated.")
    st.markdown(f"**Match resampling.** {v.get('bootstrapDraws', 'Bootstrap')} draws: whole matches sampled with replacement, everything recalculated with eligibility held fixed."
                + (" **The current draws come from synthetic matches and say nothing about real players.**" if L.demo else ""))

c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### What it can say")
    for x in ["Which players combined strong role performance, a large share of team work and better team results around them.",
              "How far that conclusion survives different weights, metrics and match samples.", "Where a squad has little recorded cover behind a regular."]:
        st.markdown(f"- {x}")
with c2, st.container(border=True):
    st.markdown("#### What it cannot say")
    for x in ["That a player caused the results. Line-ups, opponents and injuries are not random.", "What would happen if a player left, or how they would do at another club.",
              "Much about leadership, off-ball positioning or instructions that the data does not record.",
              "Anything firm about a goalkeeper who plays nearly every minute: there is no “without” to compare."]:
        st.markdown(f"- {x}")

# ------------------------------------------------------------------ data status
st.subheader("Data status")
if L.demo:
    st.markdown(f"**Demo mode.** {len(ds['teams'])} real clubs, the 2025–26 top ten, and {len(ds['players'])} players from their 2025–26 squads, with synthetic statistics "
                f"and results. Simulated ability is random: it is not an opinion about any player. {sum(1 for p in ds['players'] if p.get('roleBasis') == 'assumed')} "
                "detailed roles are our assumption, because public squad lists say only “defender” or “midfielder”. The official dataset replaces all of this.")
else:
    st.markdown(f"Source: {ds['meta'].get('label', '')}, {ds['meta'].get('season', '')}.")

c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### What if the dataset is thinner?")
    opts = [k for k in TIERS if k >= ds["maxTier"]]
    t = st.segmented_control("Data tier", opts, default=state.tier(), format_func=lambda k: f"{k}: {TIERS[k]['name']}", key="m_tier", required=True)
    if t != state.tier():
        st.session_state.tier = t
        st.rerun()
    st.caption(TIERS[t]["d"] + ".")
    yes, prox, no = "✓", "by match, weaker", "–"
    st.dataframe({"Capability": ["Role percentiles, shares, opportunity adjustment", "Replacement gap and squad margin", "Weight map, stability, metric removal",
                                 "With/without and adjusted participation", "Resampling ranges", "Form, player-to-team match relationship"],
                  "A": [yes] * 6, "B": [yes, yes, yes, prox, yes, yes], "C": [yes, yes, yes, no, no, no]}, hide_index=True, width="stretch")
with c2, st.container(border=True):
    st.markdown("#### Connect a dataset")
    st.markdown("Load a processed JSON file that follows contract v1.0 (docs/DATA-CONTRACT.md). Scores, pages and games update together. "
                "To make it the default, save it as data/processed/tacticly-data.json.")
    up = st.file_uploader("Processed JSON file", type=["json"], key="m_upload")
    if up is not None and st.session_state.get("m_upload_done") != up.file_id:
        st.session_state.m_upload_done = up.file_id
        try:
            r = state.set_upload(json.loads(up.getvalue().decode("utf-8")))
        except (ValueError, UnicodeDecodeError) as e:
            st.error(f"Not valid JSON: {e}")
        else:
            if r["errors"]:
                st.error("Rejected: " + "; ".join(r["errors"][:6]))
            else:
                st.success(f"Loaded {len(r['ds']['players'])} players from {len(r['ds']['teams'])} clubs.")
                for x in r["warnings"][:6]:
                    st.warning(x)
                st.rerun()
    if st.session_state.get("upload") and st.button("Return to the default data"):
        state.clear_upload()
        st.rerun()
    with st.expander("Metric coverage in this dataset"):
        st.html("".join(ui.metric_bar(METRICS[k]["label"], pc(x), 100 * x, ui.GREY if x >= .95 else ui.RIS) for k, x in rep["coverage"].items()))


def self_checks():
    Rs = list(L.R["byId"].values())
    E = [r for r in Rs if r["eligible"]]
    allp = [x.get("pct") for r in E for grp in ("metrics", "shares", "parts") for x in r[grp].values() if num(x.get("pct"))]
    raw = [x for p in ds["players"] for x in p["stats"].values() if num(x)]
    neg, bad = sum(1 for x in raw if x < 0), len(rep.get("impossible") or [])
    shares = [x["v"] for r in Rs for x in r["shares"].values() if num(x["v"])]
    sums = [sum(r["shares"][k]["v"] or 0 for r in Rs if r["p"]["teamId"] == tm["id"]) for tm in ds["teams"] for k in MAP_PROCESSES]
    rates = [m["v"] for r in E for k, m in r["metrics"].items() if METRICS[k]["kind"] == "rate" and num(m["v"])]

    def one(o):
        return abs(sum(o.values()) - 1) < 1e-9
    return [dict(ok=not bad and not neg, t=f"{bad} impossible raw value(s) were found and treated as missing" if bad else f"No negative raw values: xG, xA, goals, shots and all {fmt(len(raw))} season counts are zero or more"),
            dict(ok=all(0 <= x <= 100 for x in allp), t=f"All {fmt(len(allp))} percentiles are between 0 and 100"),
            dict(ok=all(0 <= x <= 100 for x in rates), t="All percentage statistics are between 0% and 100%"),
            dict(ok=all(0 <= x <= 1 for x in shares) and all(x <= 1.01 for x in sums), t="Contribution shares use the club’s own season total and add up to no more than 100% (1% allowed for rounding in the source)"),
            dict(ok=all(r["availableShare"] is None or r["availableShare"] <= 100.01 for r in E), t="No ranked player has more minutes than their club played"),
            dict(ok=all(all(not num(r[k]) or 1 <= r[k] <= 99 for k in ("ips", "tcs", "ris", "cpis")) and abs(combine(r, cfg["w"]) - r["cpis"]) < 1e-9 for r in E),
                 t="Every impact score equals its weighted parts and stays between 1 and 99"),
            dict(ok=len(WEIGHT_GRID) == 36 and all(x["ips"] + x["tcs"] + x["ris"] == 100 for x in WEIGHT_GRID), t=f"All {len(WEIGHT_GRID)} weight scenarios total 100%"),
            dict(ok=all(one(POS[k]["ips"]) and one(POS[k]["tcs"]) for k in POS_KEYS), t="Metric and process weights total 100% in all six roles")]


c1, c2 = st.columns(2, gap="large")
with c1, st.container(border=True):
    st.markdown("#### Automatic data checks")
    st.caption("Run on the dataset that is loaded now")
    st.html(ui.checks_html(self_checks()))
with c2, st.container(border=True):
    st.markdown("#### Event-level modules")
    st.caption("The Challenge Announcement says the dataset “may include” event-level records. It does not mention locations, so nothing here is drawn from invented positions.")
    has_shots = bool(ds.get("shots")) and (ds["meta"].get("capabilities") or {}).get("shotLocations") is not False
    for k, n, need, on in (("shotMap", "Shot map", "shots with x and y coordinates", has_shots),
                           ("heatmap", "Touch heatmap", "touches with x and y coordinates", False),
                           ("passNetwork", "Passing network", "passes with passer and receiver", False)):
        status = "On" if FEATURES[k] == "auto" and on else "Off until the data has it" if k == "shotMap" else "Not built yet"
        st.markdown(f"**{n}** — {status}  \n<span class='tc-small'>Needs {need}</span>", unsafe_allow_html=True)

with st.container(border=True):
    st.markdown("#### Picture credits")
    st.markdown("Player portraits are cropped from freely licensed photographs on Wikimedia Commons. Some are several years old. Club badges are drawn in club "
                "colours, because no club logo was available under a free licence. Official logos can be added once the rights are confirmed.")
    cr = credits()
    with st.expander(f"{len(cr)} photographs"):
        st.markdown("  \n".join(f"[{k.split('|')[1]}]({x['src']}): {x['by']}, " + (f"[{x['lic']}]({x['licUrl']})" if x.get("licUrl") else x["lic"]) + ", cropped"
                                for k, x in cr.items()))
