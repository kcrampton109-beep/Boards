"""RLM data recorder (Dec 9 2026, owner's request). No free source keeps what an honest RLM test needs, so the board
records it (research/rlm2.py: past games have only the opener, the close and the ticket share at tip).

  snapshots   every run (every 30 min): each game's consensus ticket and money shares, bets counted, and the opener /
              DraftKings / FanDuel / BetMGM lines, from Action's v2 scoreboard (Action's home / away orientation).
              One JSON line per game per run in snap_<game date>.jsonl.
  histories   once per game, 2 to 60 hours after tip: every book's line history with timestamps
              (web/v2/markets/event/<id>/history; Action empties it about 3 days after a game). One line per game in
              hist_<game date>.jsonl.

Where the files live:
- data/rlm_live/ holds the last few days. It is cached every run (cbb-rlm-<season>-<run id>).
- A day moves to data/season/rlm/ (gzipped, kept with the season's daily cache) once it is 4 days old.
- The live copy is deleted only after a run starts with the season copy already restored, so a day is never in neither
  cache.
Third-party data: never committed (cbb/data is gitignored).
"""
import datetime as dt, gzip, json, pathlib, shutil, time
import requests

ROOT = pathlib.Path(__file__).resolve().parent
LIVE = ROOT / "data" / "rlm_live"
COLD = ROOT / "data" / "season" / "rlm"
HIST = "https://api.actionnetwork.com/web/v2/markets/event/{}/history"
BOOKS = ("15", "30", "68", "69", "75")   # consensus, opener, DraftKings, FanDuel, BetMGM
DONE = LIVE / "hist_done.json"
RESTORED = set()


def start():
    """Call first thing in a run: which season-folder days came back from the cache."""
    RESTORED.clear()
    if COLD.exists():
        RESTORED.update(p.name for p in COLD.glob("*.jsonl.gz"))


def _pct(o, key):
    return ((o.get("bet_info") or {}).get(key) or {}).get("percent")


def snapshot(raw, now):
    """raw: [(date, [game json from the v2 scoreboard])], as fetched for the RLM signal. Returns rows written."""
    LIVE.mkdir(parents=True, exist_ok=True)
    t = now.isoformat(timespec="minutes")
    n = 0
    for d, games in raw:
        rows = []
        for g in games:
            mk = g.get("markets") or {}
            rec = {"t": t, "g": g.get("id"), "st": g.get("status"), "tip": g.get("start_time"), "n": g.get("num_bets")}
            ev = (mk.get("15") or {}).get("event") or {}
            for o in ev.get("spread") or []:
                if o.get("side") == "home":
                    rec["tix"], rec["mon"] = _pct(o, "tickets"), _pct(o, "money")
            for o in ev.get("total") or []:
                if o.get("side") == "over":
                    rec["otix"], rec["omon"] = _pct(o, "tickets"), _pct(o, "money")
            lines = {}
            for b in BOOKS:
                e = (mk.get(b) or {}).get("event") or {}
                sp = {o.get("side"): (o.get("value"), o.get("odds")) for o in e.get("spread") or []}
                tt = {o.get("side"): (o.get("value"), o.get("odds")) for o in e.get("total") or []}
                if sp or tt:   # [home spread, home odds, away odds, total, over odds, under odds]
                    lines[b] = [(sp.get("home") or (None, None))[0], (sp.get("home") or (None, None))[1],
                                (sp.get("away") or (None, None))[1], (tt.get("over") or (None, None))[0],
                                (tt.get("over") or (None, None))[1], (tt.get("under") or (None, None))[1]]
            rec["l"] = lines
            rows.append(rec)
        if rows:
            with (LIVE / f"snap_{d:%Y%m%d}.jsonl").open("a") as fh:
                for r in rows:
                    fh.write(json.dumps(r, separators=(",", ":")) + "\n")
            n += len(rows)
    return n


