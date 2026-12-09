"""Excel data sheet for the RLM deep dive (research/rlm2.py, Dec 9 2026).

Every result is a formula on the raw counts (wins / losses / pushes per rule, season and price, and the live log's bets),
so changing the unit size or the assumed odds on the Summary sheet updates every sheet.
The workbook holds Action Network's ticket and money shares (live log), so it is written under cbb/data (gitignored).
"""
import datetime as dt
import numpy as np
import pandas as pd
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import CellIsRule, ColorScaleRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as CL
import rlm2

BLUE, GREEN, BLACK, GREY = "0000FF", "008000", "000000", "808080"
NAVY = PatternFill("solid", fgColor="1F3864")
LIGHT = PatternFill("solid", fgColor="D9E1F2")
SIGF = PatternFill("solid", fgColor="E2EFDA")
CLOSEF = PatternFill("solid", fgColor="FCE4D6")
LIVEF = PatternFill("solid", fgColor="FFF2CC")
YELLOW = PatternFill("solid", fgColor="FFFF00")
THIN = Border(bottom=Side(style="thin", color="BFBFBF"))
PCT, UNITS, USD, INT = "0.0%", "+0.0;-0.0;0.0", "+$#,##0;-$#,##0;$0", "#,##0"
WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)

UNIT, PAY = "Summary!$C$6", "Summary!$C$8"
SD, GD, LL = "'Season detail'", "'Grid data'", "'Live log'"
SIG, CLOSE = "When it fires", "At the close"
MK = {"spread": "Spreads", "total": "Totals"}


def F(bold=False, color=BLACK, size=10, italic=False, white=False):
    return Font(name="Arial", bold=bold, color="FFFFFF" if white else color, size=size, italic=italic)


def put(ws, r, c, v, font=None, fmt=None, fill=None, align=None, border=None):
    x = ws.cell(r, c, v)
    x.font = font or F()
    if fmt:
        x.number_format = fmt
    if fill:
        x.fill = fill
    if align:
        x.alignment = align
    if border:
        x.border = border
    return x


def head(ws, r, c, v, fill=NAVY, white=True, width=None):
    put(ws, r, c, v, F(bold=True, white=white), fill=fill, align=CENTER)
    if width:
        ws.column_dimensions[CL(c)].width = width


def wlp(res):
    res = pd.Series(res)
    return int((res > 0).sum()), int((res < 0).sum()), int((res == 0).sum())


def green_red(ws, rng):
    ws.conditional_formatting.add(rng, CellIsRule(operator="greaterThan", formula=["0"], font=Font(name="Arial", color="006100"),
                                                  fill=PatternFill("solid", fgColor="C6EFCE")))
    ws.conditional_formatting.add(rng, CellIsRule(operator="lessThan", formula=["0"], font=Font(name="Arial", color="9C0006"),
                                                  fill=PatternFill("solid", fgColor="FFC7CE")))


def win_scale(ws, rng):
    ws.conditional_formatting.add(rng, ColorScaleRule(start_type="num", start_value=0.47, start_color="F8696B",
                                                      mid_type="num", mid_value=0.5238, mid_color="FFFFFF",
                                                      end_type="num", end_value=0.58, end_color="63BE7B"))


# ------------------------------------------------------------------ sheets

def season_detail(wb, H, LG):
    ws = wb.create_sheet("Season detail")
    put(ws, 1, 1, "Raw counts behind the Spreads and Totals sheets: every rule, season and price (blue = backtest output)", F(bold=True, size=12))
    cols = [("Market", 10), ("Rule", 14), ("Tickets %", 9), ("Move (pts)", 9), ("Season", 10), ("In the 3-season test", 11),
            ("Price", 15), ("Bets", 8), ("W", 7), ("L", 7), ("P", 6), ("Win %", 8), ("Units", 9), ("Profit ($)", 10)]
    for i, (h, w) in enumerate(cols, 1):
        head(ws, 3, i, h, width=w)
    r = 4
    for kind in ("spread", "total"):
        for T, m in rlm2.SCEN:
            for s in rlm2.SEASONS + (2026,):
                src = LG if s == 2026 else H[H["season"] == s]
                d = rlm2.signals(src, kind, T, m)
                for price, col in ((SIG, "res_sig"), (CLOSE, "res_close")):
                    w, l, p = wlp(d[col])
                    vals = [MK[kind], f"{T}% / {m:g} pt", T, m, rlm2.SEASON_NAME[s], "No" if s == 2026 else "Yes", price]
                    for c, v in enumerate(vals, 1):
                        put(ws, r, c, v)
                    put(ws, r, 8, f"=I{r}+J{r}+K{r}", fmt=INT)
                    for c, v in ((9, w), (10, l), (11, p)):
                        put(ws, r, c, v, F(color=BLUE), fmt=INT)
                    put(ws, r, 12, f'=IFERROR(I{r}/(I{r}+J{r}),"")', fmt=PCT)
                    put(ws, r, 13, f"=I{r}*{PAY}-J{r}", fmt=UNITS)
                    put(ws, r, 14, f"=M{r}*{UNIT}", fmt=USD)
                    r += 1
    ws.freeze_panes = "A4"
    ws.auto_filter.ref = f"A3:N{r - 1}"
    green_red(ws, f"M4:N{r - 1}")
    return r - 1


