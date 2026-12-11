#!/usr/bin/env python3
"""Fetch public practice activity and write data/activity.json for prep.html.

Runs daily from .github/workflows/activity.yml. Standard library only.
Edit HANDLES to add or remove accounts. LeetCode is skipped while its list is empty.
"""
import json
import time
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

HANDLES = {
    "codeforces": ["RUSH_B_NO_STOP", "Spiros"],  # main practice account, contest account
    "atcoder": ["Spiro"],
    "leetcode": [],  # add your LeetCode username here to include it
}
TZ = ZoneInfo("Australia/Adelaide")
OUT = Path(__file__).resolve().parent.parent / "data" / "activity.json"
UA = {"User-Agent": "spiros-me-activity/1.0"}


def get_json(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))


def day(ts):
    return datetime.fromtimestamp(ts, TZ).strftime("%Y-%m-%d")


def codeforces(handle):
    res = get_json(f"https://codeforces.com/api/user.status?handle={handle}")
    if res.get("status") != "OK":
        raise RuntimeError(res.get("comment", "Codeforces error"))
    subs = [(s["creationTimeSeconds"], s.get("verdict") == "OK",
             f'{s["problem"].get("contestId")}{s["problem"].get("index")}') for s in res["result"]]
    return subs


def atcoder(handle):
    subs, since = [], 0
    while True:  # the API returns at most 500 submissions per call
        page = get_json("https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions"
                        f"?user={handle}&from_second={since}")
        subs += [(s["epoch_second"], s["result"] == "AC", s["problem_id"]) for s in page]
        if len(page) < 500:
            return subs
        since = page[-1]["epoch_second"] + 1
        time.sleep(1.1)


def leetcode(handle):
    q = {"query": "query($u:String!){matchedUser(username:$u){userCalendar{submissionCalendar}}}",
         "variables": {"u": handle}}
    res = get_json("https://leetcode.com/graphql", json.dumps(q).encode(),
                   {"Content-Type": "application/json", "Referer": "https://leetcode.com"})
    cal = json.loads(res["data"]["matchedUser"]["userCalendar"]["submissionCalendar"])
    # calendar gives counts per UTC day only; spread them as one entry per submission
    return [(int(ts), False, None) for ts, n in cal.items() for _ in range(n)]


FETCHERS = {"codeforces": ("cf", codeforces), "atcoder": ("ac", atcoder), "leetcode": ("lc", leetcode)}


def main():
    old = json.loads(OUT.read_text()) if OUT.exists() else {}
    days = defaultdict(lambda: defaultdict(int))
    solved, errors = {}, []
    for site, handles in HANDLES.items():
        key, fetch = FETCHERS[site]
        uniq = set()
        for h in handles:
            try:
                for ts, ok, pid in fetch(h):
                    days[day(ts)][key] += 1
                    if ok and pid:
                        uniq.add(pid)
            except Exception as e:  # keep yesterday's numbers for this site rather than wiping them
                errors.append(f"{site}/{h}: {e}")
                for d, counts in old.get("days", {}).items():
                    if key in counts:
                        days[d][key] = counts[key]
            time.sleep(2.1)  # Codeforces allows one call per 2 seconds
        if handles:
            solved[key] = len(uniq) if uniq or key != "lc" else None
    data = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "timezone": "Australia/Adelaide",
        "handles": HANDLES,
        "solved": solved,
        "errors": errors,
        "days": {d: dict(sorted(c.items())) for d, c in sorted(days.items())},
    }
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1) + "\n")
    print(f"{len(data['days'])} active days, solved {solved}, errors {errors}")


if __name__ == "__main__":
    main()
