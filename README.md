# GWLab

A Fantasy Premier League website. Visitors can:

- **My team**: build a squad on a pitch or load their own team by FPL ID. They can make transfers within budget, set the captain and bench, and use the **Next 1 / Next 3 / Next 5** buttons to show fixtures under every player. The **Predict next GW / Predict next 5** buttons show predicted points instead. The page also has suggested transfers, Pick best XI and Bench Boost.
- **Players**: every stat from the official game (the full list in the FPL stats menu), sortable, with per-90 figures, stat sets, column picking and a side-by-side comparison of up to 4 players.
- **Fixtures & predictions**: each match at its kick-off time (in the visitor's time zone), with the most likely score. Clicking a match shows each player's predicted points with a **Buy / Consider / Avoid** verdict. There's also a fixture-difficulty ticker.
- **Prices**: risers and fallers, most bought and sold this gameweek, biggest risers this season, and each player's price history.
- **Team news**: who's ruled out, who's doubtful (with the % chance), who's suspended and who is one booking from a ban, plus your own notes.

It's a static site, so hosting is free. A GitHub Action fetches the official FPL data every 6 hours, rebuilds the predictions and redeploys the site.

## 1. Put it on GitHub

1. Create a new **public** repository on GitHub, e.g. `gameweek-lab`. Free GitHub Pages needs a public repo on a free account.
2. Upload everything in this folder to it: drag and drop on github.com, or use `git push`.
3. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Go to **Actions → Update FPL data → Run workflow**.

After 1–2 minutes the site is live at `https://YOUR-USERNAME.github.io/gameweek-lab/`. The yellow "Sample data" bar disappears once the first run has loaded the real FPL data. From then on it updates by itself every 6 hours. The 02:20 UTC run lands just after FPL's nightly price changes, so prices are tracked every day.

> The repo ships with **sample data** so the site works before the first run. Those numbers are made up. Don't share the site until the workflow has run once.

## 2. Turn on "Load my team by ID" (optional, free)

The FPL API doesn't let other websites read it from a visitor's browser, so a tiny proxy is needed.

1. Make a free account at [Cloudflare](https://dash.cloudflare.com) and go to **Workers & Pages → Create → Worker**.
2. Paste in the contents of `worker/fpl-proxy.js` and deploy.
3. Copy the worker's address, e.g. `https://fpl-proxy.yourname.workers.dev`, into `site/config.js` as `proxyUrl`, and commit.
4. Optional: in the worker's settings, set the variable `ALLOWED_ORIGIN` to your site's address so only your site can use it.

The proxy only allows the two public endpoints the site needs (a manager's team and their picks).

## 3. Add your own news notes

FPL's data has injuries, doubts and suspensions, but nothing like "played 90 minutes in the Champions League on Wednesday". Add those to `data/notes.json` and commit. They show under **Team news** at the next update:

```json
[
  {"player_id": 5, "text": "Played 90 minutes in the Champions League on Wednesday; rotation risk on Saturday.", "date": "17 Dec", "until_gw": 17}
]
```

`player_id` is the FPL id (shown in the player's URL on the FPL site; optional). Notes disappear after `until_gw`.

## 4. How the predictions work

`scripts/build_data.py` works out predicted points for every player in each of the next gameweeks, fixture by fixture:

- **Minutes**: chance of starting and playing 60+ minutes, from starts, minutes and FPL's injury/doubt flags. Injured players are assumed to recover gradually.
- **Team goals**: each side's expected goals in that fixture, from a team model fitted on every finished match this season (`scripts/team_model.py`). Each match counts 75% expected goals and 25% real goals; results are judged against the strength of the opponent; recent matches weigh more (half-life 6 gameweeks); home advantage is measured from this season.
- **Livelier scorelines**: every match also gets an uncertain "tempo" (both sides attack more or less than expected), which spreads the scores, adds more high-scoring games and gives underdogs a fairer chance of an upset. Team-specific home/away form was tested and left out: with about seven home games per team it made predictions worse.
- **Tested, not guessed**: every setting was chosen by predicting each gameweek of this season from the matches before it. The model calls results better than simple team averages (log-loss 1.035 against 1.044).
- **Match output**: win/draw/loss chances, a predicted score (the likeliest result, with the expected goals rounded), the three likeliest scores, the chance of 3+ goals and of both teams scoring.
- **Fixture difficulty for players**: a player's goals and assists scale with how many goals his team is expected to score in that match compared with its average match; clean sheets, saves and defensive points follow the opponent's attack. Recent FPL form adds 20%, scaled the same way, so every fixture gets its own number.
- **Review**: before each deadline the build saves its predictions and its best £100m squad in `data/archive/`. After the gameweek, the site compares them with real points (`scripts/review.py`).
- **Player output**: the player's expected goals and expected assists per 90, blended with a position average when he has few minutes, and scaled to how easy the fixture is.
- **Scoring**: the current FPL rules for appearance, goals by position, assists, clean sheets, goals conceded, saves, defensive contributions (10 for defenders, 12 for midfielders and forwards), bonus and yellow cards.

It's a transparent statistical model, not a chatbot. The **verdict** ranks each player against others in his position on predicted points over the next 5 gameweeks (65%) and points per £m (35%). Any player who is injured, suspended or under 75% to play is marked **Avoid**.

You can tune the constants at the top of the script.

## 5. Making money with it: read this first

- **FPL's terms.** The data belongs to the Premier League. Read the Fantasy Premier League terms (on the FPL site) before you put ads or a paywall on the site. Many fan sites use this data, but you are responsible for checking whether commercial use is allowed. Don't use Premier League or FPL logos, kits or the "Fantasy Premier League" name as your brand. The footer already says the site is independent.
- **Ads.** Google AdSense and most ad networks want your own domain and real traffic first. A custom domain costs about $10/year; set it in Settings → Pages.
- **Better path.** Grow traffic first (Reddit r/FantasyPL, X/Twitter, a weekly post on your site's picks). Then add ads or a supporter tier, e.g. Buy Me a Coffee or Ko-fi links.

## 6. Run it on your own computer

```bash
python scripts/build_data.py                     # fetch live data
cd site && python -m http.server 8000            # then open http://localhost:8000
```

To test offline with made-up data:

```bash
python tests/make_sample.py tests/snapshot_players.json tests/snapshot_fixtures.json
python scripts/build_data.py --from tests/sample_api --sample
```

## Limitations

- **Selling prices.** FPL doesn't make selling prices public, so the planner uses current prices. A manager's bank can differ slightly from what FPL shows.
- **Free transfers.** Free transfers and chips aren't loaded from FPL; visitors set their free transfers by hand.
- **Price predictions.** Price changes are tracked from the day the site starts running. The "most bought" lists show which players are under pressure to rise or fall; they're not exact price predictions.
