/* NFL: turns the board's published data into what the site shows (site/app.js draws it). The tier notes, money tiers, unit size,
   "playable to" and teaser / RLM rules live here. build(S, reg): S = state.json + fullLedger, myBets, flags, scores;
   reg = the button registries site/logbet.js reads. */
(window.BOARDS = window.BOARDS || {}).nfl = (function () {
const BOOKN = { DK: "DraftKings", FD: "FanDuel", MGM: "BetMGM" };
const TIER = {
  STRONG: { name: "Strong spreads", code: "S", note: "Model differs from your best book by 3+ points. Backtest: 59.5% against the opening line in 2008-21 and 65% in 2023-25. Against the closing line the same picks hit 52-56%, so the value is in betting early in the week, at the playable number or better. Sized by edge: 3-4 pts 1u, 4-6 pts 1.5u, 6+ pts 2u. Graduated to real bets on Nov 17 (42 plays, 28-14, beat the closing line on 71%)." },
  WEATHER: { name: "Weather unders", code: "W", note: "Forecast wind of 18+ mph at an open-air stadium, logged only within 24 hours of kickoff (since Oct 19; it was 15+ mph up to 4 days out, and forecasts that far out ran windy). Backtest: unders hit 56-58% against the closing total in every era since 2008." },
  TEASER: { name: "Teaser legs", code: "T", note: "6-point teaser underdogs at +1.5 to +2.5 (teased through 3 and 7) when the total is 49.5 or less. Legs won 75-78% in every era; a 2-team teaser at -120 needs 73.9% per leg. Pair any two legs; check your book's teaser price (-130 or better)." },
  LEAN: { name: "Leans", code: "L", note: "Model gap of 2 to 3 points, or a strong gap with a questionable starting QB. Logged at 0.5 unit to learn from." },
  RLM: { name: "Reverse line moves (tracked)", code: "R", note: "Your rule: 57%+ of bets on one side and the CBS line moved 1+ point from its open the other way. Tracked at 1 unit. Backtest 2018-25 at the closing line: 48.7%, so it is not treated as a play." },
  TREND: { name: "Trend picks (tracked)", code: "TR", note: "This-season situations at 80%+ over 6+ games (the old board's rule). 48.5% since 2019 in the replay; tracked at 1 unit." },
  TD: { name: "Anytime TD value", code: "TD", note: "Model chance beats the best DraftKings/FanDuel price by 5+ points. Research tier, 1 unit." },
};
const ORDER = ["STRONG", "WEATHER", "TEASER", "LEAN", "RLM", "TREND", "TD"];
const MAIN = ["STRONG", "WEATHER", "TEASER"];
// Bets tab: the plays to put money on (strong spreads + the research plays with a proven edge), $ at this unit size
const BET = ["STRONG", "WEATHER"];   // straight bets on the Bets tab; teaser legs are paired into 2-team teasers there
const UNIT = 10;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sgn = (v, d = 1) => v == null || isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0+$/, "");
const odds = v => v == null ? "" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v));
const line = v => v == null ? "–" : (Math.abs(v) < 0.25 ? "PK" : sgn(v));
const pct = (v, d = 0) => v == null ? "–" : (v * 100).toFixed(d) + "%";
const favText = (g, l) => {  // home-spread convention -> "Team −x"
  if (l == null || isNaN(l)) return "–";
  if (Math.abs(l) < 0.25) return "Pick'em";
  return l < 0 ? `${g.home} ${sgn(l)}` : `${g.away} ${sgn(-l)}`;
};
const inv = v => v == null ? null : 100 - v;
const sideSplit = (g, side) => side === "home" ? [g.tix_home, g.money_home] : side === "away" ? [inv(g.tix_home), inv(g.money_home)]
  : side === "over" ? [g.tix_over, g.money_over] : side === "under" ? [inv(g.tix_over), inv(g.money_over)] : [null, null];
