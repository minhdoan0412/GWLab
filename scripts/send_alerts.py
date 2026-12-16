"""Email Premium users when players in their squad or watchlist change price today.

Runs in the GitHub Action after build_data.py. It does nothing unless these repository
secrets are set: SUPABASE_URL, SUPABASE_SERVICE_KEY, RESEND_API_KEY and ALERT_FROM
(for example "GWLab <alerts@yourdomain.com>", on a domain verified in Resend).
Each user gets at most one email per day. Standard library only.
"""
import datetime as dt
import html
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SB = (os.environ.get("SUPABASE_URL") or "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_KEY") or ""
RESEND = os.environ.get("RESEND_API_KEY") or ""
FROM = os.environ.get("ALERT_FROM") or ""
SITE = (os.environ.get("SITE_URL") or "https://minhdoan0412.github.io/gwlab/").rstrip("/") + "/"
RESEND_URL = os.environ.get("RESEND_URL") or "https://api.resend.com/emails"

TEXT = {
    "en": {"subject": "Price changes for your FPL players", "intro": "These players in your squad or watchlist changed price today:",
           "open": "Open GWLab", "foot": "You get this because price emails are on in your GWLab account. Turn them off there any time."},
    "vi": {"subject": "Giá cầu thủ FPL của bạn đã thay đổi", "intro": "Các cầu thủ trong đội hoặc danh sách theo dõi của bạn vừa đổi giá hôm nay:",
           "open": "Mở GWLab", "foot": "Bạn nhận email này vì đã bật thông báo giá trong tài khoản GWLab. Bạn có thể tắt bất cứ lúc nào."},
}


def req(method, url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(r, timeout=30) as resp:
        raw = resp.read()
        return json.loads(raw) if raw else None


def sb(method, path, body=None):
    return req(method, f"{SB}/rest/v1/{path}", body, {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Prefer": "return=minimal"})


def parse_ts(v):
    if not v:
        return None
    return dt.datetime.fromisoformat(v.replace("Z", "+00:00"))


def main():
    if not (SB and KEY and RESEND and FROM):
        print("Price alerts: secrets not set, skipping.")
        return
    now = dt.datetime.now(dt.timezone.utc)
    today = now.date().isoformat()
    with open(os.path.join(ROOT, "data", "price_history.json"), encoding="utf-8") as f:
        history = json.load(f)
    with open(os.path.join(ROOT, "site", "data", "players.json"), encoding="utf-8") as f:
        players = {p["id"]: p for p in json.load(f)}
    changes = {int(pid): (h[-2][1], h[-1][1]) for pid, h in history.items() if len(h) >= 2 and h[-1][0] == today}
    if not changes:
        print("Price alerts: no price changes today.")
        return

    sent = 0
    offset = 0
    while True:
        rows = sb("GET", f"profiles?select=id,email,lang,team,watchlist,trial_ends_at,premium_until,last_alert"
                         f"&alerts_email=eq.true&order=id&limit=500&offset={offset}") or []
        for u in rows:
            paid, trial = parse_ts(u.get("premium_until")), parse_ts(u.get("trial_ends_at"))
            if not ((paid and paid > now) or (trial and trial > now)) or u.get("last_alert") == today or not u.get("email"):
                continue
            ids = set((u.get("team") or {}).get("squad") or []) | set(u.get("watchlist") or [])
            hits = [(players[i], *changes[i]) for i in sorted(ids) if i in changes and i in players]
            if not hits:
                continue
            tx = TEXT.get(u.get("lang"), TEXT["en"])
            items = "".join(
                f'<li><b>{html.escape(p["web"])}</b> £{old:.1f}m → £{new:.1f}m '
                f'<span style="color:{"#1b8a4c" if new > old else "#c62828"}">{"▲" if new > old else "▼"} {abs(new - old):.1f}</span></li>'
                for p, old, new in hits)
            body = (f'<div style="font-family:Arial,sans-serif;font-size:15px;color:#10201a">'
                    f'<p>{tx["intro"]}</p><ul>{items}</ul>'
                    f'<p><a href="{SITE}#prices" style="background:#ff5a3c;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:bold">{tx["open"]}</a></p>'
                    f'<p style="color:#5b6b64;font-size:12px">{tx["foot"]}</p></div>')
            try:
                req("POST", RESEND_URL, {"from": FROM, "to": [u["email"]], "subject": tx["subject"], "html": body},
                    {"Authorization": f"Bearer {RESEND}"})
                sb("PATCH", f"profiles?id=eq.{u['id']}", {"last_alert": today})
                sent += 1
            except Exception as e:  # one bad address must not stop the others
                print(f"Price alerts: failed for one user: {e}", file=sys.stderr)
        if len(rows) < 500:
            break
        offset += 500
    print(f"Price alerts: {len(changes)} price changes today, {sent} emails sent.")


if __name__ == "__main__":
    main()
