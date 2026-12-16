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

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "data")
STATE = os.path.join(ROOT, "data")
API = "https://fantasy.premierleague.com/api/"
UA = "Mozilla/5.0 (compatible; GameweekLab data builder)"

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


def fetch(path, retries=4):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(API + path, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # network hiccups: back off and retry
            last = e
            time.sleep(3 * (i + 1))
    raise SystemExit(f"Could not fetch {path}: {last}")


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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="src", help="read API dumps from this directory instead of the network")
    ap.add_argument("--sample", action="store_true", help="label the output as sample data")
    args = ap.parse_args()

    if args.src:
        boot = load_json(os.path.join(args.src, "bootstrap-static.json"), None)
        fixtures = load_json(os.path.join(args.src, "fixtures.json"), None)
        if boot is None or fixtures is None:
            raise SystemExit("Missing bootstrap-static.json or fixtures.json in " + args.src)
    else:
        boot = fetch("bootstrap-static/")
        fixtures = fetch("fixtures/")

    now = dt.datetime.now(dt.timezone.utc)
    events = boot["events"]
    nxt = next((e for e in events if e.get("is_next")), None)
    cur = next((e for e in events if e.get("is_current")), None)
    next_gw = nxt["id"] if nxt else (cur["id"] + 1 if cur else 1)
    last_gw = max(e["id"] for e in events)

    # ---- teams ----
    teams = {}
    for t in boot["teams"]:
        teams[t["id"]] = {
            "id": t["id"], "name": t["name"], "short": t["short_name"],
            "ah": t["strength_attack_home"], "aa": t["strength_attack_away"],
            "dh": t["strength_defence_home"], "da": t["strength_defence_away"],
        }
    mean_att = sum((t["ah"] + t["aa"]) / 2 for t in teams.values()) / len(teams)
    mean_def = sum((t["dh"] + t["da"]) / 2 for t in teams.values()) / len(teams)

    def exp_goals(team_id, opp_id, home):
        """Expected goals for team_id against opp_id, from FPL's strength ratings."""
        t, o = teams[team_id], teams[opp_id]
        att = t["ah"] if home else t["aa"]
        dfn = o["da"] if home else o["dh"]
        lam = LEAGUE_GOALS * (att / mean_att) ** 2.2 * (mean_def / dfn) ** 2.2 * (1.08 if home else 0.93)
        return max(0.3, min(3.8, lam))

    # games each team has played (for start rates)
    played = {tid: 0 for tid in teams}
    for f in fixtures:
        if f.get("finished") or f.get("finished_provisional"):
            played[f["team_h"]] += 1
            played[f["team_a"]] += 1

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
            "csh": round(math.exp(-lam_a), 3), "csa": round(math.exp(-lam_h), 3),
        }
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

        status = p["status"]
        chance = p["chance"]
        if chance is None:
            avail_next = 1.0 if status == "a" else (0.0 if status in ("i", "s", "u", "n") else 0.5)
        else:
            avail_next = chance / 100.0
        if status == "u":
            avail_next = 0.0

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
                p_start = avail * start_rate
                p60 = p_start * min(1.0, mins_per_start / 80.0) if starts else 0.0
                p_any = min(1.0, avail * min(1.0, start_rate + 0.15)) if mins else avail * 0.2
                exp90 = max(0.0, p_start * min(mins_per_start, 90) / 90.0 + (p_any - p_start) * 0.25)
                factor = lam_for / LEAGUE_GOALS
                pts = 2 * p60 + 1 * max(0.0, p_any - p60)
                pts += xg90 * exp90 * factor * GOAL_PTS[pos]
                pts += xa90 * exp90 * factor * 3
                cs = math.exp(-lam_against)
                pts += p60 * cs * CS_PTS[pos]
                if pos in ("GK", "DEF"):
                    pts -= p60 * (lam_against * 0.45)
                if pos == "GK":
                    pts += sv90 * exp90 * (lam_against / LEAGUE_GOALS) / 3.0
                if pos in DEFCON_THRESHOLD and dc90 > 0:
                    pts += 2 * p60 * poisson_tail(DEFCON_THRESHOLD[pos], dc90)
                pts += bon90 * exp90 * (0.7 + 0.3 * factor)
                pts -= yc90 * exp90
                pts = max(0.0, pts)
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
        elif p["status"] in ("i", "u", "n") and p["news"]:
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
