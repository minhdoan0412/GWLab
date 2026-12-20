"""Prediction archive and last-gameweek review for GWLab.

Before each deadline the data build saves what GWLab predicted for the coming gameweek
(data/archive/gwN.json): every player's predicted points, every match's expected goals, and the
best 15-man squad the model could pick within £100m. After the gameweek it compares those
predictions with what really happened and writes site/data/review.json for the site.
"""
import json
import math
import os

QUOTA = {"GK": 2, "DEF": 5, "MID": 5, "FWD": 3}
XI_MIN = {"GK": 1, "DEF": 3, "MID": 2, "FWD": 1}
XI_MAX = {"GK": 1, "DEF": 5, "MID": 5, "FWD": 3}


def best_xi(squad, val, pos):
    """Highest-scoring legal starting XI (and bench in order) from a squad, by the values in val."""
    s = sorted(squad, key=lambda i: -val.get(i, 0.0))
    xi = []
    for p_, n in XI_MIN.items():
        xi += [i for i in s if pos[i] == p_][:n]
    count = {p_: sum(1 for i in xi if pos[i] == p_) for p_ in XI_MAX}
    for i in s:
        if len(xi) == 11:
            break
        if i not in xi and pos[i] != "GK" and count[pos[i]] < XI_MAX[pos[i]]:
            xi.append(i)
            count[pos[i]] += 1
    bench = [i for i in s if i not in xi]
    bench.sort(key=lambda i: (pos[i] != "GK", -val.get(i, 0.0)))   # backup keeper first, as in FPL
    return xi, bench


def squad_value(squad, val, pos):
    xi, bench = best_xi(squad, val, pos)
    return sum(val.get(i, 0.0) for i in xi) + max(val.get(i, 0.0) for i in xi) + 0.05 * sum(val.get(i, 0.0) for i in bench)


def best_squad(players, val, budget=100.0):
    """The 15-man squad with the most predicted points (best XI + captain), within budget and the
    3-per-club rule. Greedy start, then single swaps until nothing improves."""
    pos = {p["id"]: p["pos"] for p in players}
    price = {p["id"]: p["price"] for p in players}
    team = {p["id"]: p["team"] for p in players}
    pool = {p_: sorted([p["id"] for p in players if p["pos"] == p_ and p.get("status") != "u"],
                       key=lambda i: -val.get(i, 0.0))[:45] for p_ in QUOTA}
    cheapest = {p_: sorted(price[i] for i in pool[p_]) for p_ in QUOTA}
    squad, spent = [], 0.0
    need = dict(QUOTA)
    order = sorted((i for p_ in QUOTA for i in pool[p_]), key=lambda i: -val.get(i, 0.0))
    for i in order:
        p_ = pos[i]
        if need[p_] == 0 or sum(1 for j in squad if team[j] == team[i]) >= 3:
            continue
        need[p_] -= 1
        reserve = sum(sum(cheapest[q][:need[q]]) for q in QUOTA)
        if spent + price[i] + reserve <= budget + 1e-9:
            squad.append(i)
            spent += price[i]
        else:
            need[p_] += 1
        if len(squad) == 15:
            break
    for q in QUOTA:   # fill any gaps with the cheapest legal players
        for i in sorted(pool[q], key=lambda i: price[i]):
            if sum(1 for j in squad if pos[j] == q) >= QUOTA[q]:
                break
            if i not in squad and sum(1 for j in squad if team[j] == team[i]) < 3:
                squad.append(i)
                spent += price[i]
    best = squad_value(squad, val, pos)
    improved = True
    while improved:
        improved = False
        for out in list(squad):
            for inn in pool[pos[out]]:
                if inn in squad:
                    continue
                if spent - price[out] + price[inn] > budget + 1e-9:
                    continue
                if team[inn] != team[out] and sum(1 for j in squad if team[j] == team[inn]) >= 3:
                    continue
                trial = [inn if j == out else j for j in squad]
                v = squad_value(trial, val, pos)
                if v > best + 1e-6:
                    squad, best, spent = trial, v, spent - price[out] + price[inn]
                    improved = True
                    break
            if improved:
                break
    xi, bench = best_xi(squad, val, pos)
    xi_sorted = sorted(xi, key=lambda i: -val.get(i, 0.0))
    return {"squad": squad, "xi": xi, "bench": bench, "cap": xi_sorted[0], "vc": xi_sorted[1],
            "pred": round(sum(val.get(i, 0.0) for i in xi) + val.get(xi_sorted[0], 0.0), 1),
            "cost": round(spent, 1)}