def scenarios(wb, kind, last, live_ok):
    name = MK[kind]
    ws = wb.create_sheet(name)
    put(ws, 1, 1, f"{name}: reverse line movement rules, 2023-24 to 2025-26 ({'college basketball, D1'})", F(bold=True, size=13))
    put(ws, 2, 1, "Rule: at least this % of tickets on one side AND the line moved at least this many points the other way "
                  "since the opener. You bet against the public. $ and units use the unit size and odds on the Summary sheet.",
        F(italic=True, color=GREY))
    groups = [(4, 11, "BET WHEN THE SIGNAL FIRES (best case: the number when the move first hit the threshold)", SIGF),
              (12, 19, "BET AT THE CLOSING LINE (worst case: the last number before tip)", CLOSEF),
              (20, 24, "UNITS BY SEASON, WHEN IT FIRES", SIGF), (25, 29, "UNITS BY SEASON, AT THE CLOSE", CLOSEF),
              (30, 35, "LIVE ON THE BOARD (Nov 12 on): real price when it fired", LIVEF)]
    for a, b, t, fill in groups:
        ws.merge_cells(start_row=4, start_column=a, end_row=4, end_column=b)
        put(ws, 4, a, t, F(bold=True), fill=fill, align=CENTER)
    ws.row_dimensions[4].height = 30
    hdr = [("#", 4), ("Tickets on the public side", 11), ("Line moved against them", 11),
           ("Bets", 7), ("W", 6), ("L", 6), ("P", 5), ("Win %", 7), ("Units", 8), ("Profit ($10 units)", 10), ("ROI", 7),
           ("Bets", 7), ("W", 6), ("L", 6), ("P", 5), ("Win %", 7), ("Units", 8), ("Profit ($10 units)", 10), ("ROI", 7),
           ("2023-24", 8), ("2024-25", 8), ("2025-26", 8), ("Seasons won (of 3)", 8), ("2026-27 so far*", 9),
           ("2023-24", 8), ("2024-25", 8), ("2025-26", 8), ("Seasons won (of 3)", 8), ("2026-27 so far*", 9),
           ("Bets", 6), ("W", 6), ("L", 6), ("Win %", 7), ("Units", 8), ("Profit ($10 units)", 10),
           ("Verdict", 46)]
    for i, (h, w) in enumerate(hdr, 1):
        head(ws, 5, i, h, width=w)
    ws.row_dimensions[5].height = 42
    rng = lambda c: f"{SD}!${c}$4:${c}${last}"
    def crit(r, season=None, price=SIG, yes=True):
        s = f'{rng("A")},"{name}",{rng("C")},$B{r},{rng("D")},$C{r},{rng("G")},"{price}"'
        s += f',{rng("E")},"{season}"' if season else ""
        s += f',{rng("F")},"Yes"' if yes and not season else ""
        return s
    first = 6
    for i, (T, m) in enumerate(rlm2.SCEN):
        r = first + i
        put(ws, r, 1, i + 1)
        put(ws, r, 2, T, F(bold=True), fmt='0"%+"')
        put(ws, r, 3, m, F(bold=True), fmt='0.0" pts+"')
        for c0, price in ((4, SIG), (12, CLOSE)):
            L_ = CL
            put(ws, r, c0, f"={L_(c0 + 1)}{r}+{L_(c0 + 2)}{r}+{L_(c0 + 3)}{r}", fmt=INT)
            for k, src in enumerate(("I", "J", "K")):
                put(ws, r, c0 + 1 + k, f"=SUMIFS({rng(src)},{crit(r, price=price)})", F(color=GREEN), fmt=INT)
            put(ws, r, c0 + 4, f'=IFERROR({L_(c0 + 1)}{r}/({L_(c0 + 1)}{r}+{L_(c0 + 2)}{r}),"")', fmt=PCT)
            put(ws, r, c0 + 5, f"={L_(c0 + 1)}{r}*{PAY}-{L_(c0 + 2)}{r}", F(bold=True), fmt=UNITS)
            put(ws, r, c0 + 6, f"={L_(c0 + 5)}{r}*{UNIT}", F(bold=True), fmt=USD)
            put(ws, r, c0 + 7, f'=IFERROR({L_(c0 + 5)}{r}/{L_(c0)}{r},"")', fmt=PCT)
        for c0, price in ((20, SIG), (25, CLOSE)):
            for k, s in enumerate(("2023-24", "2024-25", "2025-26", "2026-27")):
                c = c0 + k + (1 if k == 3 else 0)
                put(ws, r, c, f"=SUMIFS({rng('M')},{crit(r, season=s, price=price)})", F(color=GREEN), fmt=UNITS)
            put(ws, r, c0 + 3, f'=COUNTIF({CL(c0)}{r}:{CL(c0 + 2)}{r},">0")', align=Alignment(horizontal="center"))
        if live_ok(T, m):
            lc = lambda c: f"{LL}!${c}$2:${c}$2000"
            base = f'{lc("C")},"{kind}",{lc("J")},">="&$B{r}'
            put(ws, r, 30, f"=COUNTIFS({base})", F(color=GREEN), fmt=INT)
            put(ws, r, 31, f'=COUNTIFS({base},{lc("S")},"W")', F(color=GREEN), fmt=INT)
            put(ws, r, 32, f'=COUNTIFS({base},{lc("S")},"L")', F(color=GREEN), fmt=INT)
            put(ws, r, 33, f'=IFERROR(AE{r}/(AE{r}+AF{r}),"")', fmt=PCT)
            put(ws, r, 34, f"=SUMIFS({lc('T')},{base})", F(bold=True, color=GREEN), fmt=UNITS)
            put(ws, r, 35, f"=AH{r}*{UNIT}", F(bold=True), fmt=USD)
        else:
            put(ws, r, 30, "not logged", F(italic=True, color=GREY))
        put(ws, r, 36, f'=IF(Q{r}>0,IF(AB{r}=3,"Wins even at the closing line, every season","Wins at the closing line overall"),'
                       f'IF(I{r}>0,IF(W{r}=3,"Wins only if bet the moment it fires (all 3 seasons)",'
                       f'"Wins only if bet the moment it fires ("&W{r}&" of 3 seasons)"),"Loses either way"))',
            align=Alignment(vertical="center"))
    end = first + len(rlm2.SCEN) - 1
    for rr in range(first, end + 1):
        for cc in range(1, 37):
            ws.cell(rr, cc).border = THIN
    win_scale(ws, f"H{first}:H{end}"); win_scale(ws, f"P{first}:P{end}"); win_scale(ws, f"AG{first}:AG{end}")
    green_red(ws, f"I{first}:J{end}"); green_red(ws, f"Q{first}:R{end}"); green_red(ws, f"T{first}:V{end}")
    green_red(ws, f"X{first}:X{end}"); green_red(ws, f"Y{first}:AA{end}"); green_red(ws, f"AC{first}:AC{end}")
    green_red(ws, f"AH{first}:AI{end}")
    n = end + 2
    notes = [
        f"Break-even at -110 is 52.4% (Summary sheet). Bets need {rlm2.MIN_BETS}+ bets counted on the game; a 0% or 100% share is Action's placeholder and is skipped.",
        "When it fires: graded at the opener moved by exactly the threshold (e.g. opener -5, 1 pt rule: -4). Optimistic: only games whose "
        "line was still past the threshold at the close are in it, and the ticket % is the one at tip.",
        "At the close: graded at the DK/FD/BetMGM median closing number. Pessimistic: the bet is made as late as possible.",
        "* 2026-27 so far: this season's finished games (to Dec 8) graded the same way as the history; not part of the 3-season totals.",
        "Live: the board's RLM tiers, logged the first time 65%+ tickets and a 1+ pt move showed (checked every 30 min), at the best "
        "DK/FD/BetMGM price and real odds. Only rules with a 1 pt move and 65%+ can be read from it (the 80% rows count live plays "
        "whose ticket share was 80%+ when they fired).",
    ]
    for i, t in enumerate(notes):
        put(ws, n + i, 1, t, F(italic=True, color=GREY))
    ws.freeze_panes = "D6"
    return first, end


