"""Build the demo roster and the web-sized pictures from the collected source folders.

Reads   app/player pictures/players.csv, app/team logos/teams.csv, clubs.json
Writes  roster.json                              clubs, players, roles and real minutes for the demo generator
        app/frontend/public/media/               one WebP per player and club, in the same team folders as the source
        app/frontend/src/model/media.json        which picture belongs to whom, so the app never asks for a missing file

Usage   python app/backend/tools/build_roster.py          (needs Pillow)
"""
import csv
import json
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps

TOOLS = Path(__file__).resolve().parent
APP = TOOLS.parents[1]
PLAYERS, LOGOS = APP / "player pictures", APP / "team logos"
MEDIA = APP / "frontend" / "public" / "media"
MANIFEST = APP / "frontend" / "src" / "model" / "media.json"
PHOTO_SIZE, LOGO_SIZE = 200, 160

# FotMob position codes, first one listed = the player's main position.
FULLBACK = {32, 38, 51, 59, 62, 68}
CENTRE_BACK = set(range(33, 38))
DEFENSIVE_MID = set(range(60, 70)) - FULLBACK
CENTRAL_MID = set(range(73, 78))  # not one of the six challenge roles, so it is filed under DM and marked 'assumed'
ATTACKING_MID = {84, 85, 86, 94, 95, 96}
FORWARD = {72, 78, 82, 83, 87, 88, 115} | set(range(103, 108))
# These codes name a line of the team, not a role.
BROAD = {1: "CB", 2: "DM", 3: "FW"}


def exact_role(code: int) -> str | None:
    if code == 11:
        return "GK"
    for role, codes in (("CB", CENTRE_BACK), ("FB", FULLBACK), ("DM", DEFENSIVE_MID), ("AM", ATTACKING_MID), ("FW", FORWARD)):
        if code in codes:
            return role
    return None


def role_of(codes: list[int]) -> tuple[str, str]:
    """Role and how we know it. 'assumed' means the source did not name one of the six roles and we picked it."""
    first = codes[0]
    if first in CENTRAL_MID:
        return "DM", "assumed"
    if role := exact_role(first):
        return role, "sourced"
    for code in codes[1:]:
        if role := exact_role(code):
            return role, "sourced"
    if first not in BROAD:
        raise ValueError(f"Unknown FotMob position code {first}")
    return BROAD[first], "sourced" if first == 3 else "assumed"


def save_square(src: Path, dst: Path, size: int, crop: bool) -> None:
    with Image.open(src) as im:
        im = im.convert("RGBA")
        if crop:  # square portraits are only resized; the few taller ones lose their lower edge, never the face
            im = ImageOps.fit(im, (size, size), Image.Resampling.LANCZOS, centering=(0.5, 0.0))
        else:  # some logos have wide transparent margins
            im = ImageOps.pad(im.crop(im.getbbox()), (size, size), Image.Resampling.LANCZOS, color=(0, 0, 0, 0))
        im.save(dst, "WEBP", quality=80)


def read(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main() -> None:
    clubs = json.loads((TOOLS / "clubs.json").read_text(encoding="utf-8"))["clubs"]
    logos = {t["team_name"]: t["logo_file"] for t in read(LOGOS / "teams.csv")}
    rows = [r for r in read(PLAYERS / "players.csv") if r["has_photo"] == "True"]
    unknown = {r["team_name"] for r in rows} ^ {c["name"] for c in clubs}
    if unknown or set(logos) != {c["name"] for c in clubs}:
        raise SystemExit(f"Club names do not match between files: {sorted(unknown)}")

    shutil.rmtree(MEDIA, ignore_errors=True)
    (MEDIA / "clubs").mkdir(parents=True)
    manifest: dict[str, dict] = {"clubs": {}, "players": {}}
    jobs: list[tuple[Path, Path, int, bool]] = []
    for club in clubs:
        (MEDIA / "players" / club["name"]).mkdir(parents=True)
        jobs.append((LOGOS / logos[club["name"]], MEDIA / "clubs" / f"{club['name']}.webp", LOGO_SIZE, False))
        manifest["clubs"][club["id"]] = club["name"]
        club["players"] = []
        for r in (r for r in rows if r["team_name"] == club["name"]):
            role, basis = role_of([int(x) for x in r["fotmob_position_ids"].split(";")])
            pid = r["fotmob_player_id"]
            source = PLAYERS / r["photo_file"]
            if source.parent.name != club["name"]:
                raise SystemExit(f"{r['photo_file']} is not in the folder of {club['name']}")
            jobs.append((source, MEDIA / "players" / club["name"] / f"{source.stem}.webp", PHOTO_SIZE, True))
            # the file name is listed only when it differs from the player's name
            manifest["players"][pid] = [r["player_name"], club["id"]] + ([source.stem] if source.stem != r["player_name"] else [])
            club["players"].append({"id": pid, "name": r["player_name"], "position": role, "roleBasis": basis,
                                    "realMinutes": int(float(r["minutes_2025_26"]))})

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda job: save_square(*job), jobs))

    roster = {"note": "Generated by build_roster.py. Real names, clubs, roles and minutes; no real performance data.", "clubs": clubs}
    (TOOLS / "roster.json").write_text(json.dumps(roster, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    size = sum(p.stat().st_size for p in MEDIA.rglob("*.webp"))
    print(f"{len(clubs)} clubs, {len(manifest['players'])} players, {size / 1e6:.1f} MB of pictures")


if __name__ == "__main__":
    main()
