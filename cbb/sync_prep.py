"""Stage the CBB board for publishing: copies the page, state and full ledger into OUT and prints one JSON line:
  notify_title, notify_text  phone push for RLM plays logged since the last run ("" when there is nothing new)
  stale                      true when the engine hasn't produced fresh prices for 6+ hours
RLM plays are marked as notified here (board/notified.json), so each is announced once (Dec 9 2026, owner's request).
Model plays stay paper: no alerts."""
import datetime as dt, json, os, pathlib, shutil, sys
from zoneinfo import ZoneInfo

ROOT = pathlib.Path(__file__).resolve().parent
B = pathlib.Path(os.environ.get("CBB_BOARD", ROOT / "board"))
ET = ZoneInfo("America/New_York")
BOOKN = {"DK": "DraftKings", "FD": "FanDuel", "MGM": "BetMGM"}


def odds_txt(o):
    return "" if o is None else (f"+{int(o)}" if o > 0 else f"{int(o)}")


def tip_txt(iso):
    t = dt.datetime.fromisoformat(iso).astimezone(ET)
    return t.strftime("%I:%M %p").lstrip("0") + " ET"


def alerts(led, rules, now, seen):
    """New open RLM entries (logged on or after the unit ladder went live) on games that haven't tipped."""
    since = rules.get("rlm_alert_from") or rules.get("rlm_ladder_from") or "9999"
    new = [e for e in led if e.get("signal") == "rlm" and e.get("status") == "open" and e["id"] not in seen
           and str(e.get("flagged", "")) >= since and dt.datetime.fromisoformat(e["kickoff"]) > now]
    lines = []
    for e in new:
        st, full = e.get("stake", 1), e.get("total_stake") or e.get("stake", 1)
        units = f"ADD {st:g}u (now {full:g}u total)" if e["id"] != e.get("base", e["id"]) else f"{st:g}u"
        mv = e.get("moved")
        moved = "?" if mv is None else f"{mv:g} pt{'' if mv == 1 else 's'}"
        lines.append(f"{units}: {e['pick']} {odds_txt(e.get('odds'))} {BOOKN.get(e.get('book'), e.get('book') or '')}\n"
                     f"   {e.get('tix')}% of bets on the other side, line moved {moved} from the opener. "
                     f"{e.get('matchup')}, tips {tip_txt(e['kickoff'])}")
    if not new:
        return new, "", ""
    big = max(e.get("total_stake") or e.get("stake", 1) for e in new)
    title = (f"CBB RLM: {len(new)} new plays (up to {big:g}u)" if len(new) > 1 else
             f"CBB RLM {big:g}u: " + "".join(c for c in new[0]["pick"] if ord(c) < 128))   # HTTP headers: ASCII only
    return new, title, "\n".join(lines)


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for f in ("index.html", "state.json", "ledger.json", "scores.json"):
        if (B / f).exists():
            shutil.copy(B / f, out / f)
    # My bets: the owner's logged bets (one file per bet, .github/workflows/mybets.yml)
    bets = sorted((json.loads(p.read_text(encoding="utf-8")) for p in (B / "mybets").glob("*.json")),
                  key=lambda b: (b.get("logged") or "", b.get("id") or 0))
    (out / "mybets.json").write_text(json.dumps(bets), encoding="utf-8")
    st = json.loads((B / "state.json").read_text()) if (B / "state.json").exists() else {}
    led = json.loads((B / "ledger.json").read_text()) if (B / "ledger.json").exists() else []
    memo_p = B / "notified.json"
    memo = json.loads(memo_p.read_text()) if memo_p.exists() else {"ids": []}
    now = dt.datetime.now(ET)
    new, title, text = alerts(led, st.get("rules") or {}, now, set(memo["ids"]))
    memo["ids"] = sorted(set(memo["ids"]) | {e["id"] for e in new})
    memo_p.write_text(json.dumps(memo))
    gen = dt.datetime.fromisoformat(st["generated_iso"]) if st.get("generated_iso") else None
    stale = gen is None or (now - gen) > dt.timedelta(hours=6)
    print(json.dumps({"generated": st.get("generated"), "stale": stale, "plays": len(st.get("plays", [])),
                      "games": len(st.get("games", [])), "new_rlm": len(new), "notify_title": title, "notify_text": text}))


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
