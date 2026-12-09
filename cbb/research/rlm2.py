"""Reverse line movement deep dive (Dec 9 2026): which ticket share / line move rule, if any, pays?

A rule "T% / m": T%+ of the tickets are on one side and the line (DK/FD/BetMGM median) has moved m+ points away from
that side since Action's opener; bet the other side.

Sources (checked Dec 9 2026)
  Action Network is the only free source with both.
  - Ticket and money shares (consensus, book 15) come from its scoreboard. For a past game it keeps only the final
    shares, as they stood at tip.
  - Every book's line moves, with timestamps, come from web/v2/markets/event/<id>/history (no login). That history is
    kept only about 3 days after the game (on Dec 9: Dec 6 games had it, Dec 5 and every older game checked back to
    Jan 2025 were empty), and ESPN's odds-movement endpoint is empty too.
  So past seasons have the opener, the close and the final ticket share, nothing in between.
  - History 2023-24 .. 2025-26: data/an_raw (2021-23 files have no opener).
  - Live 2026-27, Nov 12 on: the board's RLM tiers, logged the first time the signal fired, at that moment's best
    DK/FD/BetMGM number and real odds. This is the only honest test of betting RLM when it happens.

History scenarios are graded two ways, which bracket what a bettor would really have got:
  at signal   the number when the move first reached m (the opener moved m points), at -110. Optimistic: only games
              whose line was still m+ off the opener at the close are in it (a move that reversed before tip is
              missing), and the ticket share is the one at tip.
  at close    the closing number at -110. Pessimistic: the bet is made as late as possible.
The live log checks which end is nearer the truth (same games, the history method vs the logged bets).

Usage: python research/rlm2.py            print the tables
       python research/rlm2.py xlsx PATH  also write the workbook
"""
import glob, gzip, json, pathlib, sys
import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT)); sys.path.insert(0, str(ROOT / "research"))
import edge, model   # noqa: E402

SEASONS = (2023, 2024, 2025)
SEASON_NAME = {2023: "2023-24", 2024: "2024-25", 2025: "2025-26", 2026: "2026-27"}
BE = 100 * 110 / 210          # break-even win % at -110
MIN_BETS = 250                # the board's minimum number of bets counted before a share means anything
UNIT = 10                     # $ per unit
LIVE_FROM = "2026-11-12"      # first live RLM entries after the placeholder-share fix

# Named scenarios (tickets %, move in points). The full grid is in the workbook too.
SCEN = [(55, 1.0), (60, 1.0), (65, 1.0), (65, 1.5), (65, 2.0), (70, 1.0), (70, 2.0), (75, 1.0), (75, 1.5), (75, 2.0),
        (80, 1.0), (80, 2.0), (85, 1.0), (60, 3.0), (70, 3.0)]
GRID_T = (55, 60, 65, 70, 75, 80, 85, 90)
GRID_M = (0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0)


# ---------------------------------------------------------------- data

def totals_public(files):
    rows = []
    for f in files:
        for g in json.loads(gzip.decompress(pathlib.Path(f).read_bytes())).get("games", []):
            for o in g.get("odds") or []:
                if o.get("book_id") == 15 and o.get("type") == "game":
                    rows.append((g["id"], o.get("total_over_public"), o.get("total_over_money")))
    return pd.DataFrame(rows, columns=["an_id", "tot_tix", "tot_mon"]).drop_duplicates("an_id", keep="last")


def clean(g):
    g = g.copy()
    for c in ("tix", "mon", "tot_tix", "tot_mon"):
        g[c] = pd.to_numeric(g[c], errors="coerce")
        g.loc[g[c].isin([0, 100]), c] = np.nan            # "no bets counted yet" placeholder
    g["bets"] = pd.to_numeric(g["bets"], errors="coerce")
    few = ~(g["bets"] >= MIN_BETS)
    g.loc[few, ["tix", "mon", "tot_tix", "tot_mon"]] = np.nan
    g["month"] = np.where(g["day"].dt.month == 11, "Nov", "Dec-Mar")
    return g


def history():
    g, _ = edge.frame()
    g = g[g["season"].isin(SEASONS) & g["margin"].notna()].copy()
    files = [f for f in sorted(glob.glob(str(model.DATA / "an_raw" / "*.json.gz"))) if pathlib.Path(f).name[:4] >= "2023"]
    g = g.merge(totals_public(files), on="an_id", how="left")
    g = g.rename(columns={"cons_sp_tix_home": "tix", "cons_sp_money_home": "mon", "cons_num_bets": "bets"})
    return clean(g)


