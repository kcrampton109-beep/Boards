# Boards: CFB + NFL betting models (paper + small real stakes), CBB board (RLM alerts, model on paper)

Owner bets $10 units at DraftKings / FanDuel / BetMGM on NFL STRONG + WEATHER and CFB FCS, FCS_UNDER, FCS_ML, WEATHER plays
(CFB STRONG paper-only since Dec 1); every other tier
stays tracked on the boards. Both models' edge is beating OPENING lines (≈50% vs close), so timing and CLV
matter more than win-loss; judge changes by CLV first. Ask the owner before changing tiers, thresholds or stakes.

## Where things run
- **GitHub Actions is the live system** (since 2026-10-13). The laptop copies (C:/Users/kcram/cfb, C:/Users/kcram/nfl)
  are backups; their Windows tasks and Claude sync tasks are being retired.
- Site (GitHub Pages, branch `site`, single force-pushed commit): https://kcrampton109-beep.github.io/Boards/
  (`/cfb/`, `/nfl/`, workbooks `cfb/CFB_Model_2026.xlsx`, `nfl/NFL_weekly.xlsx`).
- Alerts: ntfy topic `boards-pk9lpcuxti4v` (owner's phone), sent by `tools/ntfy.sh` from every workflow. With the
  `NTFY_TOKEN` secret (owner's free ntfy.sh account) set, alerts count against that account. Without it they come from GitHub's
  shared runner IPs, where ntfy.sh sometimes stops phone pushes for 10 minutes: the alert is stored but never pushed
  (Dec 9: 2 of 4 CBB alerts lost). A refused token falls back to an anonymous send. Board alerts go through `tools/alert.py` (Dec 17,
  owner's request): a send that still fails after retries is committed to `<board>/board/unsent.json` and goes out with that board's
  next run as "MISSED EARLIER", with any new plays. Strategy doc (Claude Docs):
  "College Football and NFL Models: What We Tested and What Works" https://claude.ai/code/artifact/e92915ad-1ea5-45e1-9337-adadb2a3c904

| Workflow | When (cron is UTC) | What |
| --- | --- | --- |
| `cfb.yml` | :07 and :37 hourly + every 15 min Sun 8-14 UTC (openers); plan step: snapshots 30 min Fri/Sat else hourly | snapshot, engine, ledger commit, publish, ntfy |
| `cfb-weekly.yml` | Sun 8:45 AM ET (12:45 UTC EDT / 13:45 EST, gate job picks) | forced refresh, report + workbook, ntfy report |
| `nfl.yml` | :17 and :47 + :02/:32 Tue 18-21 UTC (FanDuel posts next week ~2:40 PM ET Tuesday) | snapshot, engine, ledger commit, publish, ntfy |
| `nfl-weekly.yml` | Tue 9:30 AM ET (13:30 / 14:30 UTC, gate) | recap + workbook, ntfy |
| `workbooks.yml` | Mon 9 AM ET (13:00 / 14:00 UTC, gate) | both workbooks rebuilt from the published boards |
| `cbb.yml` | :12 and :42 all day (since Dec 9); Oct 25 - Apr 12 only | CBB board: fetch, refit, ledger commit, publish, ntfy for new RLM plays, RLM recorder |
| `post.yml` | 9 AM ET daily (13:00 / 14:00 UTC, gate) | social post images + caption → site `/social/`, first image to ntfy |
| `ticker.yml` | chain of half-hour runs (+ cron :25/:55 restart) | starts cfb/nfl/cbb at their cron slots via workflow_dispatch (input `slot`) |
| `net-check.yml` | manual | can GitHub reach every data source? |

GitHub skips some scheduled runs under load (~1 in 8 in week 1); since Nov 13 2026 it fired only ~1 in 6, so
`ticker.yml` + `tools/ticker.py` start the boards themselves (owner's OK, Nov 17): each run takes one half hour, reads every
board's cron lines, dispatches each due slot with input `slot` (plan steps read `github.event.schedule || inputs.slot`),
then dispatches the next ticker run. Board crons stay as backup:
each board's `gate` job skips a *scheduled* run while a ticker run was created in the last 45 min (a late cron checks out
a stale commit and its ledger save collides with the newer run: CFB failed this way Oct 18-Nov 18). Keep Pages publishes under
~10 an hour (GitHub's soft limit for branch-based Pages builds): each engine run publishes once.

When lines post (measured Oct 2026): NFL DraftKings + opener right after Monday Night Football (Tue 4-10 AM ET),
FanDuel Tue ~2:40 PM ET, BetMGM appears in the feed late in the week. CFB: Action Network flips to the new week about
5 AM Sunday; the engine also fetches next week once no games are left to play (Saturday night).

## Board rules worth knowing
- **The site is one page** (redesign Dec 17 2026, owner picked the "Profit line" design): `site/index.html` (opening page + app), `site/app.js`
  (draws everything, all three sports) and `site/app.css` (one look, light + dark). `site/boards/<nfl|cfb|cbb>.js` turn a board's published JSON into
  open picks, result rows, the owner's bets and research pages (`build(S, reg)`); tier lists and notes, `BET`, `UNIT = 10` ($ per unit), "playable to",
  teaser pairing and RLM units live there. Tabs: Picks (open money plays; ones that stopped qualifying, look-ahead lines and flagged plays folded),
  Record (money plays only: results, calendar, periods, play types, weeks; its My bets switch, `#<sport>/record/mine`, is the same page from the owner's logged bets), My bets, Research (paper records, every log, all games, ratings, TD sheet,
  injuries, how it works, workbooks). Paper and research plays belong in Research only (owner: keep them, but out of the way).
  Addresses: `#<all|nfl|cfb|cbb>/<picks|record|mine|lab>[/<page>[/<type>]]`. `cfb/board/index.html`, `nfl/page/index.html` and `cbb/board/index.html` only
  forward `/cfb/`, `/nfl/`, `/cbb/#rlm` and the old tab names there, because phone alerts link to them: keep them. `publish_site.sh` sends
  all three with every publish and stamps `?v=__V__`.
- **Money tiers**: CFB FCS, FCS_UNDER, FCS_ML, WEATHER; NFL STRONG, WEATHER + 2-team teasers (legs paired in logging order, different games); CBB RLM spreads.
  CFB STRONG plays logged before `STRONG_PAPER_FROM` (`site/boards/cfb.js`; same cutoff in the check-in's week_rows.py) stay money plays
  in the record (they were alerted and bet); later ones are paper. An FCS_ML card's playable-to is the shortest price (never
  below +100) that still has 6%+ expected value (ledger `limit`, American odds); moneylines have no CLV and can't be flagged.
  Change the `BET` list at the top of `site/boards/<board>.js` if the owner changes what they bet.
  Every bet shows a playable-to number (ledger `limit`, stored since Oct 13; older entries rebuild it from the logged model).
- **Record data**: `ledger.json` (full history, published next to `state.json` by `sync_prep.py` / `weekly.py`; state.json only carries recent entries), each play
  on its game's Eastern date (CFB `kickoff`, NFL `kickoff_iso`; NFL teaser legs are paired into 2-team teaser rows exactly like the engine's record).
- **My Bets** (owner's real bets): "Log bet" on a pick or result opens an in-board panel (`site/logbet.js` + `logbet.css`):
  dropdowns for bet side, line, odds, book, amount (each with "Other…"), saved by creating a GitHub issue through the API
  with the owner's fine-grained token (this repo, Issues read/write) kept in the phone's localStorage (never in the repo).
  The issue body uses the issue-form layout (`.github/ISSUE_TEMPLATE/bet.yml`, still usable by hand). `.github/workflows/mybets.yml`
  acts only on the owner's issues/comments (public repo), runs `tools/log_bet.py` (one file per bet: `<board>/board/mybets/<issue>.json`,
  linked to the ledger entry by `play` id, `game:<id>` when the side differs from the board play), replies, closes the issue and
  republishes `mybets.json`. Edit = PATCH the issue, Remove = a `remove` comment. Saved bets show at once as "pending"
  (localStorage) until `mybets.json` has them. Engines write `board/scores.json` (finals + closing lines); `site/mybets.js`
  grades at the owner's line/odds. Late bets (owner's request, Dec 17): My bets → "Log a past bet"
  (`#<sport>/mine/past`, `pastPicks` in app.js) lists money picks whose game has started and that have no logged bet, newest first; every settled play
  has its score there, so a late bet is graded at once (CBB scores of games without a bet are read from the ledger's `final` in boards/cbb.js). Never prefill the GitHub form through the URL: it turns "+" into a space.
- **Wind unders** (both boards): forecast 18+ mph within 24 h of kickoff (owner's call, Oct 19; was 15+ mph up to 2-4 days
  out). CFB logs 15+ mph or 24-48 h as near-miss RESEARCH. CFB rain unders (Dec 1): forecast rain 6+ mm (~0.25 in) from kickoff
  to +3 h (`rain_under_mm`, within 48 h) logs a RESEARCH under at 0.5u, play id suffix `rain` (observed rain went 61% vs close).
- **NFL look-ahead**: books post the following week's lines ~10 days early (DK right after Monday night, FD Tuesday
  afternoon); they move a lot and often aren't on the owner's apps. A next-week game counts only once 3/4 of this week's
  games have started (Sunday evening) AND 2+ of DK/FD/MGM agree within 1.5 pts. Before that its plays show labelled
  "Look-ahead" but are never logged, alerted or put with the open picks (open entries on such games are voided).
- **NFL strong spreads: early prices only** (owner's call, Nov 4; the owner bets only Strong): a next-week strong play logs
  and alerts as soon as 2+ of DK/FD/MGM agree within 1.5 pts (no wait for Sunday evening; open strong entries are
  never voided by the look-ahead rule), and a gap counts as strong only at an early-week price (`is_early`: Mon/Tue ET
  or 3.5+ days before kickoff, `RULES["early_days"]`); a gap first seen later logs as a lean, unless that side already
  has a strong entry. Why: live wk 6 plays logged on Tuesday look-ahead lines beat the close by 3.5 pts (all 10), CLV
  fell to +0.4-1.4 once logging waited for Sunday; a week-stale model kept its opener edge (AN 2020-25 3+: 65.5% vs
  64.7%); against the close the same picks were 52-53%.
- **NFL TD props** (Nov 4, owner chose the sportsbook feeds): Action Network's props endpoint has returned empty
  `player_props` since ~Oct 8 2026 and ESPN's propBets carry no odds, so anytime-TD prices come from FanDuel's public
  API (`live.fd_events` + `live.fd_anytime_td`, the read-only JSON its site loads, no login). DraftKings' feed answers
  automated requests with Access Denied (bot protection): don't try to get around it. A TD value play also needs the
  model's chance <= 1.75x the book's (`td_max_ratio`): bigger gaps were role changes the usage shares missed.
- **Logging bets on look-ahead plays** (Oct 28, owner's request): look-ahead cards stay display-only (never logged or
  alerted), but each spread/total look-ahead card (Research > Open model plays, and Picks for money tiers) has a "Log bet" button. The bet is saved with
  play `look:<play id>` (`tools/log_bet.py` → tier LOOKAHEAD, "Look-ahead" on My Bets), tied to the game and graded
  from scores.json; `mineOf` also matches `look:<id>`, so the later regular play shows "You bet".
- **Not available flag** (owner's request, Nov 17): open picks (CFB, NFL) have a "Not available" button for a logged
  play that none of the owner's books offers (`site/logbet.js` panel, same phone token as Log bet; not on "No longer plays" cards:
  a line that moved after logging was available, just missed). It opens a "Flag" issue; `.github/workflows/flags.yml` runs
  `tools/flag_play.py`, which checks FanDuel's own site (public JSON, `customPageId` nfl / ncaaf) and the board's feed (published
  state.json). DraftKings and BetMGM refuse automated reads: don't try to get around it. Verdict void unless FanDuel offers the
  logged number or better right now; a "void anyway" comment forces it. One file per flag (`<board>/board/flags/<issue>.json`);
  the workflow publishes flags.json and starts a board run, and the engines (`load_flags`, `void_flagged`, `drop_flagged`) void
  the open entry logged before the flag and ignore a DK/FD/MGM quote while it is the very quote (number and price) the feed had
  when it was flagged, so it can't log again. Owner (Nov 17): if the number really becomes available it must still log and alert,
  so a quote counts again once it changes, every quote counts once FanDuel's own site offers the number (`flag_lifted`; not for
  a "void anyway" over FanDuel's number), and voiding drops the play from notified.json so its next real entry alerts. Why: Nov 17 NFL DAL -1.5 logged at 4:12 AM from feed numbers at all three books before any of them offered it; NFL Strong
  plays logged Monday night to Tuesday 2:40 PM for next week's games were 12-4, CLV +2.84 vs 16-10, CLV +1.21 for the rest.
- **NFL book agreement**: a book whose spread is 1.5+ pts off the median of DK/FD/MGM is ignored for prices (Oct 20:
  DK and FD next-week lines up to 5 pts apart).
- **CFB stale lines**: a book 3+ points off consensus is ignored (`RULES["stale_pts"]`), checked through either side of
  the spread; a book whose two spread sides don't mirror is dropped, and a 20+ point model gap is treated as a bad line
  (`max_edge`). Oct 25: BetMGM listed one side of Notre Dame vs Navy and it was logged as Notre Dame +30.5 (voided).
- **CFB strong tier** (owner's call, Oct 26): FBS gap 7+ in weeks 1-6, 5+ from week 7 (`strong_fbs_late`, `late_from_week`),
  and only at early-week prices (`is_early`: Sunday/Monday or 3.5+ days before kickoff); a later gap logs as a lean.
  FCS-vs-FCS has no timing rule: its lines post midweek.
- **CFB money tiers since Dec 1** (owner: "do as recommended, i am trying to gain money", after the edge search
  https://claude.ai/artifact/AhAB7MQ7nnbS21J36SEZ4s): FBS STRONG is paper only (still logged, no alert, off Bets) after 36-33
  while FCS went 61-35; FCS spreads from a 4-point gap (`strong_fcs` 4.0; 4-5 went 125-84 vs the opener 2023-26);
  FCS_UNDER = FCS-vs-FCS total with the model 5+ under the line, regular season, 1u (81-47 vs the opener, 60.2% at the close);
  FCS_ML = moneyline on an FCS play with a 5+ gap (`fcs_ml_gap`) whose side is the underdog at +400 or shorter with 6%+ EV,
  regular season, 0.5u (+39 units on 168 bets at the opener, streaky). FCS playoff games log none of these (regular season only).
- **Graduation** (owner's call, Nov 4): CFB FCS graduated to a proven real-money tier (66 plays, 44-22, CLV +1.5, beat close
  70%). 1 unit stays $10. FCS is 1u, and 1.5u at a 7+ gap on plays logged from Nov 6 (owner's call; `RULES["fcs_big_gap"]`, `fcs_big_from`; earlier
  entries keep 1u). Under the board's rules 2021-25: 7+ won 61.5% (200 bets), 5-7 won 57.2% (173). The 58.8% vs 57.5% quoted Nov 4 counted 96 bets the board
  wouldn't log (too few games).
  FBS Strong (5-point rule) met its scorecard Nov 16 (28 plays, CLV +1.29, beat close 68%) but went 11-17; kept on trial Nov 17,
  moved to paper only Dec 1 (owner's call). NFL Strong graduated Nov 17 (owner's call: 42 plays, 28-14,
  CLV +1.83, beat close 71%); unit stays $10, sizes unchanged (1u, 1.5u at 4+, 2u at 6+). `tools/checkin.py` scorecards track
  NFL Strong and CFB FCS unders; raise graduation as the owner's decision, never change stakes.
- **CBB board** (built Oct 28 2026, `/cbb/`): model plays paper, flat 1u, no alerts; RLM spreads alerted with units since Dec 9
  (below), with Log bet + My bets. Model = blend of
  a results ridge and a market-ratings ridge (fit to earlier games' closing lines), `cbb/research/REPORT.md`. Tiers
  (`RULES`): spreads 3-4 / 4+, totals 5-6 / 6+, November games in their own tier; spread gaps 12+ not logged. ESPN
  supplies the game list, neutral flag and conferences (Action's conference labels are current, not historical).
  `board/seen_pending.json` + `first_seen.jsonl` record each book's first number vs Action's opener (Openers tab): the
  backtest's CLV was from that opener, so this decides whether the edge is bettable. Money tiers are the owner's call.
  Season rollover (July): the hist cache key is per season, so the first run re-runs `cbb/bootstrap.py` (adds last season).
  ESPN can swap home/away after a game is listed (neutral sites): spreads are graded by the backed team (`team_eid`, inferred
  from the pick for entries before Nov 4) and every settled play is re-graded each run; first-seen spreads are reoriented.
  Past days are re-fetched until `day_final` (`data/season/final_days.json`).
- **CBB rules since Nov 4 2026** (owner's call, `cbb/research/EDGE.md`): blend margins x `margin_scale` (1.063, ridge
  shrinkage; `bootstrap.py` refits it into hist.json) and totals minus the model's average gap to opening totals over 7 days
  (`total_level`). November main tiers: NOV_FAV (favourite, spread gap 4+) and NOV_OVER (over, total gap 5+); everything
  else in November is NOV research (also holds the Nov 1-4 plays from the old model). Dec on: SPREAD 4+ / SPREAD_LEAN 3-4,
  TOTAL 6+ / TOTAL_LEAN 5-6. Owner won't bet CBB until the main plays show positive ROI.
  Nov 8 (owner's OK): NOV_FAV moved out of main plays after 21-32 (its CLV was market drift; judge favourite tiers on CLV beyond
  drift). RLM research tiers (RLM 65%+, RLM_80, RLM_T; ticket shares from Action v2, `fetch_public`) log the price when the
  signal first fires, keyed apart from model plays. RLM at the closing number has no edge (`research/rlm.py`).
  Nov 12: Action's v1 scoreboard has been 404 for every sport since Nov 10 ~11:30 AM ET (CBB logged nothing until this fix).
  CBB reads v2 and converts it to the v1 layout (`research/fetch.py` `an_v2_as_v1`); v2 drops BetMGM once a game is final,
  so later closes are the DK/FD median. Ticket / money shares of 0 or 100 are Action's "no bets counted yet" placeholder:
  treated as missing; 45 RLM plays logged on them (Nov 9-10) are voided. CFB `an_history.py` and NFL `pull_data.an` (history
  bootstraps, only on a cache miss) still call v1.
  Nov 18 (owner's call, `research/season.py`): opener rule. A model play keeps its tier only if the gap clears it against both
  the current price and Action's opener (`gap_open`); otherwise tier LATE (research). Live Nov 4-17: opener-qualified totals
  76-59 +9.7u, late ones 75-70 -2.1u. The page's Main record counts from `MAIN_FROM` (Nov 18 1 PM ET, when the rule went live) only.
  Nov 23 (owner's call): RLM totals stopped (`RULES["rlm_totals"] = False`) after 145-167, -34.5u; its history stays on the page.
  Dec 9 RLM deep dive (`research/rlm2.py`, EDGE.md; workbook from `rlm2.py xlsx cbb/data/RLM_backtest.xlsx`, kept out of git
  because it holds Action's shares): Action's line history (`web/v2/markets/event/<id>/history`) lasts only ~3 days after a game,
  so past seasons give open / close / share at tip. Only heavy public (80-85%+, 1+ pt) spreads held up.
  Dec 9 (owner's call; owner judges RLM on the record at the price when it fired, not CLV):
  - **RLM tab and alerts.** Open RLM plays are CBB's picks and `/cbb/#rlm` opens them (the ladder, backtest and recorder are under Research). The workflow runs every 30 min all day.
    `sync_prep.py` sends an ntfy alert for each new open RLM entry from `rlm_alert_from` (`board/notified.json`).
  - **Units by the ticket share when the signal fires** (`rlm_units`, from `rlm_ladder_from` Dec 9 10 AM ET): RLM 65-79% 0.5u
    (1u until Dec 9 PM: halved on the owner's "do what is recommended", as its backtest is break-even), RLM_80 80-89% 2u,
    RLM_90 90%+ 3u. Backtest at the fire price: 51.9% / 54.7% / 57.0%. The owner's example was 85% = 3u, but 85-89% did
    no better than 80-84%. A play that climbs a band gets a top-up entry (`base|TIER`, stake = band units
    minus what is already staked, `total_stake`), and that alerts as "ADD".
  - **Recorder** (`cbb/rlm_rec.py`): each run saves ticket / money shares plus DK/FD/MGM/opener lines per game
    (`data/rlm_live/snap_<day>.jsonl`). It also saves each game's full line history 2-60 h after tip (`hist_<day>.jsonl`).
    `rlm_live` is cached every run (`cbb-rlm-<season>-<run id>`). Days 4+ old move gzipped to `data/season/rlm/` (season
    cache, saved daily) and leave `rlm_live` only once a run has restored them from there. This is third-party data: never
    commit it. Use it to re-test RLM rules at the real moment they fire (a few weeks of data).
  - **Log bet on open RLM cards** (owner's request, Dec 9). Same `site/logbet.js` panel and issue flow as CFB/NFL, board
    "CBB"; `tools/log_bet.py` knows `cbb` and stores the entry's `team_eid`.
  - **My bets tab.** The engine's `write_scores` writes `board/scores.json` for games with a logged bet only, with
    `home_eid` / `away_eid`. `site/mybets.js` grades a bet by its `team_eid` when the scores carry team ids, because ESPN
    can swap home/away. `sync_prep.py` publishes `mybets.json`.

## Social post (faceless picks account, started Nov 4 2026)
- Owner is building an audience for a possible paid early-alert tier next season: free game-day posts now, no selling yet.
- `social/daily_post.py` (run by `post.yml` from the boards as published): on a day with money-tier plays (CFB FCS/FCS_UNDER/
  WEATHER, NFL STRONG/WEATHER; no teasers or moneylines) it shows each play's logged line vs the current consensus line, so the free
  post shows edge already captured and never an early number; otherwise the previous day's results. 1080-wide PNGs
  (up to 4, balanced), caption under 280 chars, phone page `/social/index.html` (long-press save, copy caption).
- The account name, handle and link come from Actions variables `POST_BRAND`, `POST_HANDLE`, `POST_LINK` (blank = left
  off). Never commit them: this repo is public and its GitHub username is close to the owner's real name.
- Boards stay separate from the account (owner, Nov 4): no links either way, nothing account-related on the board pages.
  `/social/` only reads the boards and is for the owner's own use. Before launch, the public log needs its own site under
  a separate account. Posting to X is manual (owner). Push runs publish but never send the phone alert.

## Data (public repo: no third-party data committed)
- Committed: code, `*/board/` ledgers + state the engine needs between runs, `cfb/data/calls.log`.
- Actions cache: `cfb-raw-v1` / `nfl-raw-v1` (history, downloaded by `*/bootstrap.py` on a miss; CFB ≈106 CFBD
  calls of 1,000/month), `*-work-*` (regenerated tables), `*-snap-*` (line snapshots). CBB: `cbb-hist-<season>`
  (past seasons' scoreboards + derived prior, ~35 min to rebuild), `cbb-season-<season>-*` (this season's files, saved daily).
- Secret `CFBD_KEY` (CollegeFootballData). NFL needs no key.

## Making changes
1. `git pull --rebase` first: the bot commits board updates every run.
2. Edit, commit (end message with the Co-Authored-By line), push. Pushes touching code paths trigger a run at once.
3. Run logs are owner-only. Read results without auth: `GET /repos/kcrampton109-beep/Boards/actions/runs`, then
   `/actions/runs/<id>/jobs` (step results) and `/check-runs/<job id>/annotations` (engine errors are emitted as
   `::error` annotations).
4. Each board has its own concurrency group (`cfb`, `nfl`, `workbooks`). Never share one group across boards:
   GitHub cancels a pending run when another queues in the same group.
   Board and weekly runs check out `ref: main` (Dec 17), so a run that waited in its group starts from the newest saved copy
   (before, it started from the commit it was queued on and its ledger save was refused).
5. `tools/publish_site.sh` must keep other boards' folders (it archives the whole `site` tree and pushes with a lease).

## Weekly check-in
Claude scheduled task `boards-weekly-checkin` (Mondays) runs `python tools/checkin.py`, sends the summary + both
workbooks, and updates the strategy doc's live-results tables and change log.