const shortT = iso => { try { return new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET"; } catch (e) { return iso || ""; } };

function build(S, reg) {
  const page = {};
  const games = Object.fromEntries((S.games || []).map(g => [g.game_id, g]));
  const ledger = Object.fromEntries((S.ledger || []).map(e => [e.id, e]));
  const plays = (S.plays || []).filter(p => games[p.game_id])
    .sort((a, b) => ORDER.indexOf(a.tier) - ORDER.indexOf(b.tier) || (games[a.game_id].kickoff_iso || "").localeCompare(games[b.game_id].kickoff_iso || ""));
  const counters = {};
  plays.forEach(p => { if (MAIN.includes(p.tier) && !p.lookahead) { counters[p.tier] = (counters[p.tier] || 0) + 1; p.code = TIER[p.tier].code + counters[p.tier]; } });
  // My Bets hooks: the owner's bets (published + saved on this phone but not recorded yet, minus ones just removed),
  // a "Log bet" panel registered per play (site/logbet.js), and a redraw after a save
  const goneIds = LogBet.removed();
  const myBets = (S.myBets || []).filter(b => !goneIds.has(b.id)).concat(LogBet.pending("NFL", S.myBets || []));
  const mineBy = {};
  myBets.forEach(b => (mineBy[b.play] = mineBy[b.play] || []).push(`$${b.amount} at ${b.market === "total" ? b.line + " " : b.line != null && b.market !== "teaser" ? line(b.line) + " " : ""}${odds(b.odds)} ${b.book}${b.syncing ? " (saving)" : ""}`));
  // a bet logged on a look-ahead play ("look:<play id>") also shows on that play once it becomes a regular play
  const mineOf = id => (mineBy[id] || []).concat(mineBy["look:" + id] || []);
  const { takes, edits, flagplays } = reg;   // Log bet / Edit / Not available buttons, shared by all boards
  let nKey = 0;
  const teamsOf = e => { const g = games[e.game_id]; return g ? [g.away, g.home] : String(e.matchup || "").split(/ @ | vs /); };
  const editKey = b => { const k = "nfl-e" + (++nKey); edits[k] = b; return k; };
  const isoOf = o => o.kickoff_iso || (games[o.game_id] || {}).kickoff_iso || o.kickoff;
  const takeFor = (e, p) => { const x = p || e, [away, home] = teamsOf(e), k = "nfl-t" + (++nKey);
    takes[k] = { board: "NFL", play: e.id, game_id: e.game_id, matchup: e.matchup, away, home, kickoff: isoOf(e), kickoffTxt: e.kickoff,
                 market: e.market, side: e.side, line: x.line, odds: x.odds, book: x.book, amount: Math.round((x.stake || e.stake || 1) * UNIT),
                 pickLabel: x.pick, boardLine: e.line, boardTxt: `${e.pick} ${odds(e.odds)} ${BOOKN[e.book] || e.book}` };
    return k; };
  const takePair = (a, b) => { const k = "nfl-t" + (++nKey), leg = o => ({ pick: o.pick, matchup: o.matchup || (games[o.game_id] || {}).matchup,
      game_id: o.game_id, side: o.side, line: o.line, kickoff: isoOf(o) });
    takes[k] = { board: "NFL", play: `${a.id}+${b.id}`, market: "teaser", side: null, teaser: [leg(a), leg(b)], odds: -120, book: a.book,
                 amount: UNIT, matchup: `${leg(a).matchup} / ${leg(b).matchup}`, kickoff: isoOf(a), game_id: a.game_id, pickLabel: `${a.pick} + ${b.pick}` };
    return k; };
  // look-ahead plays stay display-only on the board (never logged or alerted), but the owner can log a real bet on one
  const lookTake = (p, g) => {
    if (!p.lookahead || g.started || !["spread", "total"].includes(p.market)) return "";
    const mine = mineOf(p.id);
    const k = takeFor(Object.assign({}, p, { id: "look:" + p.id, matchup: g.matchup, kickoff: g.kickoff, kickoff_iso: g.kickoff_iso }), p);
    return (mine.length ? `<div class="b-mine">✓ You bet ${mine.map(esc).join("; ")}</div>` : "")
      + `<button class="b-take" type="button" data-take="${k}">${mine.length ? "Log another bet on this" : "Log bet"}</button>`;
  };

  // plays
  const card = p => {
    const g = games[p.game_id], e = ledger[p.id];
    let kv = "";
    if (p.market === "spread") {
      kv = `<div><span>Model</span><span class="num">${esc(favText(g, g.model_line))}</span></div>
        ${p.edge != null ? `<div><span>Edge</span><span class="num">${p.edge} pts</span></div>` : ""}
        ${p.limit != null ? `<div><span>Playable to</span><span class="num">${p.team} ${line(p.limit)}</span></div>` : ""}
        ${p.cover != null ? `<div><span>Cover chance</span><span class="num">${pct(p.cover)}</span></div>` : ""}
        <div><span>Consensus</span><span class="num">${esc(favText(g, g.cons_spread))}</span></div>`;
    } else if (p.market === "total") {
      kv = `<div><span>Total now</span><span class="num">${g.cons_total ?? "–"}</span></div>
        ${g.wx ? `<div><span>Wind</span><span class="num">${Math.round(g.wx.wind)} mph</span></div><div><span>Temp</span><span class="num">${Math.round(g.wx.temp)}°F</span></div>` : ""}
        <div><span>Model total</span><span class="num">${g.model_total ?? "–"}</span></div>`;
    } else if (p.market === "teaser") {
      kv = `<div><span>Teased to</span><span class="num">${p.team} ${line(p.line + 6)}</span></div><div><span>Total</span><span class="num">${g.cons_total ?? "–"}</span></div><div><span>Model</span><span class="num">${esc(favText(g, g.model_line))}</span></div>`;
    } else if (p.market === "td") {
      kv = `<div><span>Edge</span><span class="num">${pct(p.edge, 0)}</span></div>`;
    }
    const [bt, bm] = sideSplit(g, p.side);
    const tix = bt != null ? `<div><span>Bets / money</span><span class="num">${bt}% / ${bm ?? "–"}%</span></div>` : "";
    const log = e ? (e.status === "open"
      ? `Logged ${esc(shortT(e.flagged))} at ${esc(e.pick)} ${odds(e.odds)} (${BOOKN[e.book] || esc(e.book)}), ${e.stake}u`
      : `<span class="pill ${e.status}">${e.status}</span> ${e.units == null ? "" : sgn(e.units, 2) + "u"} · ${esc(e.final || "")}${e.clv != null ? " · CLV " + sgn(e.clv) : ""}`)
      : p.lookahead ? "Look-ahead line: next week's line, posted before this week's games are played (or your books disagree on it), so it may not be on your apps and moves a lot. Not logged or alerted until this week's Sunday games have started and 2 of your books agree (strong spreads log as soon as 2 of your books agree)."
      : "Not logged yet (logs on the next check)";
    const angles = (g.angles || []).map(t => `<div class="tag">Angle: ${esc(t)}</div>`).join("");
    return `<article class="card ${p.tier}" id="${esc(p.code || p.id)}">
      <div class="top"><span class="match">${esc(g.matchup)} · ${esc(g.kickoff)}</span><span class="pill ${p.lookahead ? "" : p.tier}">${p.lookahead ? "Look-ahead" : p.code || p.tier}</span></div>
      <div><div class="pick">${esc(p.pick)}</div><div class="price num">${p.market === "teaser" ? "2-team 6-pt teaser leg" : (p.stake ? "<b>" + p.stake + "u</b> · " : "") + odds(p.odds)} at ${BOOKN[p.book] || esc(p.book) || "–"}</div></div>
      <div class="kv">${kv}${tix}</div>
      ${p.note ? `<div class="note">${esc(p.note)}</div>` : ""}${angles}
      <div class="logline">${log}</div>${lookTake(p, g)}</article>`;
  };
  page.plays = () => ORDER.map(t => {
    const ps = plays.filter(p => p.tier === t);
    if (!ps.length && !MAIN.includes(t)) return "";
    return `<div class="group"><div class="group-head"><h2>${TIER[t].name}</h2><span class="muted num">${ps.length}</span><p>${TIER[t].note}</p></div>
      ${ps.length ? `<div class="cards">${ps.map(card).join("")}</div>` : `<div class="muted">None at current prices.</div>`}</div>`;
  }).join("");

  // bets: every play to put money on
  const etTxt = iso => { try { return new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET"; } catch (e) { return iso || ""; } };
  // the price on offer right now for a play that still qualifies (null once it no longer does)
  const curOf = p => p ? { pick: p.pick, odds: odds(p.odds), app: BOOKN[p.book] || p.book, stake: p.stake } : null;
  const playBy = Object.fromEntries(plays.map(p => [p.id, p]));
  const live = (S.ledger || []).filter(e => e.status !== "void");
  const betLed = live.filter(e => BET.includes(e.tier));
  const tierName = t => ({ STRONG: "Strong", WEATHER: "Wind under" })[t] || t;
  // worst line still worth betting: the model's current limit, else the one logged, else rebuilt from the logged model line
  const playTo = (v, p) => {
    if (v.market === "total") return v.side === "under" ? `Under ${v.line} or higher` : `Over ${v.line} or lower`;
    const mp = v.model_line == null ? null : (v.side === "home" ? v.model_line : -v.model_line);
    const lim = p && p.tier === v.tier && p.limit != null ? p.limit : v.limit != null ? v.limit
      : mp != null ? Math.round((mp + (v.tier === "LEAN" ? 2 : 3)) * 2) / 2 : v.line;
    return `${v.team} ${line(lim)}`;
  };
  const nowOf = (g, p) => !g || g.started ? { kind: "live", text: "Kicked off, result pending" }
    : !p ? { kind: "gone", text: "No longer a play at current prices: skip it if you haven't bet it" }
    : { kind: "ok", text: `Still a play: ${p.pick} ${odds(p.odds)} at ${BOOKN[p.book] || p.book}${p.stake ? ` · bet ${+p.stake}u ($${+(p.stake * UNIT).toFixed(2)}) at this price` : ""}` };
  // "Not available" flags (site/logbet.js sends them, .github/workflows/flags.yml checks them); flags.json is newest first
  const flagList = S.flags || [];
  const pendFlags = window.LogBet && LogBet.flags ? LogBet.flags("NFL", flagList) : [];
  const tms = s => { const t = Date.parse(String(s || "").replace(" ", "T").replace(/\.\d+/, "")); return isNaN(t) ? 0 : t; };
  const flagKeyFor = e => { const k = "nfl-f" + (++nKey);
    flagplays[k] = { board: "NFL", play: e.id, pick: e.pick, loggedTxt: `${e.pick} ${odds(e.odds)} ${BOOKN[e.book] || e.book}`,
                     matchup: e.matchup, kickoffTxt: e.kickoff };
    return k; };
  // a flag counts for the entry logged before it (a play voided by a flag can log again later at another number)
  const flagOf = e => {
    const pend = pendFlags.filter(f => f.play === e.id).pop();
    if (pend) return { kind: "live", text: pend.force ? "Voiding it: the board drops it on its next update, within a few minutes."
      : "Flag sent: the board is checking FanDuel's site and its feed (a minute or two)." };
    const f = flagList.find(x => x.play === e.id && tms(x.checked_at) >= tms(e.flagged));
    if (!f) return null;
    if (f.verdict === "void") return { kind: "gone", text: `Flagged not available: it's voided on the board's next update. ${f.reason}` };
    return { kind: "ok", text: `Not voided: ${f.reason} If you still can't get it at any of your books:`, force: { id: f.id, board: "NFL", play: e.id } };
  };
  const flaggedList = flagList.filter(f => f.verdict === "void" && Date.now() - tms(f.checked_at) < 14 * 864e5).map(f => ({
    pick: f.pick, label: tierName(f.tier), matchup: f.matchup, kickoff: etTxt(f.kickoff), when: etTxt(f.checked_at), text: f.reason }));
  const openBets = betLed.filter(e => e.status === "open").map(e => {
    const g = games[e.game_id], p = playBy[e.id];
    return { label: tierName(e.tier), pick: e.pick, odds: odds(e.odds), app: BOOKN[e.book] || e.book, stake: e.stake, matchup: e.matchup,
             kickoff: e.kickoff, sortKey: (g && g.kickoff_iso) || e.kickoff, logged: etTxt(e.flagged), playTo: playTo(e, p), now: nowOf(g, p), cur: curOf(p),
             take: takeFor(e, p), mine: mineOf(e.id), flag: flagOf(e),
             flagKey: g && !g.started && ["spread", "total"].includes(e.market) ? flagKeyFor(e) : null };
  });
  plays.filter(p => BET.includes(p.tier) && !p.lookahead && !games[p.game_id].started && !betLed.some(e => e.id === p.id)).forEach(p => {
    const g = games[p.game_id];
    openBets.push({ label: tierName(p.tier), pick: p.pick, odds: odds(p.odds), app: BOOKN[p.book] || p.book, stake: p.stake, matchup: g.matchup,
                    kickoff: g.kickoff, sortKey: g.kickoff_iso, logged: null, playTo: playTo(p, p), now: nowOf(g, p), cur: curOf(p) });
  });
  // teasers: legs that still qualify, paired in logging order (two different games) into 2-team 6-point teasers
  const legs = [...live.filter(e => e.tier === "TEASER" && e.status === "open" && playBy[e.id] && games[e.game_id] && !games[e.game_id].started),
                ...plays.filter(p => p.tier === "TEASER" && !p.lookahead && !games[p.game_id].started && !live.some(e => e.id === p.id))]
    .sort((a, b) => (a.flagged || "~").localeCompare(b.flagged || "~"));
  const pairs = [], spare = [];
  legs.forEach(l => { const i = spare.findIndex(s => s.game_id !== l.game_id); if (i >= 0) pairs.push([spare.splice(i, 1)[0], l]); else spare.push(l); });
  const legOf = l => ({ pick: l.pick, matchup: games[l.game_id].matchup, kickoff: games[l.game_id].kickoff });
  const teaserCards = pairs.map(([a, b]) => ({ legs: [legOf(a), legOf(b)], stake: 1, price: "2-team, 6 points, at −130 or better",
    playTo: "each leg +1.5 to +2.5 before the tease", logged: a.flagged ? etTxt([a.flagged, b.flagged].filter(Boolean).sort().pop()) : null,
    now: { kind: "ok", text: "Both legs still qualify: bet them together as one teaser" },
    take: a.id && b.id ? takePair(a, b) : null, mine: mineOf(a.id + "+" + b.id) }))
    .concat(spare.map(l => ({ legs: [legOf(l)], stake: 1, price: "Waiting for a second leg", playTo: "+1.5 to +2.5 before the tease",
      logged: l.flagged ? etTxt(l.flagged) : null, now: { kind: "live", text: "Don't bet a single leg: a partner appears when another game qualifies" } })));
  const bets = {
    unit: UNIT,
    open: openBets,
    pairs: teaserCards,
    flagged: flaggedList,
    emptyOpen: "No open bets. Next week's lines reach your books Tuesday afternoon (FanDuel about 2:40 PM ET); a phone alert goes out within about 30 minutes of a play appearing.",
  };

  // result rows: every logged play on its game's Eastern date
  const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const gameDate = e => {
    if (e.kickoff_iso) return new Date(e.kickoff_iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const m = /([A-Z][a-z]{2}) (\d{1,2})/.exec(e.kickoff || "");   // older entries: "Sun Oct 18, 1:00 PM ET"
    if (!m || MON[m[1]] == null) return "";
    let y = +String(e.flagged).slice(0, 4);
    if (MON[m[1]] + 6 < +String(e.flagged).slice(5, 7) - 1) y += 1;   // a January game logged in December
    return `${y}-${String(MON[m[1]] + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  };
  const TL = { STRONG: "Strong", WEATHER: "Wind under", TEASER: "Teaser leg", LEAN: "Lean", RLM: "RLM (tracked)", TREND: "Trend (tracked)", TD: "Anytime TD" };
  const full = (S.fullLedger || S.ledger || []).filter(e => e.status !== "void");
  const trackRows = full.map(e => {
    const p = playBy[e.id];
    return { id: e.id, date: gameDate(e), kickoff: e.kickoff, sortKey: e.kickoff_iso || e.kickoff, week: e.week, tier: e.tier, label: TL[e.tier] || e.tier,
             // teaser legs: open ones show on Today with the money plays; graded ones count as 2-team teasers below
             money: BET.includes(e.tier) || (e.tier === "TEASER" && e.status === "open"), inAll: e.tier !== "TEASER",
             status: e.status, units: e.units, stake: e.stake, clv: e.clv, pick: e.pick, matchup: e.matchup,
             odds: e.market === "teaser" ? "teaser" : odds(e.odds), app: BOOKN[e.book] || e.book, final: e.final, logged: etTxt(e.flagged),
             playTo: e.market === "spread" || e.market === "total" ? playTo(e, p) : e.market === "teaser" ? "+1.5 to +2.5 before the tease" : null,
             now: e.status === "open" ? nowOf(games[e.game_id], p) : null,
             take: e.tier === "TEASER" ? null : takeFor(e, e.status === "open" ? p : null), mine: mineOf(e.id) };
  });
  // 2-team teasers: graded legs paired in logging order, exactly as the board's teaser record counts them
  const tlegs = full.filter(e => e.tier === "TEASER" && (e.status === "W" || e.status === "L"));
  for (let i = 0; i + 1 < tlegs.length; i += 2) {
    const a = tlegs[i], b = tlegs[i + 1], won = a.status === "W" && b.status === "W", later = gameDate(a) > gameDate(b) ? a : b;
    trackRows.push({ id: a.id + "+" + b.id, date: gameDate(later), kickoff: later.kickoff, sortKey: later.kickoff_iso || later.kickoff,
                     week: Math.max(a.week, b.week), tier: "TEASER2", label: "2-team teaser", money: true, status: won ? "W" : "L",
                     units: won ? 100 / 120 : -1, stake: 1, clv: null, pick: `${a.pick} + ${b.pick}`, matchup: `${a.matchup} / ${b.matchup}`,
                     odds: "−120", app: BOOKN[a.book] || a.book, final: [a.final, b.final].filter(Boolean).join(" · "), logged: etTxt(b.flagged),
                     take: takePair(a, b), mine: mineOf(a.id + "+" + b.id) });
  }
  const todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  trackRows.push(...MyBets.rows(myBets, S.scores || {}, UNIT, b => { const e = full.find(x => x.id === String(b.play).split("+")[0]); return e ? e.week : null; }));

  const results = { rows: trackRows, unit: UNIT, today: todayET, week: S.week,
    tiers: [["money", "Money plays"], ["MINE", "My bets"], ["STRONG", "Strong"], ["WEATHER", "Wind unders"], ["TEASER2", "2-team teasers"], ["LEAN", "Leans"],
            ["RLM", "RLM"], ["TREND", "Trends"], ["TD", "Anytime TD"], ["all", "All plays"]] };
  // all games
  const flagged = new Set(plays.filter(p => MAIN.includes(p.tier)).map(p => p.game_id));
  const bk = (g, k) => { const v = g.books?.[k]; return v && v.sp_home != null ? `${line(v.sp_home)} <span class="muted">${odds(v.sp_home_odds)}</span>` : "–"; };
  const qbtxt = q => q ? `${esc(q.expected)}${q.questionable ? " (Q)" : ""}${q.note ? " · " + esc(q.note) : ""}` : "–";
  page.games = () => `<p class="muted" style="margin:0">Spreads are the home team's line (negative = home favored). CBS shows the opening line and the best current line; bets / money are the share of tickets and dollars on the home side. Highlighted rows have a play.</p>
    <div class="tbl"><table><thead><tr><th>Matchup</th><th>Kickoff</th><th class="r">Model</th><th class="r">Consensus</th><th class="r">DK</th><th class="r">FD</th><th class="r">MGM</th><th class="r">CBS open → now</th><th class="r">Home bets / $</th><th class="r">Model total</th><th class="r">Total</th><th class="r">Wind</th><th>QBs (away / home)</th></tr></thead><tbody>
    ${(S.games || []).map(g => `<tr class="${flagged.has(g.game_id) ? "flag" : ""}"><td>${esc(g.away)} ${g.neutral ? "vs" : "@"} <b>${esc(g.home)}</b>${g.final ? ` <span class="muted">${g.final.away_pts}-${g.final.home_pts}</span>` : ""}</td>
      <td class="muted">${esc(g.kickoff)}</td><td class="r">${line(g.model_line)}</td><td class="r">${line(g.cons_spread)}</td>
      <td class="r">${bk(g, "DK")}</td><td class="r">${bk(g, "FD")}</td><td class="r">${bk(g, "MGM")}</td>
      <td class="r">${g.cbs ? line(g.cbs.open_spread_home) + " → " + line(g.cbs.spread_home) : "–"}</td>
      <td class="r">${g.tix_home == null ? "–" : g.tix_home + "% / " + (g.money_home ?? "–") + "%"}</td>
      <td class="r">${g.model_total ?? "–"}</td><td class="r">${g.cons_total ?? "–"}</td><td class="r">${g.wx ? Math.round(g.wx.wind) + " mph" : g.roof && g.roof !== "outdoors" ? "roof" : "–"}</td>
      <td class="muted">${qbtxt(g.qb?.away)} / ${qbtxt(g.qb?.home)}</td></tr>`).join("")}
    </tbody></table></div>`;

  // TD sheet
  const td = S.td || [];
  page.td = () => `<div class="prose"><p>Each player's chance to score a rushing or receiving TD: his share of his team's touches and red-zone chances (this season and last, recent games weighted more) times the TDs his team is expected to score from the current spread and total. Prices are the best of DraftKings and FanDuel. <span class="val">Green</span> means the model beats the book by 5+ points.</p></div>
    ${td.length ? `<div class="two">${td.map(gm => `<details class="fold"><summary><span><b>${esc(gm.matchup)}</b><small>${esc(gm.kickoff)}</small></span></summary><div class="more">
      ${gm.teams.map(t => `<div class="tbl"><table><thead><tr><th>${esc(t.team)} · ${t.imp_pts} pts implied</th><th class="r">Model</th><th class="r">DK</th><th class="r">FD</th><th class="r">Book</th></tr></thead><tbody>
        ${t.players.map(p => `<tr><td>${esc(p.player)} <span class="muted">${esc(p.pos || "")}${p.q ? " · Q" : ""}</span></td><td class="r ${p.value ? "val" : ""}"><span class="bar" style="width:${Math.round(p.prob * 60)}px"></span> ${pct(p.prob)}</td><td class="r">${odds(p.dk) || "–"}</td><td class="r">${odds(p.fd) || "–"}</td><td class="r">${pct(p.book_prob)}</td></tr>`).join("")}
      </tbody></table></div>`).join("")}</div></details>`).join("")}</div>` : `<div class="empty">TD prices appear once books post them, usually Tuesday to Thursday.</div>`}`;

  // injuries
  const inj = S.injuries || [];
  const byTeam = {};
  inj.forEach(x => (byTeam[x.team] = byTeam[x.team] || []).push(x));
  const qbs = S.qbs || {};
  page.inj = () => `<div class="prose"><p>From ESPN's injury report for every team on this week's board. The model adjusts for quarterbacks only: if the starter is Out, Doubtful or on IR it prices the game with the next quarterback (his own EPA per dropback, or replacement level for a rookie). A Questionable starter keeps his rating, and any strong play in that game drops to a lean.</p></div>
    <div class="tbl"><table><thead><tr><th>Team</th><th>QB the model uses</th><th class="r">QB value</th><th class="r">Pts vs usual</th></tr></thead><tbody>
    ${Object.entries(qbs).filter(([t]) => byTeam[t] || (S.games || []).some(g => g.home === t || g.away === t)).sort().map(([t, q]) => `<tr><td><b>${esc(t)}</b></td><td>${esc(q.expected)}${q.questionable ? ' <span class="pill">Questionable</span>' : ""}${q.note ? ` <span class="muted">(${esc(q.note)})</span>` : ""}</td><td class="r">${q.value == null ? "–" : sgn(q.value, 3)} EPA/db</td><td class="r ${q.adj > 0 ? "pos" : q.adj < 0 ? "neg" : ""}">${sgn(q.adj, 1)}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="two">${Object.keys(byTeam).sort().map(t => `<details class="fold"><summary><span><b>${esc(t)}</b><small>${byTeam[t].length} listed${byTeam[t].some(x => x.pos === "QB") ? ", including a quarterback" : ""}</small></span></summary><div class="more">
      ${byTeam[t].sort((a, b) => (b.pos === "QB") - (a.pos === "QB")).map(x => `<div class="inj"><b>${esc(x.player)}</b> <span class="muted">${esc([x.pos, x.detail].filter(Boolean).join(", "))}</span> <span class="pill ${x.status === "Injured Reserve" ? "IR" : esc(x.status)}">${x.status === "Injured Reserve" ? "IR" : esc(x.status)}</span><p class="muted">${esc(x.comment)}</p></div>`).join("")}</div></details>`).join("")}</div>`;

  // RLM & trends
  const rlm = plays.filter(p => p.tier === "RLM"), tr = plays.filter(p => p.tier === "TREND");
  page.rlm = () => `<div class="prose"><p><b>Reverse line movement, your way.</b> The board compares the line CBS shows at open with the line now, and the share of bets on each side from Action Network's consensus count. A flag means 57%+ of bets are on one side while the line moved 1+ point toward the other side. Every flag is logged at 1 unit and graded; ${esc(S.backtest?.rlm || "")}.</p></div>
    ${rlm.length ? `<div class="tbl"><table><thead><tr><th>Game</th><th>Kickoff</th><th>RLM side</th><th class="r">Price</th><th>Why</th></tr></thead><tbody>${rlm.map(p => `<tr><td>${esc(games[p.game_id].matchup)}</td><td class="muted">${esc(games[p.game_id].kickoff)}</td><td><b>${esc(p.pick)}</b></td><td class="r">${odds(p.odds)} ${esc(p.book)}</td><td class="wrap">${esc(p.note)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="muted">No RLM flags right now.</div>`}
    <div class="prose"><p><b>Trend picks.</b> ${esc(S.backtest?.trend || "")}. Kept on the board and tracked at 1 unit.</p></div>
    ${tr.length ? `<div class="tbl"><table><thead><tr><th>Game</th><th>Pick</th><th class="r">Price</th><th>Reason</th></tr></thead><tbody>${tr.map(p => `<tr><td>${esc(games[p.game_id].matchup)}</td><td><b>${esc(p.pick)}</b></td><td class="r">${odds(p.odds)} ${esc(p.book)}</td><td class="wrap">${esc(p.note)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="muted">No trend picks this week.</div>`}`;
  // ratings
  page.ratings = () => `<p class="muted" style="margin:0">Points better than an average team on a neutral field: a blend of market ratings (what past closing lines imply), points scored and allowed, and EPA per play with garbage time removed, refit before every week with recent games weighted most. QB is the starter the model expects this week.</p>
    <div class="tbl"><table><thead><tr><th class="r">#</th><th>Team</th><th class="r">Rating</th><th class="r">Market</th><th class="r">Points</th><th class="r">EPA/play net</th><th>QB</th><th class="r">QB EPA/db</th></tr></thead><tbody>
    ${(S.ratings || []).map(r => `<tr><td class="r">${r.rank}</td><td><b>${esc(r.team)}</b></td><td class="r"><b>${sgn(r.net)}</b></td><td class="r">${sgn(r.mkt)}</td><td class="r">${sgn(r.pts)}</td><td class="r">${sgn(r.epa, 3)}</td><td>${esc(r.qb || "")}</td><td class="r">${r.qb_val == null ? "–" : sgn(r.qb_val, 3)}</td></tr>`).join("")}</tbody></table></div>`;

  // how it works
  const bt = S.backtest || {};
  page.how = () => `<div class="prose">
    <h2>What the model does</h2>
    <p>Every team gets four ratings, refit before each week from games already played: a market rating (what past closing lines say about the team), points scored and allowed, and offensive and defensive EPA per play with garbage time removed. Last season counts at a reduced weight and fades as the season goes. A quarterback layer prices the starter the injury report says will play. The blend of these was fitted on 2008-2025, one season at a time, so every backtest number below is out of sample.</p>
    <h2>What the backtest found</h2>
    <ul><li>${esc(bt.strong)}</li><li>${esc(bt.close)}</li><li>${esc(bt.weather)}</li><li>${esc(bt.teaser)}</li><li>${esc(bt.angles)}</li><li>${esc(bt.td)}</li></ul>
    <p>As with the college card, the edge is in betting soon after lines open (Sunday night to Tuesday). A play flagged Friday at a price that has already moved toward the model is worth much less; the "playable to" number on each card is the worst line that still clears the bar.</p>
    <h2>Tested and kept as tracking only</h2>
    <ul><li>${esc(bt.rlm)}</li><li>${esc(bt.trend)}</li><li>Model totals against the opener were 50-53% outside 2008-13, so totals only become plays through the wind rule.</li></ul>
    <h2>Stakes</h2>
    <p>Bets are sized by the model's edge (switched 2026-10-06): strong spreads 1u at a 3-4 point gap, 1.5u at 4-6 and 2u at 6+ (2008-25 win rates 57.5%, 61.5% and about 70%); leans 0.5u (about 54%, barely above the 52.4% break-even); weather unders and 2-team teasers 1u; tracked tiers 1u. Over 2008-25 this sizing made +276u vs +204u flat on slightly less risked. Every play is tracked here as a paper bet. You bet real money on strong spreads at $10 a unit: strong graduated on Nov 17 after 42 plays (28-14, average CLV +1.83 points, beat the close on 71%). Only bet at the playable number or better.</p>
    <h2>Schedule</h2>
    <p>Lines, bets/money splits and CBS opens are checked every 30 minutes while this computer is on. Ratings and scores refresh each morning and after games finish; injuries and forecasts on every check.</p></div>`;
  // look-ahead lines on money tiers: shown apart, never logged or alerted, but a real bet on one can be logged
  const ahead = plays.filter(p => BET.includes(p.tier) && p.lookahead && !games[p.game_id].started && !betLed.some(e => e.id === p.id)).map(p => { const g = games[p.game_id];
    return { label: tierName(p.tier), pick: p.pick, odds: odds(p.odds), app: BOOKN[p.book] || p.book, stake: p.stake, matchup: g.matchup, kickoff: g.kickoff, sortKey: g.kickoff_iso,
             playTo: playTo(p, p), mine: mineOf(p.id),
             take: ["spread", "total"].includes(p.market) ? takeFor(Object.assign({}, p, { id: "look:" + p.id, matchup: g.matchup, kickoff: g.kickoff, kickoff_iso: g.kickoff_iso }), p) : null }; });
  return { S, page, bets, results, myBets, editKey, ahead, openPaper: plays.filter(p => !MAIN.includes(p.tier)).length, tierNote: t => (TIER[t] || {}).note,
           tierTitle: t => (TIER[t] || {}).name || t };
}
return { key: "nfl", code: "NFL", name: "NFL", short: "NFL", unit: UNIT, workbook: "NFL_weekly.xlsx", build };
})();
