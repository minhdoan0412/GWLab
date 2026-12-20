#!/usr/bin/env python3
"""Build the site's data files from the official FPL API.

Usage:
  python scripts/build_data.py                 # fetch live data from the FPL API
  python scripts/build_data.py --from DIR      # read bootstrap-static.json and fixtures.json from DIR
  python scripts/build_data.py --sample        # mark the output as sample data (for local testing)

Writes into site/data/:
  meta.json        gameweeks, deadline, build time
  teams.json       clubs with strengths
  players.json     every player with all FPL stats + projections + rating
  fixtures.json    every fixture with kickoff time and predicted score
  news.json        injuries, doubts, suspensions, one-yellow-from-a-ban, manual notes
  prices.json      today's risers/fallers, price history per player

Keeps data/price_history.json (committed to the repo) so price changes are tracked over time.
Only the Python standard library is used.
"""
import argparse
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import team_model  # noqa: E402
import review  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "data")
STATE = os.path.join(ROOT, "data")
API = "https://fantasy.premierleague.com/api/"
HEADERS = {
    # FPL refuses requests that don't look like a normal browser.
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-GB,en;q=0.9",
    "Referer": "https://fantasy.premierleague.com/",
    "Origin": "https://fantasy.premierleague.com",
}
# Backup copy of bootstrap-static, refreshed 4 times a day by a public GitHub project.
CACHE_LIST = "https://api.github.com/repos/randdalf/fplcache/contents/cache/{y}/{m}/{d}"

POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}
GOAL_PTS = {"GK": 10, "DEF": 6, "MID": 5, "FWD": 4}
CS_PTS = {"GK": 4, "DEF": 4, "MID": 1, "FWD": 0}
DEFCON_THRESHOLD = {"DEF": 10, "MID": 12, "FWD": 12}  # 2 points when reached; GK not eligible
PRIOR_XG90 = {"GK": 0.0, "DEF": 0.04, "MID": 0.15, "FWD": 0.33}
PRIOR_XA90 = {"GK": 0.01, "DEF": 0.05, "MID": 0.12, "FWD": 0.10}
LEAGUE_GOALS = 1.4  # average goals per team per match
# Yellow-card ban thresholds (Premier League): 5 before the GW19 cut-off, 10 before GW32, 15 any time.
BAN_RULES = [(5, 19), (10, 32), (15, 39)]

# Stat fields copied from the API (name in API -> short key in our JSON).
STAT_FIELDS = {
    "total_points": "tp", "event_points": "gwp", "minutes": "min", "goals_scored": "g", "assists": "a",
    "clean_sheets": "cs", "goals_conceded": "gc", "own_goals": "og", "penalties_saved": "ps",
    "penalties_missed": "pm", "yellow_cards": "yc", "red_cards": "rc", "saves": "sv", "bonus": "bon",
    "bps": "bps", "influence": "inf", "creativity": "cre", "threat": "thr", "ict_index": "ict",
    "form": "form", "dreamteam_count": "dt", "value_form": "vf", "value_season": "vs",
    "points_per_game": "ppg", "transfers_in": "tin", "transfers_out": "tout",
    "transfers_in_event": "tin_gw", "transfers_out_event": "tout_gw", "cost_change_start": "cc_start",
    "cost_change_event": "cc_gw", "expected_goals": "xg", "expected_assists": "xa",
    "expected_goal_involvements": "xgi", "expected_goals_conceded": "xgc", "starts": "starts",
    "tackles": "tkl", "clearances_blocks_interceptions": "cbi", "recoveries": "rec",
    "defensive_contribution": "dc", "selected_by_percent": "sel",
}


def num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def get(url, headers, retries=4, raw=False):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
                return body if raw else json.loads(body)
        except Exception as e:  # network hiccups: back off and retry
            last = e
            print(f"  attempt {i + 1} for {url} failed: {e}")
            time.sleep(3 * (i + 1))
    print(f"Could not fetch {url}: {last}")
    return None


def fetch(path):
    return get(API + path, HEADERS)