def live_games():
    """This season's finished D1 games, built like the history (final shares, Action opener, DK/FD/BetMGM close)."""
    import engine
    g, _ = engine.load_season(2026, engine.now_et())
    g = g[g["d1"] & g["completed"].fillna(False).astype(bool)].copy()
    g["open"] = g["open_spread"].where((g["open_spread"] + g["open_spread_away"]).abs() <= 0.6)
    g["topen"] = g["open_total"]
    g["margin"], g["points"] = g.home_pts - g.away_pts, g.home_pts + g.away_pts
    g["close"], g["tclose"] = model.closing(g.drop(columns=["cons_spread", "cons_total"]))
    g.loc[(g.open - g.close).abs() >= 10, "open"] = np.nan
    g.loc[(g.topen - g.tclose).abs() >= 25, "topen"] = np.nan
    g["season"] = 2026
    files = sorted(glob.glob(str(ROOT / "data" / "season" / "an" / "*.json.gz")))
    g = g.merge(totals_public(files), on="an_id", how="left")
    g = g.rename(columns={"cons_sp_tix_home": "tix", "cons_sp_money_home": "mon", "cons_num_bets": "bets"})
    return clean(g)


def live_log():
    led = json.loads((ROOT / "board" / "ledger.json").read_text())
    L = pd.DataFrame([e for e in led if str(e.get("tier", "")).startswith("RLM") and e.get("status") in ("W", "L", "P")])
    L = L[L["flagged"] >= LIVE_FROM].copy()
    L["day"] = pd.to_datetime(L["kickoff"].str[:10])
    L["month"] = np.where(L["day"].dt.month == 11, "Nov", "Dec-Mar")
    L["fav"] = np.where(L["market"] == "total", "total", np.where(L["line"] < 0, "favourite", np.where(L["line"] > 0, "underdog", "pick'em")))
    return L


# ---------------------------------------------------------------- rules

def signals(g, kind, T, m):
    """Bets a rule makes. pick +1 = home / over, -1 = away / under. Prices at the signal and at the close."""
    if kind == "spread":
        ok = g["open"].notna() & g["close"].notna() & g["tix"].notna()
        mv = g["close"] - g["open"]                      # + = home less favoured
        pub_home = g["tix"] >= T
        pub_away = g["tix"] <= 100 - T
        pick = np.select([ok & pub_home & (mv >= m), ok & pub_away & (mv <= -m)], [-1.0, 1.0], 0.0)
        d = g[pick != 0].copy(); d["pick"] = pick[pick != 0]
        d["line_sig"] = d["open"] - d["pick"] * m        # home line when the move first reached m
        d["res_sig"] = d["pick"] * (d["margin"] + d["line_sig"])
        d["res_close"] = d["pick"] * (d["margin"] + d["close"])
        d["pub_share"] = np.where(d["pick"] < 0, d["tix"], 100 - d["tix"])
        d["pub_money"] = np.where(d["pick"] < 0, d["mon"], 100 - d["mon"])
        d["side_line"] = d["pick"] * d["line_sig"]       # the bet's own spread (< 0 = favourite)
        d["fav"] = np.where(d["side_line"] < 0, "favourite", np.where(d["side_line"] > 0, "underdog", "pick'em"))
        d["where"] = np.where(d["neutral"].astype(bool), "neutral", np.where(d["pick"] > 0, "home", "away"))
    else:
        ok = g["topen"].notna() & g["tclose"].notna() & g["tot_tix"].notna()
        mv = g["tclose"] - g["topen"]
        pick = np.select([ok & (g["tot_tix"] >= T) & (mv <= -m), ok & (g["tot_tix"] <= 100 - T) & (mv >= m)], [-1.0, 1.0], 0.0)
        d = g[pick != 0].copy(); d["pick"] = pick[pick != 0]
        d["line_sig"] = d["topen"] + d["pick"] * m
        d["res_sig"] = d["pick"] * (d["points"] - d["line_sig"])
        d["res_close"] = d["pick"] * (d["points"] - d["tclose"])
        d["pub_share"] = np.where(d["pick"] < 0, d["tot_tix"], 100 - d["tot_tix"])
        d["pub_money"] = np.where(d["pick"] < 0, d["tot_mon"], 100 - d["tot_mon"])
        d["fav"] = np.where(d["pick"] > 0, "over", "under")
        d["where"] = "total"
    return d