def live_log(wb, L):
    ws = wb.create_sheet("Live log")
    hdr = [("Date", 11), ("Game", 34), ("Market", 8), ("Tier", 8), ("Bet", 28), ("Book", 6), ("Line", 7), ("Odds", 7),
           ("Opener", 7), ("Public tickets % (when it fired)", 11), ("Public money %", 9), ("Tickets minus money", 9),
           ("Bets counted", 9), ("Line moved (pts)", 8), ("Hours before tip", 8), ("Side", 10), ("Close", 7),
           ("CLV (pts)", 7), ("Result", 7), ("Units", 7), ("Profit ($)", 9)]
    for i, (h, w) in enumerate(hdr, 1):
        head(ws, 1, i, h, width=w)
    ws.row_dimensions[1].height = 42
    L = L.sort_values("flagged")
    for r, e in enumerate(L.itertuples(), 2):
        day = dt.date.fromisoformat(e.kickoff[:10])
        side = e.fav if e.market == "spread" else e.side
        vals = [day, e.matchup, e.market, e.tier, e.pick, e.book, e.line, e.odds, e.opener, e.tix,
                None if pd.isna(e.money) else e.money]
        for c, v in enumerate(vals, 1):
            put(ws, r, c, v, F(color=BLUE) if c >= 7 else None, fmt="yyyy-mm-dd" if c == 1 else None)
        put(ws, r, 12, f'=IF(K{r}="","",J{r}-K{r})')
        put(ws, r, 13, e.bets, F(color=BLUE), fmt=INT)
        put(ws, r, 14, e.moved, F(color=BLUE))
        put(ws, r, 15, round(e.mins / 60, 1), F(color=BLUE), fmt="0.0")
        put(ws, r, 16, side)
        put(ws, r, 17, e.close, F(color=BLUE))
        put(ws, r, 18, e.clv, F(color=BLUE), fmt="+0.0;-0.0;0.0")
        put(ws, r, 19, e.status, F(color=BLUE))
        put(ws, r, 20, f'=IF(S{r}="W",IF(H{r}<0,100/-H{r},H{r}/100),IF(S{r}="L",-1,0))', fmt="+0.00;-0.00;0.00")
        put(ws, r, 21, f"=T{r}*{UNIT}", fmt=USD)
    last = len(L) + 1
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:U{last}"
    green_red(ws, f"T2:U{last}")
    return last


