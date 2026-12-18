"""Team strength model for GWLab (a time-weighted Maher / Dixon-Coles style Poisson model).

Each team gets an attack rating A (goals it scores against an average defence) and a defence
multiplier D (1.0 = average; 1.3 = concedes 30% more than average). For a match:

    home expected goals = A_home * D_away * h
    away expected goals = A_away * D_home / h

h is the home advantage, estimated from this season's matches and shrunk toward the long-run
Premier League value. Ratings are fitted on every finished match, so scoring three against a
strong defence counts for more than scoring three against a weak one, and recent matches
weigh more than old ones. A few "pseudo-matches" at league-average level keep early-season
ratings from swinging wildly.
"""
import math

LONG_RUN_HOME = 1.12   # home/away goal ratio of about 1.25 in recent Premier League seasons


def fit(team_ids, matches, half_life=10.0, prior_games=3.0, iters=300):
    """matches: list of dicts {h, a, gh, ga, gw}; gh/ga are goal-like values (xG, goals or a blend).
    Returns (A, D, h, avg) where avg is the league-average goals per team per match."""
    if not matches:
        return ({t: 1.35 for t in team_ids}, {t: 1.0 for t in team_ids}, LONG_RUN_HOME, 1.35)
    last = max(m["gw"] for m in matches)
    ws = [0.5 ** ((last - m["gw"]) / half_life) for m in matches]
    tot_w = sum(ws)
    avg = sum(w * (m["gh"] + m["ga"]) for w, m in zip(ws, matches)) / (2 * tot_w)
    A = {t: avg for t in team_ids}
    D = {t: 1.0 for t in team_ids}
    h = LONG_RUN_HOME
    for _ in range(iters):
        # attack: goals scored relative to the defences faced
        num = {t: prior_games * avg for t in team_ids}
        den = {t: prior_games for t in team_ids}
        for w, m in zip(ws, matches):
            num[m["h"]] += w * m["gh"]; den[m["h"]] += w * D[m["a"]] * h
            num[m["a"]] += w * m["ga"]; den[m["a"]] += w * D[m["h"]] / h
        A = {t: num[t] / den[t] for t in team_ids}
        # defence: goals conceded relative to the attacks faced
        num = {t: prior_games * avg for t in team_ids}
        den = {t: prior_games * avg for t in team_ids}
        for w, m in zip(ws, matches):
            num[m["a"]] += w * m["gh"]; den[m["a"]] += w * A[m["h"]] * h
            num[m["h"]] += w * m["ga"]; den[m["h"]] += w * A[m["a"]] / h
        D = {t: num[t] / den[t] for t in team_ids}
        mean_d = sum(D.values()) / len(D)
        D = {t: d / mean_d for t, d in D.items()}
        A = {t: a * mean_d for t, a in A.items()}
        # home advantage, half from this season and half from the long-run value
        hs = sum(w * m["gh"] for w, m in zip(ws, matches)) / max(1e-9, sum(w * A[m["h"]] * D[m["a"]] for w, m in zip(ws, matches)))
        as_ = sum(w * m["ga"] for w, m in zip(ws, matches)) / max(1e-9, sum(w * A[m["a"]] * D[m["h"]] for w, m in zip(ws, matches)))
        h_season = math.sqrt(max(0.5, min(2.0, hs / max(1e-9, as_))))
        h = math.sqrt(h_season * LONG_RUN_HOME)
    return A, D, h, avg


def expected_goals(A, D, h, home, away):
    lam_h = A[home] * D[away] * h
    lam_a = A[away] * D[home] / h
    return max(0.25, min(4.0, lam_h)), max(0.25, min(4.0, lam_a))


def outcome(lam_h, lam_a, max_goals=10):
    """Home win, draw, away win probabilities and the most likely score."""
    def pois(k, m):
        return math.exp(-m) * m ** k / math.factorial(k)
    ph = [pois(k, lam_h) for k in range(max_goals + 1)]
    pa = [pois(k, lam_a) for k in range(max_goals + 1)]
    hw = dr = aw = 0.0
    best = (0, 0, -1.0)
    for i, x in enumerate(ph):
        for j, y in enumerate(pa):
            p = x * y
            if i > j:
                hw += p
            elif i == j:
                dr += p
            else:
                aw += p
            if p > best[2]:
                best = (i, j, p)
    return hw, dr, aw, best[:2]
