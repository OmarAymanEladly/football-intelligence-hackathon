"""Everything built on top of a scored league: evidence checks, classification, explanations, formatting.

Pure Python: no Streamlit here, so it can be tested and reused by the pipeline.
"""
from __future__ import annotations

import statistics

from .engine import METRICS, POS, PROCESSES, combine, num

BRAND = "Tacticly"   # the only place the product name is spelled (the page title reads it too)
DEMO_NOTICE = "DEMO MODE — Real player identities with synthetic performance data. Rankings do not represent actual player performance."
# 'auto' = appears only when the dataset itself contains the fields the picture needs. False = never.
FEATURES = {"fanZone": True, "shotMap": "auto", "heatmap": "auto", "passNetwork": "auto"}

PRESETS = {
    "default": dict(name="Tacticly default", w={"ips": 30, "tcs": 30, "ris": 40}, d="Leans slightly towards team-relative evidence"),
    "balanced": dict(name="Balanced", w={"ips": 1, "tcs": 1, "ris": 1}, d="All three dimensions count equally"),
    "individual": dict(name="Individual quality", w={"ips": 60, "tcs": 20, "ris": 20}, d="Closest to a best-player ranking"),
    "dependency": dict(name="Team dependency", w={"ips": 20, "tcs": 60, "ris": 20}, d="Who carries the largest share of the work"),
    "context": dict(name="Contextual impact", w={"ips": 20, "tcs": 20, "ris": 60}, d="What changes around the player, and who could cover"),
}
DIM = {"ips": dict(n="Individual performance", s="IPS", c="#4C8DFF"),
       "tcs": dict(n="Team contribution", s="TCS", c="#2FB383"),
       "ris": dict(n="Team-relative impact", s="RIS", c="#F0643C")}
LENS = {"trad": dict(n="Conventional", rank="rankTrad"), "ips": dict(n="Individual quality", rank="rankIps"),
        "tcs": dict(n="Team contribution", rank="rankTcs"), "cpis": dict(n="Contextual impact", rank="rank")}

# Discovery thresholds. Starting points we chose, not official requirements; all are sliders on the Discovery page.
DEFAULT_CLS = {"basis": "pct", "ips": 75, "ris": 75, "gain": 3, "min": 50, "ev": 3}
CLS = {"essential": dict(n="Essential player", c="#C9901A"), "gem": dict(n="Hidden gem", c="#9A6BEA"),
       "known": dict(n="Known high impact", c="#1F9FB5"), "strong": dict(n="Strong individual", c="#4C8DFF"),
       "lower": dict(n="Lower relative impact", c="#7C87A8"), "insufficient": dict(n="Insufficient evidence", c="#B9C0D4")}


# ---------- formatting ----------
def fmt(v, d=0):
    return f"{v:,.{d}f}" if num(v) else "n/a"


def sgn(v, d=0):
    if not num(v):
        return "n/a"
    return ("+" if v > 0 else "−" if v < 0 else "") + fmt(abs(v), d)


def pc(v):
    return fmt(100 * v) + "%" if num(v) else "n/a"


def ordn(n):
    n = int(n)
    v = n % 100
    return f"{n}{'th' if 10 < v < 14 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def lc(s):
    return s.lower().replace("(xg)", "(xG)").replace("(xa)", "(xA)")


def mval(k, v):
    if not num(v):
        return "n/a"
    kind = METRICS[k]["kind"]
    return fmt(v, 1) + "%" if kind == "rate" else sgn(v, 2) if kind == "diff90" else fmt(v, 2)


def last_name(p):
    parts = p["name"].split(" ")
    return " ".join(parts[1:]) or p["name"]


def ini(p):
    return f"{p['name'][0]}. {last_name(p)}" if " " in p["name"] else p["name"]


def norm_w(w):
    s = w["ips"] + w["tcs"] + w["ris"]
    return {k: 100 * w[k] / s for k in ("ips", "tcs", "ris")}