def live_summary(wb, cal):
    ws = wb.create_sheet("Live")
    put(ws, 1, 1, "Live on the board: RLM plays logged the moment the signal fired (Nov 12 - Dec 8 2026)", F(bold=True, size=13))
    put(ws, 2, 1, "The only honest test of betting RLM when it happens: real number, real odds. Small samples: at 177 bets one "
                  "standard error of win % is about 3.7 points.", F(italic=True, color=GREY))
    hdr = [("Slice", 52), ("Bets", 7), ("W", 6), ("L", 6), ("P", 5), ("Win %", 8), ("Units", 8), ("Profit ($10 units)", 11),
           ("ROI", 7), ("Avg CLV (pts)", 9), ("Beat the close", 9)]
    for i, (h, w) in enumerate(hdr, 1):
        head(ws, 4, i, h, width=w)
    ws.row_dimensions[4].height = 30
    lc = lambda c: f"{LL}!${c}$2:${c}$2000"
    sp = [(lc("C"), '"spread"')]
    to = [(lc("C"), '"total"')]
    dec = '">="&DATE(2026,12,1)'
    slices = [
        ("SPREADS", None),
        ("Every RLM spread (65%+ tickets, 1+ pt)", sp),
        ("Tickets 70%+ when it fired", sp + [(lc("J"), '">=70"')]),
        ("Tickets 75%+", sp + [(lc("J"), '">=75"')]),
        ("Tickets 80%+ (the board's RLM 80 tier)", sp + [(lc("J"), '">=80"')]),
        ("Tickets 85%+", sp + [(lc("J"), '">=85"')]),
        ("Tickets 65-79%", sp + [(lc("J"), '"<80"')]),
        ("Line already 2+ pts off the opener when first seen", sp + [(lc("N"), '">=2"')]),
        ("Betting the underdog", sp + [(lc("P"), '"underdog"')]),
        ("Betting the favourite", sp + [(lc("P"), '"favourite"')]),
        ("Money agrees (public's money share 10+ below its tickets)", sp + [(lc("L"), '">=10"')]),
        ("Money with the public (gap under 10)", sp + [(lc("L"), '"<10"')]),
        ("Fired 6+ hours before tip", sp + [(lc("O"), '">=6"')]),
        ("Fired within 6 hours of tip", sp + [(lc("O"), '"<6"')]),
        ("November games", sp + [(lc("A"), '"<"&DATE(2026,12,1)')]),
        ("December games", sp + [(lc("A"), dec)]),
        ("TOTALS (stopped Nov 23, owner's call)", None),
        ("Every RLM total (65%+ tickets, 1+ pt)", to),
        ("Betting the under (public on the over)", to + [(lc("P"), '"under"')]),
        ("Betting the over (public on the under)", to + [(lc("P"), '"over"')]),
    ]
    r = 5
    rows = {}
    for lab, cr in slices:
        if cr is None:
            put(ws, r, 1, lab, F(bold=True), fill=LIGHT)
            for c in range(2, 12):
                ws.cell(r, c).fill = LIGHT
            r += 1
            continue
        base = ",".join(f"{a},{b}" for a, b in cr)
        put(ws, r, 1, lab)
        put(ws, r, 2, f"=C{r}+D{r}+E{r}", fmt=INT)
        for k, res in enumerate(("W", "L", "P")):
            put(ws, r, 3 + k, f'=COUNTIFS({base},{lc("S")},"{res}")', F(color=GREEN), fmt=INT)
        put(ws, r, 6, f'=IFERROR(C{r}/(C{r}+D{r}),"")', fmt=PCT)
        put(ws, r, 7, f"=SUMIFS({lc('T')},{base})", F(bold=True, color=GREEN), fmt=UNITS)
        put(ws, r, 8, f"=G{r}*{UNIT}", F(bold=True), fmt=USD)
        put(ws, r, 9, f'=IFERROR(G{r}/B{r},"")', fmt=PCT)
        put(ws, r, 10, f'=IFERROR(AVERAGEIFS({lc("R")},{base}),"")', F(color=GREEN), fmt="+0.00;-0.00;0.00")
        put(ws, r, 11, f'=IFERROR(COUNTIFS({base},{lc("R")},">0")/B{r},"")', F(color=GREEN), fmt="0%")
        for c in range(1, 12):
            ws.cell(r, c).border = THIN
        rows[lab] = r
        r += 1
    win_scale(ws, f"F5:F{r - 1}")
    green_red(ws, f"G5:H{r - 1}")
    green_red(ws, f"J5:J{r - 1}")
    # calibration
    r += 1
    put(ws, r, 1, "Same games, three ways: how close does the history method get to the real live result?", F(bold=True, size=12))
    r += 1
    put(ws, r, 1, "History can't see a move that reverses before tip, or the ticket % at the moment it fired. These rows grade this "
                  "season's games the history way and compare with the live log.", F(italic=True, color=GREY))
    r += 1
    for i, h in enumerate(("Rule / way", "Bets", "W", "L", "P", "Win %", "Units", "Profit ($10 units)", "ROI"), 1):
        head(ws, r, i, h)
    r += 1
    c0 = r
    for kind, live_lab in (("spread", "Every RLM spread (65%+ tickets, 1+ pt)"), ("total", "Every RLM total (65%+ tickets, 1+ pt)")):
        put(ws, r, 1, "Spreads 65% / 1 pt" if kind == "spread" else "Totals 65% / 1 pt (Nov 12-23)", F(bold=True), fill=LIGHT)
        for c in range(2, 10):
            ws.cell(r, c).fill = LIGHT
        r += 1
        lr = rows[live_lab]
        put(ws, r, 1, "Live log: real price when it fired")
        for k, col in enumerate("BCDE"):
            put(ws, r, 2 + k, f"={col}{lr}", F(color=BLACK), fmt=INT)
        put(ws, r, 7, f"=G{lr}", fmt=UNITS)
        r = _calrow(ws, r)
        for lab, (w, l, p) in cal[kind]["rows"]:
            put(ws, r, 1, lab)
            put(ws, r, 2, f"=C{r}+D{r}+E{r}", fmt=INT)
            for k, v in enumerate((w, l, p)):
                put(ws, r, 3 + k, v, F(color=BLUE), fmt=INT)
            put(ws, r, 7, f"=C{r}*{PAY}-D{r}", fmt=UNITS)
            r = _calrow(ws, r)
        put(ws, r, 1, cal[kind]["held"], F(italic=True, color=GREY))
        r += 1
    win_scale(ws, f"F{c0}:F{r}")
    green_red(ws, f"G{c0}:H{r}")
    ws.freeze_panes = "B5"
    return rows