def write_archive(state_dir, gw, players, fixtures, made, kind="live"):
    val = {p["id"]: float((p.get("xp") or {}).get(str(gw), (p.get("xp") or {}).get(gw, 0.0)) or 0.0) for p in players}
    arc = {
        "gw": gw, "made": made, "kind": kind,
        "pred": {str(i): round(v, 2) for i, v in val.items() if v > 0.05},
        "fx": {str(f["id"]): {k: f.get(k) for k in ("h", "a", "xh", "xa", "ph", "pd", "pa", "ps")}
               for f in fixtures if f.get("gw") == gw},
        "best": best_squad(players, val),
        "pos": {str(p["id"]): p["pos"] for p in players},
    }
    os.makedirs(os.path.join(state_dir, "archive"), exist_ok=True)
    with open(os.path.join(state_dir, "archive", f"gw{gw}.json"), "w", encoding="utf-8") as f:
        json.dump(arc, f, separators=(",", ":"))
    return arc


def team_score(xi, bench, cap, vc, pts, mins, pos):
    """Points for a team as FPL scores it: automatic substitutes from the bench in order (keeping a
    legal formation), captain doubled, vice-captain if the captain didn't play."""
    played = lambda i: mins.get(i, 0) > 0
    team = list(xi)
    for out in [i for i in xi if not played(i)]:
        for b in bench:
            if b in team or not played(b):
                continue
            if (pos[out] == "GK") != (pos[b] == "GK"):
                continue
            trial = [b if j == out else j for j in team]
            cnt = {p_: sum(1 for j in trial if pos[j] == p_) for p_ in XI_MIN}
            if all(cnt[p_] >= XI_MIN[p_] for p_ in XI_MIN):
                team = trial
                break
    total = sum(pts.get(i, 0) for i in team)
    c = cap if played(cap) else (vc if played(vc) else None)
    if c is not None:
        total += pts.get(c, 0)
    return total, team, c


def build_review(state_dir, gw, pts, mins, event, teams, fixtures_raw):
    """Compare the archived predictions for gw with real points; returns the review dict or None."""
    path = os.path.join(state_dir, "archive", f"gw{gw}.json")
    if not os.path.exists(path) or not pts:
        return None
    with open(path, encoding="utf-8") as f:
        arc = json.load(f)
    pred = {int(k): v for k, v in arc["pred"].items()}
    pos = {int(k): v for k, v in arc["pos"].items()}
    best = arc["best"]
    b_total, b_team, b_cap = team_score(best["xi"], best["bench"], best["cap"], best["vc"], pts, mins, pos)
    dream_xi, _ = best_xi([i for i in pts if i in pos], {i: float(v) for i, v in pts.items()}, pos)
    pairs = [(pred.get(i, 0.0), pts[i]) for i in pts if mins.get(i, 0) > 0]
    mae = sum(abs(a - b) for a, b in pairs) / max(1, len(pairs))
    if len(pairs) > 2:
        ma = sum(a for a, _ in pairs) / len(pairs)
        mb = sum(b for _, b in pairs) / len(pairs)
        cov = sum((a - ma) * (b - mb) for a, b in pairs)
        sa = math.sqrt(sum((a - ma) ** 2 for a, _ in pairs))
        sb = math.sqrt(sum((b - mb) ** 2 for _, b in pairs))
        corr = cov / (sa * sb) if sa and sb else 0.0
    else:
        corr = 0.0
    results = {f["id"]: f for f in fixtures_raw if f.get("event") == gw and f.get("finished")}
    matches, right, exact = [], 0, 0
    for fid, p in arc["fx"].items():
        f = results.get(int(fid))
        if not f:
            continue
        hs, as_ = f["team_h_score"], f["team_a_score"]
        ph, pd_, pa = p.get("ph"), p.get("pd"), p.get("pa")
        if ph is None:   # older archives saved expected goals only
            from team_model import match_summary
            m = match_summary(p["xh"], p["xa"])
            ph, pd_, pa, ps = m["ph"], m["pd"], m["pa"], m["ps"]
        else:
            ps = p.get("ps")
        call = 0 if abs(ph - pa) < 0.08 else (1 if ph > pa else -1)
        real = (hs > as_) - (hs < as_)
        right += call == real
        exact += list(ps) == [hs, as_]
        matches.append({"id": int(fid), "h": p["h"], "a": p["a"], "xh": p["xh"], "xa": p["xa"],
                        "ps": list(ps), "hs": hs, "as": as_, "ok": call == real})
    rows = [[i, round(pred.get(i, 0.0), 1), pts[i], mins.get(i, 0)] for i in pts if pred.get(i, 0.0) > 0.05 or pts[i] != 0]
    return {
        "gw": gw, "kind": arc.get("kind", "live"), "made": arc.get("made"),
        "avg": (event or {}).get("average_entry_score"), "high": (event or {}).get("highest_score"),
        "best": {"squad": best["squad"], "xi": best["xi"], "bench": best["bench"], "cap": best["cap"], "vc": best["vc"],
                 "pred": best["pred"], "pts": b_total, "played": b_team, "capPlayed": b_cap, "cost": best.get("cost")},
        "dream": {"xi": dream_xi, "pts": sum(pts.get(i, 0) for i in dream_xi)},
        "acc": {"mae": round(mae, 2), "corr": round(corr, 2), "n": len(pairs),
                "right": right, "exact": exact, "matches": len(matches)},
        "matches": matches,
        "players": rows,
    }