class League:
    """A scored league plus the context needed to describe it (tier, demo flag, thresholds)."""

    def __init__(self, ds, R, tier, demo, cls=None):
        self.ds, self.R, self.tier, self.demo = ds, R, tier, demo
        self.cls = cls or dict(DEFAULT_CLS)
        surnames = {}
        for p in ds["players"]:
            surnames[last_name(p)] = surnames.get(last_name(p), 0) + 1
        self._shared = surnames

    # ---- lookups ----
    def P(self, pid):
        return self.R["byId"].get(pid)

    def cohort(self, pos):
        return self.R["ranks"][pos]

    def sur(self, p):
        """Players who share a surname keep their initial."""
        return ini(p) if self._shared.get(last_name(p), 0) > 1 else last_name(p)

    # ---- uncertainty from resampled matches ----
    def draws(self, r, w=None):
        d = r["p"].get("draws")
        if not d:
            return None
        w = w or self.R["cfg"]["w"]
        return [combine({"ips": d["ips"][i], "tcs": d["tcs"][i], "ris": d["ris"][i]}, w) for i in range(len(d["ips"]))]

    def interval(self, r, w=None):
        d = self.draws(r, w)
        if not d:
            return None
        s = sorted(d)

        def q(f):
            return s[round(f * (len(s) - 1))]
        return {"lo": q(.1), "hi": q(.9)}

    def resample_freq(self, pos):
        c = [r for r in self.cohort(pos) if self.draws(r)]
        if not c:
            return None
        D = {r["id"]: self.draws(r) for r in c}
        n = len(D[c[0]["id"]])
        o = {r["id"]: {"top1": 0, "top3": 0} for r in c}
        for i in range(n):
            for k, (rid, _) in enumerate(sorted(((r["id"], D[r["id"]][i]) for r in c), key=lambda x: -x[1])[:3]):
                if k == 0:
                    o[rid]["top1"] += 100 / n
                o[rid]["top3"] += 100 / n
        return {"n": n, "by": o}

    # ---- evidence quality: five plain checks, not a probability ----
    def evidence(self, r, w=None):
        c, pt = [], r["p"].get("participation")
        c.append(dict(ok=(r["availableShare"] or 0) >= 55, t=f"Played {fmt(r['availableShare'])}% of the club's minutes", need="55% or more"))
        c.append(dict(ok=r["coverage"] >= .95, t="All role metrics available" if r["coverage"] >= .95 else f"{round(r['coverage'] * 100)}% of role metrics available", need="all metrics"))
        if (num(pt.get("offMin")) if pt else self.tier == "A"):
            c.append(dict(ok=bool(pt) and pt["offMin"] >= 360, t=f"{fmt(pt['offMin'])} club minutes without them to compare against" if pt else "No participation estimate", need="360 or more"))
        elif (num(pt.get("nWithout")) if pt else self.tier == "B"):
            c.append(dict(ok=bool(pt) and pt["nWithout"] >= 4, t=f"{pt['nWithout']} matches without them to compare against" if pt else "No participation estimate", need="4 or more"))
        else:
            c.append(dict(ok=False, t="No match-level data, so participation cannot be tested", need="match records"))
        n_cover = len(r["cover"])
        c.append(dict(ok=r["gap"] is not None, t=f"{n_cover} same-role team-mate{'s' if n_cover > 1 else ''} to compare with" if r["gap"] is not None else "No same-role team-mate with 90+ minutes", need="at least one"))
        iv = self.interval(r, w)
        c.append(dict(ok=bool(iv) and iv["hi"] - iv["lo"] <= 26, t=f"80% resampling range spans {fmt(iv['hi'] - iv['lo'])} points" if iv else "No resampling range available", need="26 points or less"))
        n = sum(1 for x in c if x["ok"])
        return dict(n=n, checks=c, level="Strong" if n == 5 else "Moderate" if n >= 3 else "Limited")

    # ---- classification: rules tested in order, first match wins ----
    def cls_def(self, cid, c=None):
        c = c or self.cls
        u = "percentile" if c["basis"] == "pct" else "score"
        return {
            "essential": f"IPS {u} ≥ {c['ips']} and RIS {u} ≥ {c['ris']}",
            "gem": f"IPS {u} < {c['ips']}, RIS {u} ≥ {c['ris']}, and Rank Gain ≥ +{c['gain']}",
            "known": f"IPS {u} < {c['ips']}, RIS {u} ≥ {c['ris']}, but Rank Gain below +{c['gain']}: conventional numbers already rate them about as highly",
            "strong": f"IPS {u} ≥ {c['ips']} and RIS {u} < {c['ris']}",
            "lower": f"IPS {u} < {c['ips']} and RIS {u} < {c['ris']}",
            "insufficient": f"Under {c['min']}% of club minutes, fewer than {c['ev']} of 5 evidence checks passed, or a missing score. Tested first, and it is not a low rating",
        }[cid]

    def axes(self, r, c=None):
        c = c or self.cls
        return (r.get("ipsPct"), r.get("risPct")) if c["basis"] == "pct" else (r.get("ips"), r.get("ris"))

    def classify(self, r, c=None, w=None):
        c = c or self.cls
        if not r["eligible"]:
            return dict(id="insufficient", **CLS["insufficient"], checks=[dict(ok=False, t="Below the playing-time threshold for being ranked at all", need="")])
        i, t = self.axes(r, c)
        e = self.evidence(r, w)
        u = " percentile" if c["basis"] == "pct" else ""

        def val(v):
            return "missing" if not num(v) else ordn(int(v)) if c["basis"] == "pct" else fmt(v, 1)
        k = dict(min=r["availableShare"] is None or r["availableShare"] >= c["min"], ev=e["n"] >= c["ev"],
                 ips=num(i) and i >= c["ips"], ris=num(t) and t >= c["ris"], gain=num(r.get("gain")) and r["gain"] >= c["gain"])
        if not k["min"] or not k["ev"] or not num(i) or not num(t):
            cid = "insufficient"
        elif k["ris"]:
            cid = "essential" if k["ips"] else "gem" if k["gain"] else "known"
        else:
            cid = "strong" if k["ips"] else "lower"
        return dict(id=cid, **CLS[cid], checks=[
            dict(ok=k["min"], t=f"Played {fmt(r['availableShare'])}% of the club's minutes", need=f"at least {c['min']}%"),
            dict(ok=k["ev"], t=f"Passed {e['n']} of 5 evidence checks", need=f"at least {c['ev']}"),
            dict(ok=k["ips"], t=f"Individual performance (IPS): {val(i)}{u}", need=f"{c['ips']} or more counts as high"),
            dict(ok=k["ris"], t=f"Team-relative impact (RIS): {val(t)}{u}", need=f"{c['ris']} or more counts as high"),
            dict(ok=k["gain"], t=f"Rank Gain: conventional rank {r.get('rankTrad')} − contextual rank {r.get('rank')} = {sgn(r.get('gain')) if r.get('gain') else 0}",
                 need=f"+{c['gain']} or more, only used to separate hidden gems")])

    # ---- explanation templates: every sentence is filled from scored data ----
    def top_metrics(self, r, n=2):
        m = [dict(k=k, **r["metrics"][k]) for k in POS[r["pos"]]["ips"] if num(r["metrics"][k].get("pct"))]
        return sorted(m, key=lambda x: -x["pct"])[:n]

    def low_metric(self, r):
        m = [dict(k=k, **r["metrics"][k]) for k in POS[r["pos"]]["ips"] if num(r["metrics"][k].get("pct"))]
        return min(m, key=lambda x: x["pct"]) if m else None

    def top_share(self, r):
        s = [dict(k=k, **r["shares"][k]) for k in POS[r["pos"]]["tcs"] if num(r["shares"][k].get("v"))]
        return max(s, key=lambda x: x["pct"] if num(x.get("pct")) else -1) if s else None

    def typical_share(self, pos, k):
        v = [r["shares"][k]["v"] for r in self.cohort(pos) if num(r["shares"][k]["v"])]
        return sorted(v)[len(v) // 2] if v else None

    def explain(self, r):
        p, c, n = r["p"], POS[r["pos"]], self.sur(r["p"])
        pts, lim, pt = [], [], p.get("participation")
        tm, sh = self.top_metrics(r), self.top_share(r)
        if tm:
            m0 = METRICS[tm[0]["k"]]
            t = f"{m0['label']}: {mval(tm[0]['k'], tm[0]['v'])}{'' if m0['kind'] == 'rate' else ' per 90'}, better than {round(tm[0]['pct'])}% of eligible {c['name'].lower()}."
            if len(tm) > 1:
                t += f" Next best: {lc(METRICS[tm[1]['k']]['label'])}, {mval(tm[1]['k'], tm[1]['v'])}."
            pts.append(dict(k="ips", t=t))
        if sh:
            pts.append(dict(k="tcs", t=f"Delivers {pc(sh['v'])} of {r['t']['name']}'s {PROCESSES[sh['k']]['d']}. A typical {c['one']} delivers {pc(self.typical_share(r['pos'], sh['k']))}."))
        if pt and self.tier == "A" and num(pt.get("onXgd90")) and num(pt.get("offXgd90")):
            pts.append(dict(k="ris", t=f"Team xG Difference (xG − xGA) per 90 is {sgn(pt['onXgd90'], 2)} with {n} on the pitch and {sgn(pt['offXgd90'], 2)} in the {fmt(pt['offMin'])} minutes without. The regression coefficient after adjusting for team-mates, opponents and venue is {sgn(pt['adj'], 2)}."))
        if pt and self.tier == "B" and num(pt.get("withPpg")) and num(pt.get("withoutPpg")):
            pts.append(dict(k="ris", t=f"{r['t']['name']} took {fmt(pt['withPpg'], 2)} points per match in {pt['nWith']} matches with {n} and {fmt(pt['withoutPpg'], 2)} in {pt['nWithout']} without. The adjusted regression coefficient is {sgn(pt['adj'], 2)} in xG Difference."))
        if r["gap"] is not None:
            names = ", ".join(self.sur(x["p"]) for x in r["cover"][:2]) + (f" and {len(r['cover']) - 2} more" if len(r["cover"]) > 2 else "")
            pts.append(dict(k="ris", t=f"Rates {fmt(abs(r['gap']))} points {'above' if r['gap'] >= 0 else 'below'} the club's other options in the role ({names}) on individual performance."))
        co = self.cohort(r["pos"])
        if r.get("rank") == 1 and len(co) > 1:
            two, d = co[1], r["cpis"] - co[1]["cpis"]
            lim.append(f"Only {fmt(d, 1)} points ahead of {two['p']['name']}, close enough that a different season sample could reverse it." if d < 5 else f"{fmt(d, 1)} points ahead of {two['p']['name']}.")
        iv = self.interval(r)
        if iv:
            lim.append(f"{'Demonstration on synthetic matches: replaying' if self.demo else 'Replaying'} the season with resampled matches puts the score between {fmt(iv['lo'])} and {fmt(iv['hi'])} in 80% of runs."
                       + (" The headline score sits at the top of that range, so some slippage should be expected." if r["cpis"] >= iv["hi"] - 2 else ""))
        for x in [x for x in self.evidence(r)["checks"] if not x["ok"]][:2]:
            lim.append(f"{x['t']}. The evidence check asks for {x['need']}.")
        lim.append("The estimate is an association in one season, not proof of what would happen if the player left.")
        if r["pos"] == "GK":
            lim.insert(0, "A goalkeeper's share of team saves mostly reflects minutes played, so team contribution says less here than in outfield roles.")
        cand = [("ips", r["ips"]), ("tcs", None if r["pos"] == "GK" else r["tcs"]), ("part", r["parts"]["participation"]["pct"]), ("gap", r["parts"]["gap"]["pct"])]
        cand = [x for x in cand if num(x[1])]
        best = max(cand, key=lambda x: x[1])[0] if cand else None
        tn = r["t"]["name"]
        if num(r["cpis"]) and r["cpis"] < 50:
            head = {"ips": "Good individual output, modest estimated team impact", "tcs": f"Busy within {tn}, but the rest of the evidence is quieter",
                    "part": "The side does better with them, but their share of the work is modest", "gap": "Better than the cover, close to average for the league"}.get(best, "Close to average for the role")
        else:
            head = (p.get("explanation") or {}).get("headline") or {
                "ips": "Among the league's best in the role, and the club gets the benefit", "tcs": f"Carries far more of {tn}'s work than the role usually does",
                "part": f"{tn} look like a different side without them", "gap": "The drop to the next option is the story"}.get(best, "Solid, steady contributor")
        return dict(head=head, points=pts, limits=lim)


def median(a):
    return statistics.median(a) if a else None


def mean_or_none(a):
    a = [x for x in a if x is not None]
    return sum(a) / len(a) if a else None