def _calrow(ws, r):
    put(ws, r, 6, f'=IFERROR(C{r}/(C{r}+D{r}),"")', fmt=PCT)
    put(ws, r, 8, f"=G{r}*{UNIT}", fmt=USD)
    put(ws, r, 9, f'=IFERROR(G{r}/B{r},"")', fmt=PCT)
    for c in range(1, 10):
        ws.cell(r, c).border = THIN
    return r + 1


def breakdowns(wb, H):
    ws = wb.create_sheet("Breakdowns")
    put(ws, 1, 1, "Where the rules win and lose, 2023-24 to 2025-26 (blue = backtest counts)", F(bold=True, size=13))
    put(ws, 2, 1, "Slices were looked at after the fact: treat a good-looking slice as an idea to track live, not a rule.",
        F(italic=True, color=GREY))
    widths = [52, 7, 6, 6, 5, 7, 8, 10, 2, 7, 6, 6, 5, 7, 8, 10]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[CL(i)].width = w
    r = 4
    for kind, T, m in (("spread", 85, 1.0), ("spread", 80, 1.0), ("spread", 65, 1.0), ("total", 65, 1.0)):
        put(ws, r, 1, f"{MK[kind]}: {T}%+ tickets, line moved {m:g}+ pt against them", F(bold=True, size=12))
        r += 1
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=8)
        put(ws, r, 2, "WHEN IT FIRES", F(bold=True), fill=SIGF, align=CENTER)
        ws.merge_cells(start_row=r, start_column=10, end_row=r, end_column=16)
        put(ws, r, 10, "AT THE CLOSE", F(bold=True), fill=CLOSEF, align=CENTER)
        r += 1
        for i, h in enumerate(("Slice", "Bets", "W", "L", "P", "Win %", "Units", "Profit ($)", "", "Bets", "W", "L", "P",
                               "Win %", "Units", "Profit ($)"), 1):
            if h:
                head(ws, r, i, h)
        r += 1
        top = r
        for row in rlm2.breakdown(H, kind, T, m):
            put(ws, r, 1, row["cut"], F(bold=row["cut"] == "all"))
            for c0, pre in ((2, "sig"), (10, "close")):
                put(ws, r, c0, f"={CL(c0 + 1)}{r}+{CL(c0 + 2)}{r}+{CL(c0 + 3)}{r}", fmt=INT)
                for k, key in enumerate(("W", "L", "P")):
                    put(ws, r, c0 + 1 + k, row[f"{pre}_{key}"], F(color=BLUE), fmt=INT)
                put(ws, r, c0 + 4, f'=IFERROR({CL(c0 + 1)}{r}/({CL(c0 + 1)}{r}+{CL(c0 + 2)}{r}),"")', fmt=PCT)
                put(ws, r, c0 + 5, f"={CL(c0 + 1)}{r}*{PAY}-{CL(c0 + 2)}{r}", fmt=UNITS)
                put(ws, r, c0 + 6, f"={CL(c0 + 5)}{r}*{UNIT}", fmt=USD)
            for c in range(1, 17):
                ws.cell(r, c).border = THIN
            r += 1
        win_scale(ws, f"F{top}:F{r - 1}"); win_scale(ws, f"N{top}:N{r - 1}")
        green_red(ws, f"G{top}:H{r - 1}"); green_red(ws, f"O{top}:P{r - 1}")
        r += 1
    ws.freeze_panes = "B4"