def score(res, units=None):
    """Record and money from results (+ win, - loss, 0 push). units: realised units per bet if known (live odds)."""
    res = pd.Series(res)
    w, l, p = int((res > 0).sum()), int((res < 0).sum()), int((res == 0).sum())
    n = w + l
    u = float(units.sum()) if units is not None else w * 100 / 110 - l
    return dict(bets=w + l + p, W=w, L=l, P=p, win=round(100 * w / n, 1) if n else np.nan,
                units=round(u, 1), dollars=round(u * UNIT), roi=round(100 * u / (w + l + p), 1) if n else np.nan)


def scenario_rows(H, LG, kind):
    rows = []
    for T, m in SCEN:
        d = signals(H, kind, T, m)
        a, c = score(d["res_sig"]), score(d["res_close"])
        row = dict(rule=f"{T}% / {m:g} pt", tickets=T, move=m, **{f"sig_{k}": v for k, v in a.items()},
                   **{f"close_{k}": v for k, v in c.items()})
        for s in SEASONS:
            x = d[d["season"] == s]
            row[f"u_{s}"] = score(x["res_sig"])["units"]
            row[f"uc_{s}"] = score(x["res_close"])["units"]
        row["seasons_up"] = sum(row[f"u_{s}"] > 0 for s in SEASONS)
        row["seasons_up_close"] = sum(row[f"uc_{s}"] > 0 for s in SEASONS)
        y = signals(LG, kind, T, m)
        row["live_hist_sig"] = score(y["res_sig"])
        rows.append(row)
    return rows


def grid(H, kind, col):
    out = {}
    for T in GRID_T:
        for m in GRID_M:
            out[(T, m)] = score(signals(H, kind, T, m)[col])
    return out


def breakdown(H, kind, T, m):
    d = signals(H, kind, T, m)
    cuts = [("all", d)]
    cuts += [(SEASON_NAME[s], x) for s, x in d.groupby("season")]
    cuts += [(f"month: {k}", x) for k, x in d.groupby("month")]
    cuts += [(f"side: {k}", x) for k, x in d.groupby("fav")]
    if kind == "spread":
        cuts += [(f"site: {k}", x) for k, x in d.groupby("where")]
    cuts += [(f"conference group: {k}", x) for k, x in d.groupby("grp")]
    q = d["bets"].quantile([1 / 3, 2 / 3]).round(-2).astype(int).tolist()
    cuts += [(f"bets counted: under {q[0]:,}", d[d["bets"] < q[0]]),
             (f"bets counted: {q[0]:,}-{q[1]:,}", d[(d["bets"] >= q[0]) & (d["bets"] < q[1])]),
             (f"bets counted: {q[1]:,}+", d[d["bets"] >= q[1]])]
    gap = d["pub_share"] - d["pub_money"]               # money on the public side below its ticket share = bigger bets on ours
    cuts += [("money agrees (public's money share 10+ below its tickets)", d[gap >= 10]),
             ("money split even (within 10)", d[gap.abs() < 10]),
             ("money with the public (10+ above its tickets)", d[gap <= -10])]
    mg = d["pick"] * (d["m_adj"] + d["close"]) if kind == "spread" else d["pick"] * (d["t_adj"] - d["tclose"])
    cuts += [("CBB model agrees (2+ pts our way at the close)", d[mg >= 2]), ("CBB model against", d[mg < 0])]
    rows = []
    for lab, x in cuts:
        a, c = score(x["res_sig"]), score(x["res_close"])
        rows.append(dict(cut=lab, **{f"sig_{k}": v for k, v in a.items()}, **{f"close_{k}": v for k, v in c.items()}))
    return rows