def fetch_recent(elements, finished_gw, n=None, workers=6):
    """Each regular player's match history this season (minutes, starts, xG, xA, per fixture).
    Returns {} if FPL refuses; the model then falls back to season totals."""
    from concurrent.futures import ThreadPoolExecutor
    ids = [e["id"] for e in elements if num(e.get("minutes")) >= 90 and e.get("element_type") in POS]
    out = {}

    def one(pid):
        d = get(API + f"element-summary/{pid}/", HEADERS, retries=2)
        if not d:
            return pid, None
        rows = [h for h in d.get("history", []) if h.get("round", 0) <= finished_gw]
        rows.sort(key=lambda h: (h.get("round", 0), h.get("kickoff_time") or ""))
        return pid, rows if n is None else rows[-n:]

    with ThreadPoolExecutor(max_workers=workers) as ex:
        for pid, rows in ex.map(one, ids):
            if rows is not None:
                out[pid] = rows
    print(f"Recent form loaded for {len(out)} of {len(ids)} players")
    return out


def fetch_cached_bootstrap():
    """Latest bootstrap-static from the public fplcache repository (today or the 3 days before)."""
    import lzma
    gh = {"User-Agent": "GameweekLab", "Accept": "application/vnd.github+json"}
    if os.environ.get("GITHUB_TOKEN"):
        gh["Authorization"] = "Bearer " + os.environ["GITHUB_TOKEN"]
    day = dt.datetime.now(dt.timezone.utc).date()
    for back in range(4):
        d = day - dt.timedelta(days=back)
        listing = get(CACHE_LIST.format(y=d.year, m=d.month, d=d.day), gh, retries=2)
        files = sorted((f for f in (listing or []) if f.get("name", "").endswith(".json.xz")), key=lambda f: f["name"])
        if files:
            blob = get(files[-1]["download_url"], {"User-Agent": "GameweekLab"}, raw=True)
            if blob:
                print(f"Using cached FPL data from {d} {files[-1]['name']}")
                return json.loads(lzma.decompress(blob))
    return None


def load_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json(name, obj):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def poisson_tail(k, mu):
    """P(X >= k) for X ~ Poisson(mu)."""
    if mu <= 0:
        return 0.0
    p, term = 0.0, math.exp(-mu)
    for i in range(k):
        p += term
        term *= mu / (i + 1)
    return max(0.0, 1.0 - p)