def grid(wb, H):
    gd = wb.create_sheet("Grid data")
    for i, (h, w) in enumerate((("Market", 10), ("Price", 15), ("Tickets %", 9), ("Move (pts)", 9), ("W", 7), ("L", 7), ("P", 6)), 1):
        head(gd, 1, i, h, width=w)
    r = 2
    for kind in ("spread", "total"):
        for T in rlm2.GRID_T:
            for m in rlm2.GRID_M:
                d = rlm2.signals(H, kind, T, m)
                for price, col in ((SIG, "res_sig"), (CLOSE, "res_close")):
                    w, l, p = wlp(d[col])
                    for c, v in enumerate((MK[kind], price, T, m), 1):
                        put(gd, r, c, v)
                    for c, v in ((5, w), (6, l), (7, p)):
                        put(gd, r, c, v, F(color=BLUE), fmt=INT)
                    r += 1
    last = r - 1
    gd.freeze_panes = "A2"
    ws = wb.create_sheet("Grid")
    put(ws, 1, 1, "Every combination, 2023-24 to 2025-26: rows = tickets on the public side, columns = points the line moved against them",
        F(bold=True, size=12))
    put(ws, 2, 1, "Green beats the 52.4% break-even, red loses. Left: spreads. Right: totals.", F(italic=True, color=GREY))
    g = lambda c: f"{GD}!${c}$2:${c}${last}"
    blocks = [("Win % when it fires", SIG, "win"), ("Win % at the close", CLOSE, "win"),
              ("Units when it fires ($ = units x $10)", SIG, "units"), ("Units at the close", CLOSE, "units"),
              ("Bets (when it fires)", SIG, "bets")]
    for gi, kind in enumerate(("spread", "total")):
        c0 = 1 + gi * 10
        ws.column_dimensions[CL(c0)].width = 16
        for k in range(len(rlm2.GRID_M)):
            ws.column_dimensions[CL(c0 + 1 + k)].width = 8
        r = 4
        for title, price, what in blocks:
            put(ws, r, c0, f"{MK[kind].upper()}: {title}", F(bold=True))
            r += 1
            head(ws, r, c0, "Tickets \\ move")
            for k, m in enumerate(rlm2.GRID_M):
                head(ws, r, c0 + 1 + k, m)
                ws.cell(r, c0 + 1 + k).number_format = '0.0"+"'
            hr = r
            r += 1
            top = r
            for T in rlm2.GRID_T:
                put(ws, r, c0, T, F(bold=True), fmt='0"%+"', fill=LIGHT)
                for k, m in enumerate(rlm2.GRID_M):
                    cc = CL(c0 + 1 + k)
                    base = f'{g("A")},"{MK[kind]}",{g("B")},"{price}",{g("C")},${CL(c0)}{r},{g("D")},{cc}${hr}'
                    W, L_, P = (f"SUMIFS({g(x)},{base})" for x in ("E", "F", "G"))
                    if what == "win":
                        put(ws, r, c0 + 1 + k, f'=IFERROR({W}/({W}+{L_}),"")', fmt=PCT)
                    elif what == "units":
                        put(ws, r, c0 + 1 + k, f"={W}*{PAY}-{L_}", fmt="+0;-0;0")
                    else:
                        put(ws, r, c0 + 1 + k, f"={W}+{L_}+{P}", fmt=INT)
                r += 1
            rng = f"{CL(c0 + 1)}{top}:{CL(c0 + len(rlm2.GRID_M))}{r - 1}"
            if what == "win":
                win_scale(ws, rng)
            elif what == "units":
                green_red(ws, rng)
            r += 1