def live_rows(L):
    rows = []
    def add(lab, x):
        if not len(x):
            return
        s = score(np.sign(x["units"]), x["units"])
        beat = (x["clv"] > 0).mean() * 100
        rows.append(dict(cut=lab, **s, clv=round(x["clv"].mean(), 2), beat=round(beat), tix=round(x["tix"].mean())))
    sp, to = L[L.market == "spread"], L[L.market == "total"]
    add("Spreads: every RLM play (65%+ / 1+ pt)", sp)
    for T in (70, 75, 80, 85, 90):
        add(f"Spreads: tickets {T}%+ when it fired", sp[sp.tix >= T])
    add("Spreads: tickets 65-79%", sp[sp.tix < 80])
    add("Spreads: line already 2+ pts off the opener when first seen", sp[sp.moved >= 2])
    for k, x in sp.groupby("fav"):
        add(f"Spreads: betting the {k}", x)
    gap = sp["tix"] - sp["money"]
    add("Spreads: money agrees (public's money 10+ below its tickets)", sp[gap >= 10])
    add("Spreads: money with the public", sp[gap < 10])
    add("Spreads: fired 6+ hours before tip", sp[sp.mins >= 360])
    add("Spreads: fired within 6 hours of tip", sp[sp.mins < 360])
    for k, x in sp.groupby("grp"):
        add(f"Spreads: {k}", x)
    for k, x in sp.groupby("month"):
        add(f"Spreads: {k}", x)
    add("Totals: every RLM play (65%+ / 1+ pt, stopped Nov 23)", to)
    for k, x in to.groupby("side"):
        add(f"Totals: {k}", x)
    return rows


def calibration(LG, L):
    """Same games: the live log (real price when it fired) vs the history method on those games."""
    out = []
    for kind, lab in (("spread", "Spreads 65% / 1 pt"), ("total", "Totals 65% / 1 pt")):
        x = L[L.market == kind]
        ids = set(x["game_id"].astype(int))
        y = signals(LG, kind, 65, 1.0)
        y = y[y["day"] >= pd.Timestamp(LIVE_FROM)]
        y_same = y[y["espn_id"].astype(int).isin(ids)]
        if kind == "total":
            y = y[y["day"] <= pd.Timestamp("2026-11-23")]
        out.append(dict(rule=lab, way="live log: price when it fired (real)", **score(np.sign(x["units"]), x["units"])))
        out.append(dict(rule=lab, way="history method, at signal (same dates)", **score(y["res_sig"])))
        out.append(dict(rule=lab, way="history method, at close (same dates)", **score(y["res_close"])))
        fired = len(ids)
        held = len(set(y["espn_id"].astype(int)) & ids)
        out.append(dict(rule=lab, way=f"live signals whose move still held at the close: {held} of {fired}",
                        bets=held, win=np.nan))
        out.append(dict(rule=lab, way="history method at signal, only the games the live log bet", **score(y_same["res_sig"])))
    return out


def main(xlsx=None):
    H = history()
    LG = live_games()
    L = live_log()
    pd.set_option("display.width", 250); pd.set_option("display.max_columns", 40)
    print(f"history games {len(H)}; spread shares {H.tix.notna().sum()}, total shares {H.tot_tix.notna().sum()} (min {MIN_BETS} bets)")
    print(f"live games {len(LG)}; live log plays {len(L)}; break-even {BE:.1f}%\n")
    res = {}
    for kind in ("spread", "total"):
        rows = scenario_rows(H, LG, kind)
        res[kind] = rows
        t = pd.DataFrame([{k: v for k, v in r.items() if not isinstance(v, dict)} for r in rows]).set_index("rule")
        print(f"## {kind}s\n", t[["sig_bets", "sig_W", "sig_L", "sig_win", "sig_units", "sig_dollars", "close_win",
                                  "close_units", "u_2023", "u_2024", "u_2025", "seasons_up", "seasons_up_close"]].to_string(), "\n")
    for kind in ("spread", "total"):
        for col in ("res_sig", "res_close"):
            gr = grid(H, kind, col)
            t = pd.DataFrame({f"{m:g}": {T: f"{gr[(T, m)]['bets']}: {gr[(T, m)]['win']}" for T in GRID_T} for m in GRID_M})
            print(f"## grid {kind} {col} (bets: win %)\n", t.to_string(), "\n")
    print("## live log\n", pd.DataFrame(live_rows(L)).set_index("cut").to_string(), "\n")
    print("## calibration\n", pd.DataFrame(calibration(LG, L)).set_index(["rule", "way"]).to_string(), "\n")
    for kind, T, m in (("spread", 65, 1.0), ("spread", 80, 1.0), ("total", 65, 1.0)):
        b = pd.DataFrame(breakdown(H, kind, T, m)).set_index("cut")
        print(f"## breakdown {kind} {T}/{m}\n", b[["sig_bets", "sig_win", "sig_units", "close_win", "close_units"]].to_string(), "\n")
    if xlsx:
        import rlm_book
        rlm_book.write(xlsx, H, LG, L)


if __name__ == "__main__":
    main(sys.argv[2] if sys.argv[1:2] == ["xlsx"] else None)
