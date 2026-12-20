"""Team strength model for GWLab (a time-weighted Maher / Dixon-Coles style Poisson model).

Each team gets an attack rating A (goals it scores against an average defence) and a defence
multiplier D (1.0 = average; 1.3 = concedes 30% more than average). For a match:

    home expected goals = A_home * D_away * h * (home team's home attack form) * (away team's away defence form)
    away expected goals = A_away * D_home / h * (away team's away attack form) * (home team's home defence form)

h is the league-wide home advantage, estimated from this season and shrunk toward the long-run
Premier League value. The four "venue form" factors capture teams that are much stronger (or
weaker) at home than away, such as a side that wins most of its home games; they are shrunk
toward 1.0 so a few results can't swing them too far. Testing on this season's results showed
venue form made predictions worse (about seven home games per team is mostly noise), so it is
switched off unless VENUE_PRIOR is set; the league-wide home advantage always applies.

Ratings are fitted on every finished match, so scoring three against a strong defence counts for
more than scoring three against a weak one, and recent matches weigh more than old ones. A few
"pseudo-matches" at league-average level keep early-season ratings from swinging wildly.

Scorelines are not a plain Poisson: every match also gets an uncertain "tempo" (both teams
attack more or less than expected) and each side its own uncertainty. That widens the range of
scores, adds more high-scoring games and gives underdogs a fairer chance of an upset. The
amounts were chosen by testing on this season's real results.
"""
import math

LONG_RUN_HOME = 1.12   # home/away goal ratio of about 1.25 in recent Premier League seasons
TEMPO_SD = 0.25        # shared match-tempo uncertainty (log scale), tuned on this season's results
SIDE_SD = 0.05         # each side's own uncertainty (log scale)
VENUE_PRIOR = None     # team-specific home/away form: off (testing showed it hurt; see README)


def fit(team_ids, matches, half_life=6.0, prior_games=3.0, iters=300, venue_prior=VENUE_PRIOR):
    """matches: list of dicts {h, a, gh, ga, gw}; gh/ga are goal-like values (xG, goals or a blend).
    Returns a model dict."""
    one = {t: 1.0 for t in team_ids}
    if not matches:
        return {"A": {t: 1.35 for t in team_ids}, "D": dict(one), "h": LONG_RUN_HOME, "avg": 1.35,
                "ha": dict(one), "aa": dict(one), "hd": dict(one), "ad": dict(one)}
    last = max(m["gw"] for m in matches)
    ws = [0.5 ** ((last - m["gw"]) / half_life) for m in matches]
    tot_w = sum(ws)
    avg = sum(w * (m["gh"] + m["ga"]) for w, m in zip(ws, matches)) / (2 * tot_w)
    A = {t: avg for t in team_ids}
    D = dict(one)
    h = LONG_RUN_HOME
    for _ in range(iters):
        num = {t: prior_games * avg for t in team_ids}
        den = {t: prior_games for t in team_ids}
        for w, m in zip(ws, matches):
            num[m["h"]] += w * m["gh"]; den[m["h"]] += w * D[m["a"]] * h
            num[m["a"]] += w * m["ga"]; den[m["a"]] += w * D[m["h"]] / h
        A = {t: num[t] / den[t] for t in team_ids}
        num = {t: prior_games * avg for t in team_ids}
        den = {t: prior_games * avg for t in team_ids}
        for w, m in zip(ws, matches):
            num[m["a"]] += w * m["gh"]; den[m["a"]] += w * A[m["h"]] * h
            num[m["h"]] += w * m["ga"]; den[m["h"]] += w * A[m["a"]] / h
        D = {t: num[t] / den[t] for t in team_ids}
        mean_d = sum(D.values()) / len(D)
        D = {t: d / mean_d for t, d in D.items()}
        A = {t: a * mean_d for t, a in A.items()}
        hs = sum(w * m["gh"] for w, m in zip(ws, matches)) / max(1e-9, sum(w * A[m["h"]] * D[m["a"]] for w, m in zip(ws, matches)))
        as_ = sum(w * m["ga"] for w, m in zip(ws, matches)) / max(1e-9, sum(w * A[m["a"]] * D[m["h"]] for w, m in zip(ws, matches)))
        h_season = math.sqrt(max(0.5, min(2.0, hs / max(1e-9, as_))))
        h = math.sqrt(h_season * LONG_RUN_HOME)

    # venue form: how each team does at home and away compared with the fitted model, shrunk to 1.0
    obs = {k: {t: 0.0 for t in team_ids} for k in ("ha", "aa", "hd", "ad")}
    exp_ = {k: {t: 0.0 for t in team_ids} for k in ("ha", "aa", "hd", "ad")}
    for w, m in zip(ws, matches):
        eh, ea = A[m["h"]] * D[m["a"]] * h, A[m["a"]] * D[m["h"]] / h
        obs["ha"][m["h"]] += w * m["gh"]; exp_["ha"][m["h"]] += w * eh   # home attack
        obs["ad"][m["a"]] += w * m["gh"]; exp_["ad"][m["a"]] += w * eh   # away defence
        obs["aa"][m["a"]] += w * m["ga"]; exp_["aa"][m["a"]] += w * ea   # away attack
        obs["hd"][m["h"]] += w * m["ga"]; exp_["hd"][m["h"]] += w * ea   # home defence
    venue = {}
    if venue_prior is None:
        return {"A": A, "D": D, "h": h, "avg": avg, "ha": dict(one), "aa": dict(one), "hd": dict(one), "ad": dict(one)}
    for k in obs:
        venue[k] = {t: (obs[k][t] + venue_prior * avg) / (exp_[k][t] + venue_prior * avg) for t in team_ids}
    return {"A": A, "D": D, "h": h, "avg": avg, **venue}