def summary(wb, spread_rows, total_rows, live_rows):
    ws = wb.active
    ws.title = "Summary"
    ws.column_dimensions["A"].width = 30
    ws.column_dimensions["B"].width = 12
    for c in "CDEFGHIJK":
        ws.column_dimensions[c].width = 11
    put(ws, 1, 1, "College basketball: reverse line movement (RLM) backtest", F(bold=True, size=15))
    put(ws, 2, 1, "Dec 9 2026. Paper research for the CBB board (research/rlm2.py); no tiers or stakes changed.", F(italic=True, color=GREY))
    put(ws, 4, 1, "Settings (change the yellow cells)", F(bold=True, size=12))
    put(ws, 6, 1, "Dollars per unit")
    put(ws, 6, 3, 10, F(color=BLUE), fmt="$#,##0", fill=YELLOW)
    put(ws, 7, 1, "Odds on history bets")
    put(ws, 7, 3, -110, F(color=BLUE), fill=YELLOW)
    ws["C7"].comment = Comment("Past seasons have no saved odds for the moment a signal fired, so every history bet is graded at "
                               "this price. Live bets use their real odds.", "Claude")
    put(ws, 8, 1, "Units won per winning bet")
    put(ws, 8, 3, "=IF(C7<0,100/-C7,C7/100)", fmt="0.000")
    put(ws, 9, 1, "Break-even win %")
    put(ws, 9, 3, "=1/(1+C8)", fmt=PCT)

    r = 11
    put(ws, r, 1, "Best rules at a glance (links to the Spreads, Totals and Live sheets)", F(bold=True, size=12))
    r += 1
    ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=5)
    put(ws, r, 3, "WHEN IT FIRES", F(bold=True), fill=SIGF, align=CENTER)
    ws.merge_cells(start_row=r, start_column=6, end_row=r, end_column=8)
    put(ws, r, 6, "AT THE CLOSE", F(bold=True), fill=CLOSEF, align=CENTER)
    ws.merge_cells(start_row=r, start_column=9, end_row=r, end_column=11)
    put(ws, r, 9, "LIVE THIS SEASON", F(bold=True), fill=LIVEF, align=CENTER)
    r += 1
    for i, h in enumerate(("Rule", "Market", "Win %", "Units", "Profit ($)", "Win %", "Units", "Profit ($)", "W-L", "Units",
                           "Profit ($)"), 1):
        head(ws, r, i, h)
    r += 1
    top = r
    picks = [("Spreads", spread_rows, (85, 1.0)), ("Spreads", spread_rows, (80, 1.0)), ("Spreads", spread_rows, (75, 1.0)),
             ("Spreads", spread_rows, (65, 1.0)), ("Spreads", spread_rows, (65, 1.5)), ("Totals", total_rows, (65, 1.0)),
             ("Totals", total_rows, (60, 3.0))]
    for sheet, (first, _), (T, m) in picks:
        sr = first + rlm2.SCEN.index((T, m))
        tag = "  (board's RLM tier)" if (T, m) == (65, 1.0) else ""
        put(ws, r, 1, f"{T}%+ tickets, {m:g}+ pt move{tag}")
        put(ws, r, 2, sheet)
        for c, col, fmt in ((3, "H", PCT), (4, "I", UNITS), (5, "J", USD), (6, "P", PCT), (7, "Q", UNITS), (8, "R", USD)):
            put(ws, r, c, f"={sheet}!{col}{sr}", F(color=GREEN), fmt=fmt)
        if (T, m) in ((85, 1.0), (80, 1.0), (75, 1.0), (65, 1.0)):
            put(ws, r, 9, f'=IF(ISNUMBER({sheet}!AE{sr}),{sheet}!AE{sr}&"-"&{sheet}!AF{sr},"")', F(color=GREEN),
                align=Alignment(horizontal="center"))
            put(ws, r, 10, f"={sheet}!AH{sr}", F(color=GREEN), fmt=UNITS)
            put(ws, r, 11, f"={sheet}!AI{sr}", F(color=GREEN), fmt=USD)
        else:
            put(ws, r, 9, "not logged", F(italic=True, color=GREY))
        for c in range(1, 12):
            ws.cell(r, c).border = THIN
        r += 1
    win_scale(ws, f"C{top}:C{r - 1}"); win_scale(ws, f"F{top}:F{r - 1}")
    green_red(ws, f"D{top}:E{r - 1}"); green_red(ws, f"G{top}:H{r - 1}"); green_red(ws, f"J{top}:K{r - 1}")

    def para(r, title, lines):
        put(ws, r, 1, title, F(bold=True, size=12))
        r += 1
        for t in lines:
            ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=11)
            put(ws, r, 1, t, align=WRAP)
            ws.row_dimensions[r].height = 15 * max(1, -(-len(t) // 150))
            r += 1
        return r + 1

    r += 1
    r = para(r, "What the rules mean", [
        "A rule like 80% / 1 pt: at least 80% of the bets (tickets) are on one side AND the line has moved at least 1 point the "
        "other way since it opened. You bet the side the public is against.",
        "Line = the median of DraftKings, FanDuel and BetMGM. Opener = Action Network's opening line. Ticket % = Action's consensus "
        "share of bets on that side.",
        "WHEN IT FIRES (best case): graded at the number when the move first hit the threshold. AT THE CLOSE (worst case): graded at "
        "the last number before tip. The real result of betting RLM sits between the two; the live log measures it.",
    ])
    r = para(r, "1. The source: where line moves and bet % come from", [
        "Action Network is the best free source: its scoreboard gives every game's ticket % and money % (consensus), and its "
        "line-history feed gives every book's line moves with timestamps. The board already reads both every 30 minutes.",
        "Catch: Action keeps a game's line history for only about 3 days after it is played (Dec 6 games still had it on Dec 9, Dec 5 "
        "games did not; every older game checked, back to Jan 2025, was empty), and it keeps only the final ticket %. ESPN's "
        "line-movement feed is empty too. So past seasons have the opener, the close and the ticket % at tip, and nothing in between. "
        "That's why history is graded two ways.",
        "Full intraday histories of bet % are sold by paid tools (not checked). The free fix: save the ticket % every run (every 30 "
        "minutes) and each game's full line history within 3 days of the game, from now on; in about 6 weeks that tests every rule "
        "at the real moment it fires.",
    ])
    r = para(r, "2. What the backtest says (3 seasons, about 17,000 games)", [
        "The standard rule (65% / 1 pt, the board's RLM tier) does not hold up: 50.5% at the close, 53.4% at best, and only 1 of 3 "
        "seasons won even at the best price.",
        "The heavier the public, the better. 80%+ and 85%+ tickets with a 1+ pt move are the only spread rules that won in all three "
        "seasons when bet as they fire, and 85% / 1 pt still won every season at the closing line. The edge is thin: about +1.5% "
        "return at the close, +7% at best.",
        "Bigger moves do not help. 3+ points against 60-70% of tickets lost: a move that big is usually news (injuries, lineups) the "
        "market has already priced.",
        "Totals RLM looks fine at the best price in history (54%) but loses at the close, and live it went 130-153 (-34 units) before it "
        "was stopped. On the same live games, the history method's best case overstated totals by about 2 points of win %.",
        "No help in history: the CBB model agreeing (worse), conference, home or away. Money % agreeing helped only at 80%+ tickets "
        "(59% best case, 55% at the close, 318 bets): worth tracking, not proven.",
    ])
    lr = live_rows["Every RLM spread (65%+ tickets, 1+ pt)"]
    r = para(r, "3. Live this season (Nov 12 - Dec 8)", [
        "RLM spreads logged when they fired went 102-75 (+18.3 units, +$183 at $10), but beat the closing line only 45% of the time "
        "(average CLV +0.25). History says the rule is worth about 53-54%, so most of that record is likely luck; 177 bets can't tell.",
        "On the same dates, the history method's best case (56.8%) came close to the live result (57.6%) for spreads, but overstated "
        "totals (48.1% vs 45.9%). The best-case column is a fair guide for spreads, too rosy for totals.",
    ])
    r = para(r, "Bottom line", [
        "RLM on its own is not a strong edge in college basketball. The one rule worth following is heavy public (80-85%+ tickets) with "
        "a 1+ point reverse move on spreads, bet the moment it fires. Keep it on paper until the live 80%+ plays (30 so far) show "
        "positive CLV over 100+ plays. Totals RLM: no.",
    ])
    ws.freeze_panes = "A4"


def write(path, H, LG, L, res=None):
    wb = Workbook()
    last = season_detail(wb, H, LG)
    sr = scenarios(wb, "spread", last, lambda T, m: m == 1.0 and T >= 65)
    tr = scenarios(wb, "total", last, lambda T, m: m == 1.0 and T >= 65)
    live_last = live_log(wb, L)
    cal = calibration_counts(LG, L)
    lrows = live_summary(wb, cal)
    breakdowns(wb, H)
    grid(wb, H)
    summary(wb, sr, tr, lrows)
    order = ["Summary", "Spreads", "Totals", "Live", "Grid", "Breakdowns", "Live log", "Season detail", "Grid data"]
    wb._sheets = [wb[n] for n in order]
    for ws in wb.worksheets:
        ws.sheet_view.showGridLines = ws.title in ("Live log", "Season detail", "Grid data")
    wb.save(path)
    print("saved", path, "live log rows", live_last - 1)


def calibration_counts(LG, L):
    out = {}
    for kind in ("spread", "total"):
        x = L[L.market == kind]
        ids = set(x["game_id"].astype(int))
        y = rlm2.signals(LG, kind, 65, 1.0)
        y = y[y["day"] >= pd.Timestamp(rlm2.LIVE_FROM)]
        if kind == "total":
            y = y[y["day"] <= pd.Timestamp("2026-11-23")]
        same = y[y["espn_id"].astype(int).isin(ids)]
        held = len(set(y["espn_id"].astype(int)) & ids)
        out[kind] = dict(rows=[("History method, when it fires (same dates)", wlp(y["res_sig"])),
                               ("History method, at the close (same dates)", wlp(y["res_close"])),
                               ("History method, when it fires, only games the live log bet", wlp(same["res_sig"]))],
                         held=f"Only {held} of the {len(ids)} games the live log bet still showed the signal at the close "
                              f"(the rest reversed, or the ticket % fell): history never sees those.")
    return out