def live_points(gw, boot, args):
    """Real FPL points and minutes for every player in a finished gameweek."""
    try:
        if args.src:
            path = os.path.join(args.src, f"event_{gw}_live.json")
            live = load_json(path, None)
            if live is None:
                raise FileNotFoundError(path)
        else:
            live = fetch(f"event/{gw}/live/")
        pts = {e["id"]: int(e["stats"]["total_points"]) for e in live["elements"]}
        mins = {e["id"]: int(e["stats"]["minutes"]) for e in live["elements"]}
        return pts, mins
    except Exception as exc:  # noqa: BLE001
        print(f"Live points for GW{gw} unavailable: {exc}")
        return {}, {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="src", help="read API dumps from this directory instead of the network")
    ap.add_argument("--sample", action="store_true", help="label the output as sample data")
    ap.add_argument("--match-xg", help="(testing) JSON of {fixture id: {team id: xG}} to use with --from")
    ap.add_argument("--as-of", help="(backfill) pretend the build runs at this ISO time, so it archives that gameweek")
    ap.add_argument("--archive-kind", default="live", help="(backfill) label for the archive: live or replay")
    args = ap.parse_args()

    if args.src:
        boot = load_json(os.path.join(args.src, "bootstrap-static.json"), None)
        fixtures = load_json(os.path.join(args.src, "fixtures.json"), None)
        if boot is None or fixtures is None:
            raise SystemExit("Missing bootstrap-static.json or fixtures.json in " + args.src)
    else:
        boot = fetch("bootstrap-static/")
        if boot is None:
            print("The FPL API refused or timed out. Trying the public backup copy...")
            boot = fetch_cached_bootstrap()
        fixtures = fetch("fixtures/")
        saved_fx = os.path.join(OUT, "fixtures_raw.json")
        if fixtures is None:
            fixtures = load_json(saved_fx, None)
            if fixtures is not None:
                print("Using the fixture list saved on the last successful run.")
        else:
            os.makedirs(OUT, exist_ok=True)
            with open(saved_fx, "w", encoding="utf-8") as f:
                json.dump(fixtures, f, separators=(",", ":"))
        if boot is None or fixtures is None:
            old = load_json(os.path.join(OUT, "meta.json"), {})
            if old and not old.get("sample"):
                print("WARNING: no new FPL data this time. Keeping the data from " + str(old.get("built")) + ".")
                return 0
            raise SystemExit("ERROR: could not get FPL data (players: %s, fixtures: %s) and there is no earlier real data to keep."
                             % ("ok" if boot else "failed", "ok" if fixtures else "failed"))

    now = dt.datetime.now(dt.timezone.utc)
    events = boot["events"]
    finished_gw = max([e["id"] for e in events if e.get("finished")] or [0])
    recent = {} if args.src else fetch_recent(boot["elements"], finished_gw)
    nxt = next((e for e in events if e.get("is_next")), None)
    cur = next((e for e in events if e.get("is_current")), None)
    next_gw = nxt["id"] if nxt else (cur["id"] + 1 if cur else 1)
    last_gw = max(e["id"] for e in events)

    # ---- teams ----
    teams = {}
    for t in boot["teams"]:
        teams[t["id"]] = {
            "id": t["id"], "name": t["name"], "short": t["short_name"],
            "so_h": t.get("strength_overall_home") or 3, "so_a": t.get("strength_overall_away") or 3,
        }
    # games each team has played (for start rates and team ratings)
    played = {tid: 0 for tid in teams}
    for f in fixtures:
        if f.get("finished") or f.get("finished_provisional"):
            played[f["team_h"]] += 1
            played[f["team_a"]] += 1

    finished_gws = sum(1 for e in events if e.get("finished"))
    for tid in played:
        if played[tid] == 0:
            played[tid] = finished_gws

    # ---- team ratings: a time-weighted Poisson model fitted on every finished match ----
    # Each match counts as a blend of expected goals (from players' match histories) and real goals,
    # judged against the strength of the opponent. See scripts/team_model.py.
    elem_team = {e["id"]: e["team"] for e in boot["elements"]}
    fx_xg = {}  # fixture id -> {team id: xG}
    for pid, rows in recent.items():
        for r in rows:
            fid = r.get("fixture")
            if fid is None:
                continue
            d = fx_xg.setdefault(fid, {})
            d[elem_team.get(pid)] = d.get(elem_team.get(pid), 0.0) + num(r.get("expected_goals"))
    if args.match_xg:
        fx_xg = {int(k): {int(t): x for t, x in v.items()} for k, v in load_json(args.match_xg, {}).items()}
    matches, with_xg = [], 0
    for f in fixtures:
        if not (f.get("finished") or f.get("finished_provisional")) or f.get("team_h_score") is None:
            continue
        h, a = f["team_h"], f["team_a"]
        gh, ga = float(f["team_h_score"]), float(f["team_a_score"])
        xg = fx_xg.get(f["id"], {})
        if h in xg and a in xg and xg[h] + xg[a] > 0.3:
            gh, ga = 0.75 * xg[h] + 0.25 * gh, 0.75 * xg[a] + 0.25 * ga
            with_xg += 1
        matches.append({"h": h, "a": a, "gh": gh, "ga": ga, "gw": f.get("event") or 0})
    TM = team_model.fit(list(teams), matches, prior_games=3.0 if with_xg >= len(matches) * 0.5 else 5.0)
    avg_goals = TM["avg"]
    print(f"Team model: {len(matches)} matches ({with_xg} with expected goals), home advantage x{TM['h'] ** 2:.2f}, "
          f"average {avg_goals:.2f} goals per team")
    for tid, t in teams.items():
        t["att"] = round(TM["A"][tid], 3)                    # goals scored against an average defence
        t["def"] = round(TM["D"][tid] * avg_goals, 3)       # goals conceded against an average attack
    LEAGUE = avg_goals

    def exp_goals(team_id, opp_id, home):
        """Expected goals for team_id against opp_id, with home advantage."""
        lh, la = team_model.expected_goals(TM, team_id, opp_id) if home else \
            team_model.expected_goals(TM, opp_id, team_id)[::-1]
        return lh

    # ---- upcoming fixtures per team, per gameweek ----
    horizon = list(range(next_gw, min(last_gw, next_gw + 7) + 1))
    team_fx = {tid: {gw: [] for gw in horizon} for tid in teams}
    fx_out = []
    for f in sorted(fixtures, key=lambda f: (f.get("event") or 99, f.get("kickoff_time") or "")):
        h, a, ev = f["team_h"], f["team_a"], f.get("event")
        lam_h, lam_a = exp_goals(h, a, True), exp_goals(a, h, False)
        rec = {
            "id": f["id"], "gw": ev, "ko": f.get("kickoff_time"), "h": h, "a": a,
            "hd": f.get("team_h_difficulty"), "ad": f.get("team_a_difficulty"),
            "fin": bool(f.get("finished")), "st": bool(f.get("started")),
            "hs": f.get("team_h_score"), "as": f.get("team_a_score"),
            "xh": round(lam_h, 2), "xa": round(lam_a, 2),
            "csh": round(team_model.clean_sheet(lam_a), 3), "csa": round(team_model.clean_sheet(lam_h), 3),
        }
        if not f.get("finished"):
            rec.update(team_model.match_summary(lam_h, lam_a))
        fx_out.append(rec)
        if ev in team_fx.get(h, {}):
            team_fx[h][ev].append((f["id"], a, True, lam_h, lam_a))
            team_fx[a][ev].append((f["id"], h, False, lam_a, lam_h))

    # ---- players ----
    history = load_json(os.path.join(STATE, "price_history.json"), {})
    today = now.date().isoformat()
    players = []
    for e in boot["elements"]:
        pos = POS.get(e["element_type"])
        if pos is None:  # managers or other non-player types
            continue
        pid = e["id"]
        p = {
            "id": pid, "web": e["web_name"], "name": f'{e["first_name"]} {e["second_name"]}'.strip(),
            "team": e["team"], "pos": pos, "price": e["now_cost"] / 10,
            "status": e.get("status", "a"), "news": e.get("news") or "",
            "news_at": e.get("news_added"), "chance": e.get("chance_of_playing_next_round"),
        }
        for k, short in STAT_FIELDS.items():
            v = e.get(k)
            p[short] = round(num(v), 2) if v is not None else 0
        p["cc_start"] = round(p["cc_start"] / 10, 1)
        p["cc_gw"] = round(p["cc_gw"] / 10, 1)

        # price history: append when the price changes
        h = history.setdefault(str(pid), [])
        if not h or h[-1][1] != p["price"]:
            h.append([today, p["price"]])

        # ---- projection model ----
        mins = p["min"]
        games = max(1, played.get(e["team"], 1))
        starts = p["starts"]
        start_rate = min(1.0, starts / games)
        mins_per_start = (mins / starts) if starts else 0
        w = mins / (mins + 450.0)
        nineties_played = max(mins / 90.0, 1e-6)
        xg90 = w * (p["xg"] / nineties_played) + (1 - w) * PRIOR_XG90[pos]
        xa90 = w * (p["xa"] / nineties_played) + (1 - w) * PRIOR_XA90[pos]
        bon90 = (p["bon"] / nineties_played) if mins >= 180 else 0.15
        sv90 = (p["sv"] / nineties_played) if pos == "GK" and mins >= 180 else (2.5 if pos == "GK" else 0)
        dc90 = (p["dc"] / nineties_played) if mins >= 180 else 0
        yc90 = (p["yc"] / nineties_played) if mins >= 180 else 0.12

        # recent form (last 6 gameweeks) matters more than the season average for minutes and output
        rows = (recent.get(pid) or [])[-6:]
        if len(rows) >= 3:
            r_games = len(rows)
            r_starts = sum(num(h.get("starts")) for h in rows)
            r_mins = sum(num(h.get("minutes")) for h in rows)
            r_xg = sum(num(h.get("expected_goals")) for h in rows)
            r_xa = sum(num(h.get("expected_assists")) for h in rows)
            start_rate = 0.65 * min(1.0, r_starts / r_games) + 0.35 * start_rate
            if r_starts:
                mins_per_start = 0.6 * min(95, r_mins / r_starts) + 0.4 * (mins_per_start or r_mins / r_starts)
                starts = max(starts, 1)
            rw = 0.4 * r_mins / (r_mins + 270.0)
            if r_mins > 0:
                xg90 = (1 - rw) * xg90 + rw * (r_xg / r_mins * 90)
                xa90 = (1 - rw) * xa90 + rw * (r_xa / r_mins * 90)
            p["rec"] = [[int(h.get("round", 0)), int(num(h.get("total_points"))), int(num(h.get("minutes"))),
                         h.get("opponent_team"), 1 if h.get("was_home") else 0] for h in rows]
            p["r_min"] = int(r_mins)
            p["r_starts"] = int(r_starts)
            p["r_games"] = r_games
        form = p["form"]

        status = p["status"]
        chance = p["chance"]
        if chance is None:
            avail_next = 1.0 if status == "a" else (0.0 if status in ("i", "s", "u", "n") else 0.5)
        else:
            avail_next = chance / 100.0
        if status == "u":
            avail_next = 0.0

        def fixture_points(avail, lam_for, lam_against):
            """Expected FPL points in one match, given the chance he is available and both teams' expected goals."""
            p_start = avail * start_rate
            p60 = p_start * min(1.0, mins_per_start / 80.0) if starts else 0.0
            p_any = min(1.0, avail * min(1.0, start_rate + 0.15)) if mins else avail * 0.2
            exp90 = max(0.0, p_start * min(mins_per_start, 90) / 90.0 + (p_any - p_start) * 0.25)
            factor = lam_for / tm_att                     # this attack's output vs its average match
            pts = 2 * p60 + 1 * max(0.0, p_any - p60)
            pts += xg90 * exp90 * factor * GOAL_PTS[pos]
            pts += xa90 * exp90 * factor * 3
            cs = team_model.clean_sheet(lam_against)
            pts += p60 * cs * CS_PTS[pos]
            if pos in ("GK", "DEF"):
                pts -= p60 * (lam_against * 0.45)
            if pos == "GK":
                pts += sv90 * exp90 * (lam_against / tm_def) / 3.0
            if pos in DEFCON_THRESHOLD and dc90 > 0:
                pts += 2 * p60 * poisson_tail(DEFCON_THRESHOLD[pos], dc90 * (0.85 + 0.15 * lam_against / tm_def))
            pts += bon90 * exp90 * (0.4 + 0.3 * factor + 0.3 * cs / team_model.clean_sheet(tm_def))
            pts -= yc90 * exp90
            return max(0.0, pts)

        tm_att = max(0.3, teams[e["team"]]["att"])        # this team's goals vs an average defence
        tm_def = max(0.3, teams[e["team"]]["def"])        # goals it concedes vs an average attack
        base_pts = fixture_points(1.0, tm_att, tm_def)    # an average, neutral-venue match

        per_gw, per_fx = {}, {}
        for i, gw in enumerate(horizon):
            # availability recovers over time for injured/doubtful players (not for unavailable/left club)
            if i == 0:
                avail = avail_next
            elif status in ("u", "n"):
                avail = 0.0
            elif status in ("i", "d"):
                avail = max(avail_next, min(1.0, 0.5 + 0.15 * i))
            elif status == "s":
                avail = 1.0
            else:
                avail = avail_next
            total = 0.0
            for (fid, opp, home, lam_for, lam_against) in team_fx[e["team"]][gw]:
                pts = fixture_points(avail, lam_for, lam_against)
                if avail > 0:
                    # recent FPL form, scaled by how this fixture compares with an average one
                    ratio = pts / max(0.05, base_pts * avail)
                    pts = 0.8 * pts + 0.2 * max(0.0, form) * avail * ratio
                total += pts
                per_fx[str(fid)] = round(pts, 2)
            per_gw[str(gw)] = round(total, 2)
        p["xp"] = per_gw                     # projected points per gameweek
        p["xpf"] = per_fx                    # projected points per fixture (for the match view)
        p["xp1"] = per_gw.get(str(next_gw), 0)
        p["xp5"] = round(sum(per_gw.get(str(g), 0) for g in horizon[:5]), 2)
        p["p60"] = round(avail_next * start_rate * (min(1.0, mins_per_start / 80.0) if starts else 0), 2)
        players.append(p)

    # ---- ratings: Buy (green) / Consider (yellow) / Avoid (red) ----
    for pos in POS.values():
        group = [p for p in players if p["pos"] == pos and p["min"] > 0]
        if not group:
            continue
        xs = sorted(p["xp5"] for p in group)
        vals = sorted(p["xp5"] / p["price"] for p in group)

        def pct(arr, v):
            lo, hi = 0, len(arr)
            while lo < hi:
                mid = (lo + hi) // 2
                if arr[mid] < v:
                    lo = mid + 1
                else:
                    hi = mid
            return lo / max(1, len(arr) - 1)

        for p in group:
            a, v = pct(xs, p["xp5"]), pct(vals, p["xp5"] / p["price"])
            score = 0.65 * a + 0.35 * v
            p["score"] = round(score, 3)
    for p in players:
        score = p.get("score", 0)
        flagged = p["status"] in ("i", "s", "u", "n") or (p["chance"] is not None and p["chance"] < 75)
        if flagged or score < 0.6:
            p["rate"] = "avoid" if (flagged or score < 0.45) else "consider"
        else:
            p["rate"] = "buy" if score >= 0.88 else "consider"

    # ---- news ----
    news = {"injured": [], "doubtful": [], "suspended": [], "one_from_ban": [], "notes": []}
    ban_threshold, ban_until = next(((n, gw) for n, gw in BAN_RULES if next_gw <= gw), (None, None))
    for p in players:
        item = {"id": p["id"], "web": p["web"], "team": p["team"], "pos": p["pos"], "news": p["news"],
                "chance": p["chance"], "at": p["news_at"], "sel": p["sel"]}
        if p["status"] == "s":
            news["suspended"].append(item)
        elif p["status"] in ("i", "n") and p["news"] or (p["status"] == "u" and p["news"] and p["sel"] >= 1):
            news["injured"].append(item)
        elif p["status"] == "d":
            news["doubtful"].append(item)
        if ban_threshold and p["yc"] == ban_threshold - 1 and p["status"] != "s":
            news["one_from_ban"].append({**item, "yc": p["yc"], "until": ban_until})
    for k in news:
        news[k].sort(key=lambda x: -num(x.get("sel")))
    notes = load_json(os.path.join(STATE, "notes.json"), [])
    news["notes"] = [n for n in notes if not n.get("until_gw") or n["until_gw"] >= next_gw]
    news["ban_rule"] = {"threshold": ban_threshold, "until_gw": ban_until}

    # ---- prices ----
    prices = {"history": {pid: h for pid, h in history.items() if len(h) > 1}}

    meta = {
        "built": now.isoformat(timespec="seconds"), "sample": bool(args.sample),
        "next_gw": next_gw, "horizon": horizon,
        "deadline": nxt["deadline_time"] if nxt else None,
        "events": [{"id": e["id"], "deadline": e["deadline_time"], "finished": e.get("finished", False),
                    "avg": e.get("average_entry_score"), "high": e.get("highest_score")} for e in events],
    }

    # ---- prediction archive (before the deadline) and last-gameweek review (after it) ----
    if not args.sample:
        clock = dt.datetime.fromisoformat(args.as_of.replace("Z", "+00:00")) if args.as_of else now
        if nxt and clock < dt.datetime.fromisoformat(nxt["deadline_time"].replace("Z", "+00:00")):
            review.write_archive(STATE, next_gw, players, fx_out, clock.isoformat(timespec="seconds"), args.archive_kind)
            print(f"Archived GW{next_gw} predictions")
        rev = None
        for gw in sorted((e["id"] for e in events if e.get("finished")), reverse=True)[:3]:
            if not os.path.exists(os.path.join(STATE, "archive", f"gw{gw}.json")):
                continue
            pts, mins = live_points(gw, boot, args)
            rev = review.build_review(STATE, gw, pts, mins, next((e for e in events if e["id"] == gw), None), teams, fixtures)
            if rev:
                break
        if rev:
            rev["teams"] = {t["id"]: t["short"] for t in teams.values()}
            write_json("review.json", rev)
            print(f"Review for GW{rev['gw']}: model best XI {rev['best']['pts']} pts "
                  f"(predicted {rev['best']['pred']}), {rev['acc']['right']}/{rev['acc']['matches']} results right")

    write_json("meta.json", meta)
    write_json("teams.json", list(teams.values()))
    write_json("players.json", players)
    write_json("fixtures.json", fx_out)
    write_json("news.json", news)
    write_json("prices.json", prices)
    if not args.sample:
        os.makedirs(STATE, exist_ok=True)
        with open(os.path.join(STATE, "price_history.json"), "w", encoding="utf-8") as f:
            json.dump(history, f, separators=(",", ":"))
    print(f"Built data for GW{next_gw}: {len(players)} players, {len(fx_out)} fixtures, sample={args.sample}")


if __name__ == "__main__":
    sys.exit(main())