def expected_goals(M, home, away):
    lam_h = M["A"][home] * M["ha"][home] * M["D"][away] * M["ad"][away] * M["h"]
    lam_a = M["A"][away] * M["aa"][away] * M["D"][home] * M["hd"][home] / M["h"]
    return max(0.2, min(4.5, lam_h)), max(0.2, min(4.5, lam_a))


# Gauss-Hermite nodes for a standard normal (5 points)
_GH = [(-2.856970, 0.011257), (-1.355626, 0.222076), (0.0, 0.533333), (1.355626, 0.222076), (2.856970, 0.011257)]


def score_grid(lam_h, lam_a, tempo_sd=TEMPO_SD, side_sd=SIDE_SD, max_goals=10):
    """Probability of every scoreline, averaging Poisson over uncertain tempo and side strength."""
    grid = [[0.0] * (max_goals + 1) for _ in range(max_goals + 1)]
    nodes_t = _GH if tempo_sd > 0 else [(0.0, 1.0)]
    nodes_s = _GH if side_sd > 0 else [(0.0, 1.0)]
    corr_t = tempo_sd ** 2 / 2
    corr_s = side_sd ** 2 / 2
    fact = [math.factorial(k) for k in range(max_goals + 1)]
    for zt, wt in nodes_t:
        for z1, w1 in nodes_s:
            mh = lam_h * math.exp(tempo_sd * zt - corr_t + side_sd * z1 - corr_s)
            ph = [math.exp(-mh) * mh ** k / fact[k] for k in range(max_goals + 1)]
            for z2, w2 in nodes_s:
                ma = lam_a * math.exp(tempo_sd * zt - corr_t + side_sd * z2 - corr_s)
                pa = [math.exp(-ma) * ma ** k / fact[k] for k in range(max_goals + 1)]
                w = wt * w1 * w2
                for i in range(max_goals + 1):
                    row = grid[i]
                    x = w * ph[i]
                    for j in range(max_goals + 1):
                        row[j] += x * pa[j]
    return grid


def outcome(lam_h, lam_a, tempo_sd=TEMPO_SD, side_sd=SIDE_SD):
    """Home win, draw, away win probabilities and the predicted score."""
    g = score_grid(lam_h, lam_a, tempo_sd, side_sd)
    hw = sum(g[i][j] for i in range(len(g)) for j in range(len(g)) if i > j)
    dr = sum(g[i][i] for i in range(len(g)))
    aw = 1.0 - hw - dr
    return hw, dr, aw, predicted_score(lam_h, lam_a, hw, aw)


def predicted_score(lam_h, lam_a, hw, aw):
    """A score that matches the likeliest result and the expected goals (rounded), so strong
    favourites get 3-0 or 3-1, open games 2-2, and tight ones 1-0."""
    r = 0 if abs(hw - aw) < 0.08 else (1 if hw > aw else -1)
    i, j = int(lam_h + 0.5), int(lam_a + 0.5)
    if r == 1 and i <= j:
        i = j + 1
    if r == -1 and j <= i:
        j = i + 1
    if r == 0:
        i = j = int((lam_h + lam_a) / 2 + 0.5)
    return i, j


def clean_sheet(lam_against, tempo_sd=TEMPO_SD, side_sd=SIDE_SD):
    """Chance of conceding nothing, with the same uncertainty as the scorelines."""
    sd = math.sqrt(tempo_sd ** 2 + side_sd ** 2)
    return sum(w * math.exp(-lam_against * math.exp(sd * z - sd * sd / 2)) for z, w in _GH)


def match_summary(lam_h, lam_a):
    """Everything the site shows for one match."""
    g = score_grid(lam_h, lam_a)
    n = len(g)
    hw = sum(g[i][j] for i in range(n) for j in range(n) if i > j)
    dr = sum(g[i][i] for i in range(n))
    aw = max(0.0, 1.0 - hw - dr)
    top = sorted(((g[i][j], i, j) for i in range(n) for j in range(n)), reverse=True)[:3]
    over = sum(g[i][j] for i in range(n) for j in range(n) if i + j >= 3)
    btts = sum(g[i][j] for i in range(1, n) for j in range(1, n))
    ps = predicted_score(lam_h, lam_a, hw, aw)
    return {"ph": round(hw, 3), "pd": round(dr, 3), "pa": round(aw, 3), "ps": list(ps),
            "top": [[i, j, round(p, 3)] for p, i, j in top], "o25": round(over, 3), "btts": round(btts, 3)}