def _compact(j):
    out = {}
    for b in BOOKS:
        e = (j.get(b) or {}).get("event") or {}
        x = {}
        for mk, key in (("spread", "sp"), ("total", "tot")):
            for o in e.get(mk) or []:
                x[f"{key}_{o.get('side')}"] = [[str(p.get("updated_at", ""))[:19], p.get("value"), p.get("odds")]
                                              for p in o.get("history") or []]
        if x:
            out[b] = x
    return out


def histories(g, now, cap=80, pause=0.3):
    """Save the line history of games that tipped 2 to 60 hours ago (g: the season frame, an_id + start + day)."""
    LIVE.mkdir(parents=True, exist_ok=True)
    try:
        done = set(json.loads(DONE.read_text()))
    except Exception:
        done = set()
    lo, hi = now - dt.timedelta(hours=60), now - dt.timedelta(hours=2)
    todo = g[g["an_id"].notna() & (g["start"] >= lo) & (g["start"] <= hi)]
    todo = todo[~todo["an_id"].astype(int).isin(done)].drop_duplicates("an_id").sort_values("start")
    n = 0
    s = requests.Session()
    for r in todo.head(cap).itertuples():
        gid = int(r.an_id)
        try:
            x = s.get(HIST.format(gid), headers={"User-Agent": "Mozilla/5.0"}, timeout=(10, 20))
            if x.status_code != 200:
                continue
            rec = {"g": gid, "tip": r.start.isoformat(), "fetched": now.isoformat(timespec="minutes"), "books": _compact(x.json())}
        except Exception:
            continue
        with (LIVE / f"hist_{r.day:%Y%m%d}.jsonl").open("a") as fh:
            fh.write(json.dumps(rec, separators=(",", ":")) + "\n")
        done.add(gid)
        n += 1
        time.sleep(pause)
    DONE.write_text(json.dumps(sorted(done)[-6000:]))
    return n


def roll(today):
    """Days 4+ days old go to the season folder (gzipped); the live copy goes once the season copy was restored."""
    COLD.mkdir(parents=True, exist_ok=True)
    for f in sorted(LIVE.glob("*_*.jsonl")):
        try:
            day = dt.datetime.strptime(f.stem.split("_")[1], "%Y%m%d").date()
        except ValueError:
            continue
        if (today - day).days < 4:
            continue
        gz = COLD / (f.name + ".gz")
        if gz.name in RESTORED:
            f.unlink()
        elif not gz.exists():
            with f.open("rb") as a, gzip.open(gz, "wb") as b:
                shutil.copyfileobj(a, b)
            _counts(gz)


def _counts(new=None):
    """Line counts of the season folder's files (counted once, kept in counts.json next to them)."""
    f = COLD / "counts.json"
    try:
        c = json.loads(f.read_text())
    except Exception:
        c = {}
    for p in COLD.glob("*.jsonl.gz"):
        if p.name not in c or p == new:
            try:
                with gzip.open(p, "rt") as fh:
                    c[p.name] = sum(1 for _ in fh)
            except Exception:
                pass
    if COLD.exists():
        f.write_text(json.dumps(c))
    return c


def status(now):
    """For the page: how much has been recorded."""
    cold = _counts() if COLD.exists() else {}
    def count(prefix):
        n = sum(v for k, v in cold.items() if k.startswith(prefix) and not (LIVE / k[:-3]).exists())
        for p in LIVE.glob(prefix + "*.jsonl"):
            with p.open() as fh:
                n += sum(1 for _ in fh)
        return n
    days = sorted({p.name.split("_")[1][:8] for p in list(LIVE.glob("snap_*")) + list(COLD.glob("snap_*"))})
    today = LIVE / f"snap_{now:%Y%m%d}.jsonl"
    return dict(since=days[0] if days else None, days=len(days), snapshot_rows=count("snap_"),
                rows_today=sum(1 for _ in today.open()) if today.exists() else 0, histories=count("hist_"))
