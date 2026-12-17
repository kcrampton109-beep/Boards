/* College football: turns the board's published data into what the site shows (site/app.js draws it). The tier notes, money tiers, unit size,
   "playable to" and teaser / RLM rules live here. build(S, reg): S = state.json + fullLedger, myBets, flags, scores;
   reg = the button registries site/logbet.js reads. */
(window.BOARDS = window.BOARDS || {}).cfb = (function () {
const BOOKN = { DK: "DraftKings", FD: "FanDuel", MGM: "BetMGM" };
const TIER = {
  STRONG: { name: "Strong plays (paper only since Dec 1)", code: "S", note: "FBS and FBS-vs-FCS games at early-week prices (Sunday, Monday or 3.5+ days before kickoff) where the model differs from your best book by 7+ points in weeks 1-6, or 5+ points from week 7. Off the Bets tab and phone alerts since Dec 1 (owner's call): 36-33 for the season, about break-even, while FCS went 61-35. Still logged here as a paper bet." },
  FCS: { name: "FCS plays", code: "F", note: "FCS-vs-FCS games, model gap 4+ points (5+ before Dec 1). DraftKings and FanDuel only. Against the opener in 2023-26, gaps of 4-5 won 59.8% (209 bets), 5-7 58.4% and 7+ 59.6%. Graduated to real bets on Nov 4. Stake: 1.5u at a 7+ point gap, 1u below that." },
  FCS_UNDER: { name: "FCS unders", code: "U", note: "FCS-vs-FCS totals where the model's total is 5+ points under the line, regular season only. Against the opener in 2023-26: 81-47 (63.3%), and 60.2% at the close; as a 2026 research tier it went 51-37. Real money since Dec 1, 1u." },
  FCS_ML: { name: "FCS underdog moneylines", code: "M", note: "The moneyline on an FCS play with a 5+ point gap when that side is the underdog, at +400 or shorter. At the opening price in 2023-26: +39 units on 168 bets (ROI +23%), but streaky, with losing runs of up to 9. Real money since Dec 1, 0.5u. Bet it at the playable-to price or longer." },
  WEATHER: { name: "Weather unders", code: "W", note: "Forecast wind 18+ mph at kickoff, logged only within 24 hours of kickoff (since Oct 19; it was 15+ mph within 48 hours, and forecasts that far out ran windy). Backtest, using wind measured at kickoff: unders hit 56.6-59% against the closing total in both 2014-19 and 2020-26." },
  LEAN: { name: "Leans", code: "L", note: "Smaller gaps (FBS below the strong line, FCS 3-4) or games the model knows too little about. Logged at 0.5u." },
  RESEARCH: { name: "Research", code: "R", note: "Totals, moneyline alternatives, forecast rain unders (0.25 in+ of rain during the game, since Dec 1) and near-miss weather (forecast wind 15-18 mph, or 24-48 hours before kickoff). Untested or unproven markets, logged small: model-total unders 1u, overs and near-miss wind 0.5u, moneyline alts 0.25u." },
  ANGLE: { name: "Angles", code: "A", note: "The only two situations that beat the closing line in both 2014-19 and 2020-25. Shown as context, not logged." },
};
// Bets tab: the plays to put money on, $ at this unit size
const BET = ["FCS", "FCS_UNDER", "FCS_ML", "WEATHER"];   // money tiers on the Bets tab (Strong went paper-only Dec 1)
const STRONG_PAPER_FROM = "2026-12-01T10:44";   // Strong plays logged (and alerted) before this stay money plays; later ones are paper
const isMoney = e => BET.includes(e.tier) || (e.tier === "STRONG" && (e.flagged || "") < STRONG_PAPER_FROM);
const NEED = { STRONG: 7, FCS: 5 };   // gap a spread play needs (engine RULES strong_fbs / strong_fcs)
const UNIT = 10;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sgn = (v, d = 1) => v == null || isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0$/, "");
const odds = v => v == null ? "" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v));
const line = v => v == null ? "–" : (v === 0 ? "PK" : sgn(v));
const pct = v => v == null ? "–" : (v * 100).toFixed(1) + "%";

function favText(g, l) { // home-spread convention -> "Team −x"
  if (l == null || isNaN(l)) return "–";
  if (Math.abs(l) < 0.25) return "Pick'em";
  return l < 0 ? `${g.home} ${sgn(l)}` : `${g.away} ${sgn(-l)}`;
}

function build(S, reg) {
  const page = {};
  const games = Object.fromEntries((S.games || []).map(g => [g.game_id, g]));
  const ledger = Object.fromEntries((S.ledger || []).map(e => [e.id, e]));
  const gorder = Object.fromEntries((S.games || []).map((g, i) => [g.game_id, i]));
  const torder = ["FCS", "FCS_UNDER", "FCS_ML", "WEATHER", "STRONG", "LEAN", "RESEARCH", "ANGLE"];
  const plays = (S.plays || []).filter(p => games[p.game_id])
    .sort((a, b) => torder.indexOf(a.tier) - torder.indexOf(b.tier) || gorder[a.game_id] - gorder[b.game_id]);
  // records strip
  // stake: what was logged if it is in the ledger, else what it would log at now
  const le = p => ledger[p.ledger_id || p.id]; // ledger_id: the entry logged at this tier (a lean can be upgraded)
  const stk = p => le(p) && le(p).status !== "void" ? le(p).stake : p.stake;
  const main = BET;
  const counters = {};
  plays.forEach(p => { if (main.includes(p.tier)) { counters[p.tier] = (counters[p.tier] || 0) + 1; p.code = TIER[p.tier].code + counters[p.tier]; } });
  // plays panel
  const tagsBy = {};
  plays.filter(p => p.tier === "ANGLE").forEach(p => (tagsBy[p.game_id] = tagsBy[p.game_id] || []).push(p.pick));
  const card = p => {
    const g = games[p.game_id], e = le(p);
    const mk = p.market === "spread"
      ? `<div><span>Model</span><span class="num">${esc(favText(g, g.model_line))}</span></div>
         <div><span>Edge</span><span class="num">${p.edge} pts</span></div>
         <div><span>Playable to</span><span class="num">${line(p.limit)}</span></div>
         <div><span>Consensus</span><span class="num">${esc(favText(g, g.cons_line))}</span></div>`
      : p.market === "total"
      ? `<div><span>Model total</span><span class="num">${g.model_total ?? "–"}</span></div>
         <div><span>Consensus</span><span class="num">${g.cons_total ?? "–"}</span></div>
         <div><span>${p.pick.includes("wind") ? "Wind" : "Edge"}</span><span class="num">${p.pick.includes("wind") ? Math.round(g.wx?.wind) + " mph" : p.edge + " pts"}</span></div>`
      : `<div><span>Model win %</span><span class="num">${p.model}%</span></div><div><span>Expected value</span><span class="num">+${p.edge}%</span></div>
         ${p.limit != null ? `<div><span>Playable to</span><span class="num">${odds(p.limit)} or longer</span></div>` : ""}`;
    const tix = g.tix_home != null && p.market === "spread"
      ? `<div><span>Tickets / money</span><span class="num">${p.side === "home" ? g.tix_home : 100 - g.tix_home}% / ${g.money_home == null ? "–" : (p.side === "home" ? g.money_home : 100 - g.money_home) + "%"}</span></div>` : "";
    const log = e ? (e.status === "open"
      ? `Logged ${esc(e.flagged.slice(5, 16).replace("T", " "))} at ${esc(e.pick)} ${odds(e.odds)} (${esc(e.book)}), ${e.stake}u`
      : e.status === "void" ? `<span class="pill void">Void</span> ${esc(e.note || "")}`
      : `<span class="pill ${e.status}">${e.status}</span> ${sgn(e.units, 2)}u · ${esc(e.final || "")}${e.clv != null ? " · CLV " + sgn(e.clv) : ""}`)
      : p.provisional ? "Provisional: last week's results aren't in the ratings yet, so this isn't logged or alerted. It logs once they are, if the edge holds."
      : "Not logged yet (logs on the next scheduled check)";
    return `<article class="card" id="${esc(p.code || p.id)}">
      <div class="top"><span class="match">${esc(g.away)} ${g.neutral ? "vs" : "@"} ${esc(g.home)}<br>${esc(g.kickoff)}</span>
        <span class="pill ${p.tier}">${p.code || p.tier}</span></div>
      <div><div class="pick">${esc(p.pick)}</div><div class="price num">${stk(p) != null ? `<b>${stk(p)}u</b> · ` : ""}${odds(p.odds)} at ${BOOKN[p.book] || esc(p.book) || "–"}${p.grp ? " · " + p.grp : ""}</div></div>
      <div class="kv">${mk}${tix}</div>
      ${(tagsBy[p.game_id] || []).map(t => `<div class="tag">Angle: ${esc(t)}</div>`).join("")}
      ${p.tier !== "ANGLE" ? `<div class="logline">${log}</div>` : ""}
    </article>`;
  };
  const order = ["FCS", "FCS_UNDER", "FCS_ML", "WEATHER", "STRONG", "LEAN", "RESEARCH", "ANGLE"];
  page.plays = () => order.map(t => {
    const ps = plays.filter(p => p.tier === t);
    if (!ps.length && !main.includes(t)) return "";
    return `<div class="group"><div class="group-head"><h2>${TIER[t].name}</h2><span class="muted num">${ps.length}</span><p>${TIER[t].note}</p></div>
      ${ps.length ? `<div class="cards">${ps.map(card).join("")}</div>` : `<div class="muted">None at current prices.</div>`}</div>`;
  }).join("");

  // My Bets hooks: the owner's bets (published + saved on this phone but not recorded yet, minus ones just removed),
  // a "Log bet" panel registered per play (site/logbet.js), and a redraw after a save
  const goneIds = LogBet.removed();
  const myBets = (S.myBets || []).filter(b => !goneIds.has(b.id)).concat(LogBet.pending("CFB", S.myBets || []));
  const mineBy = {};
  myBets.forEach(b => (mineBy[b.play] = mineBy[b.play] || []).push(`$${b.amount} at ${b.market === "total" ? b.line + " " : b.line != null && b.market !== "teaser" ? line(b.line) + " " : ""}${odds(b.odds)} ${b.book}${b.syncing ? " (saving)" : ""}`));
  const mineOf = id => mineBy[id] || [];
  const { takes, edits, flagplays } = reg;   // Log bet / Edit / Not available buttons, shared by all boards
  let nKey = 0;
  const teamsOf = e => { const g = games[e.game_id]; return g ? [g.away, g.home] : String(e.matchup || "").split(/ @ | vs /); };
  const editKey = b => { const k = "cfb-e" + (++nKey); edits[k] = b; return k; };
  const takeFor = (e, p) => { const x = p || e, [away, home] = teamsOf(e), k = "cfb-t" + (++nKey);
    takes[k] = { board: "CFB", play: e.id, game_id: e.game_id, matchup: e.matchup, away, home, kickoff: e.kickoff, kickoffTxt: etTxt(e.kickoff),
                 market: e.market, side: e.side, line: x.line, odds: x.odds, book: x.book, amount: Math.round((x.stake || e.stake || 1) * UNIT),
                 pickLabel: x.pick, boardLine: e.line, boardTxt: `${e.pick} ${odds(e.odds)} ${BOOKN[e.book] || e.book}` };
    return k; };
  // bets: every play to put money on
  const etTxt = s => { try { return new Date(String(s).replace(" ", "T")).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET"; } catch (e) { return s || ""; } };
  // the price on offer right now for a play that still qualifies (null once it no longer does)
  const curOf = p => p ? { pick: p.pick, odds: odds(p.odds), app: BOOKN[p.book] || p.book, stake: p.stake } : null;
  const playBy = {};
  plays.forEach(p => { if (BET.includes(p.tier) || p.tier === "STRONG") playBy[p.ledger_id || p.id] = p; });
  const betLed = (S.ledger || []).filter(e => isMoney(e) && e.status !== "void");
  const tierName = t => ({ STRONG: "Strong", FCS: "FCS", FCS_UNDER: "FCS under", FCS_ML: "FCS dog ML", WEATHER: "Wind under" })[t] || t;
  // worst line still worth betting: the model's current limit, else the one logged, else rebuilt from the logged model number
  const playTo = (v, p) => {
    if (v.market === "moneyline") { const lim = p && p.tier === v.tier && p.limit != null ? p.limit : v.limit;
      return lim != null ? `${v.team || ""} ML ${odds(lim)} or longer`.trim() : "the price shown or longer"; }
    if (v.market === "total") return v.side === "under" ? `Under ${v.line} or higher` : `Over ${v.line} or lower`;
    const team = String(v.pick).replace(/\s[-+]?[\d.]+$/, "");
    const lim = p && p.tier === v.tier && p.limit != null ? p.limit : v.limit != null ? v.limit
      : v.model != null && NEED[v.tier] ? Math.ceil((v.model + NEED[v.tier]) * 2) / 2 : v.line;
    return `${team} ${line(lim)}`;
  };
  const nowOf = (g, p) => !g ? { kind: "live", text: "Kicked off, result pending" }
    : !p ? { kind: "gone", text: "No longer a play at current prices: skip it if you haven't bet it" }
    : { kind: "ok", text: `Still a play: ${p.pick} ${odds(p.odds)} at ${BOOKN[p.book] || p.book}${p.stake ? ` · bet ${+p.stake}u ($${+(p.stake * UNIT).toFixed(2)}) at this price` : ""}` };
  // "Not available" flags (site/logbet.js sends them, .github/workflows/flags.yml checks them); flags.json is newest first
  const flagList = S.flags || [];
  const pendFlags = window.LogBet && LogBet.flags ? LogBet.flags("CFB", flagList) : [];
  const tms = s => { const t = Date.parse(String(s || "").replace(" ", "T").replace(/\.\d+/, "")); return isNaN(t) ? 0 : t; };
  const flagKeyFor = e => { const k = "cfb-f" + (++nKey);
    flagplays[k] = { board: "CFB", play: e.id, pick: e.pick, loggedTxt: `${e.pick} ${odds(e.odds)} ${BOOKN[e.book] || e.book}`,
                     matchup: e.matchup, kickoffTxt: etTxt(e.kickoff) };
    return k; };
  // a flag counts for the entry logged before it (a play voided by a flag can log again later at another number)
  const flagOf = e => {
    const pend = pendFlags.filter(f => f.play === e.id).pop();
    if (pend) return { kind: "live", text: pend.force ? "Voiding it: the board drops it on its next update, within a few minutes."
      : "Flag sent: the board is checking FanDuel's site and its feed (a minute or two)." };
    const f = flagList.find(x => x.play === e.id && tms(x.checked_at) >= tms(e.flagged));
    if (!f) return null;
    if (f.verdict === "void") return { kind: "gone", text: `Flagged not available: it's voided on the board's next update. ${f.reason}` };
    return { kind: "ok", text: `Not voided: ${f.reason} If you still can't get it at any of your books:`, force: { id: f.id, board: "CFB", play: e.id } };
  };
  const flaggedList = flagList.filter(f => f.verdict === "void" && Date.now() - tms(f.checked_at) < 14 * 864e5).map(f => ({
    pick: f.pick, label: tierName(f.tier), matchup: f.matchup, kickoff: etTxt(f.kickoff), when: etTxt(f.checked_at), text: f.reason }));
  const openBets = betLed.filter(e => e.status === "open").map(e => {
    const p = playBy[e.id] && playBy[e.id].tier === e.tier ? playBy[e.id] : null, g = games[e.game_id];
    return { label: tierName(e.tier), pick: e.pick, odds: odds(e.odds), app: BOOKN[e.book] || e.book, stake: e.stake, matchup: e.matchup,
             kickoff: etTxt(e.kickoff), sortKey: String(e.kickoff), logged: etTxt(e.flagged), playTo: playTo(e, p), now: nowOf(g, p), cur: curOf(p),
             take: takeFor(e, p), mine: mineOf(e.id), flag: flagOf(e), flagKey: g && ["spread", "total"].includes(e.market) ? flagKeyFor(e) : null };
  });
  plays.filter(p => BET.includes(p.tier) && !p.provisional && !(le(p) && le(p).tier === p.tier && le(p).status !== "void")).forEach(p => {
    const g = games[p.game_id];
    openBets.push({ label: tierName(p.tier), pick: p.pick, odds: odds(p.odds), app: BOOKN[p.book] || p.book, stake: p.stake,
                    matchup: `${g.away} ${g.neutral ? "vs" : "@"} ${g.home}`, kickoff: g.kickoff, sortKey: "~", logged: null, playTo: playTo(p, p), now: nowOf(g, p), cur: curOf(p) });
  });
  const bets = {
    unit: UNIT,
    open: openBets,
    flagged: flaggedList,
    emptyOpen: S.week < 5 && [11, 0].includes(new Date().getMonth())   // bowls and playoffs: the week count starts over
      ? "CFB money picks are regular season only, except wind unders. One shows up if the forecast is 18+ mph within a day of kickoff. Other bowl plays are tracked on paper, under Research."
      : "No open bets. Openers for next week post late Saturday night to early Sunday morning; a phone alert goes out within about 30 minutes of a play appearing.",
  };

  // result rows: every logged play on its game's Eastern date
  const etDate = s => { try { return new Date(String(s).replace(" ", "T")).toLocaleDateString("en-CA", { timeZone: "America/New_York" }); } catch (e) { return ""; } };
  const anyPlay = {};
  plays.forEach(p => { anyPlay[p.ledger_id || p.id] = p; });
  const TL = { STRONG: "Strong", FCS: "FCS", FCS_UNDER: "FCS under", FCS_ML: "FCS dog ML", WEATHER: "Wind under", LEAN: "Lean", RESEARCH: "Research" };
  const trackRows = (S.fullLedger || S.ledger || []).filter(e => e.status !== "void").map(e => {
    const p = anyPlay[e.id] && anyPlay[e.id].tier === e.tier ? anyPlay[e.id] : null;
    return { id: e.id, date: etDate(e.kickoff), kickoff: etTxt(e.kickoff), sortKey: String(e.kickoff), week: e.week, tier: e.tier,
             label: TL[e.tier] || e.tier, money: isMoney(e), status: e.status, units: e.units, stake: e.stake, clv: e.clv,
             pick: e.pick, matchup: e.matchup, odds: odds(e.odds), app: BOOKN[e.book] || e.book, final: e.final, logged: etTxt(e.flagged),
             playTo: e.market === "moneyline" ? null : playTo(e, p), now: e.status === "open" ? nowOf(games[e.game_id], p) : null,
             take: takeFor(e, e.status === "open" ? p : null), mine: mineOf(e.id) };
  });
  const todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const ledAll = S.fullLedger || S.ledger || [];
  trackRows.push(...MyBets.rows(myBets, S.scores || {}, UNIT, b => { const e = ledAll.find(x => x.id === String(b.play).split("+")[0]); return e ? e.week : null; }));

  const results = { rows: trackRows, unit: UNIT, today: todayET, week: S.week,
    tiers: [["money", "Money plays"], ["MINE", "My bets"], ["FCS", "FCS"], ["FCS_UNDER", "FCS unders"], ["FCS_ML", "FCS dog ML"], ["WEATHER", "Wind unders"], ["STRONG", "Strong"], ["LEAN", "Leans"], ["RESEARCH", "Research"], ["all", "All plays"]] };
  // all games
  const flagged = new Set(plays.filter(p => main.includes(p.tier)).map(p => p.game_id));
  const bk = (g, k) => { const v = g.books?.[k]; return v ? `${line(v.sp_home)} <span class="muted">${odds(v.sp_home_odds)}</span>` : "–"; };
  page.games = () => `<p class="muted" style="margin:0">Spreads are shown for the home team (negative = home favored). Highlighted rows have a play.</p>
    <div class="tbl"><table><thead><tr><th>Matchup</th><th>Kickoff</th><th class="r">Model</th><th class="r">Consensus</th><th class="r">DK</th><th class="r">FD</th><th class="r">MGM</th><th class="r">Model total</th><th class="r">Total</th><th class="r">Home tix / $</th><th class="r">Wind</th></tr></thead><tbody>
    ${(S.games || []).map(g => `<tr class="${flagged.has(g.game_id) ? "flag" : ""}"><td>${esc(g.away)} ${g.neutral ? "vs" : "@"} <b>${esc(g.home)}</b> <span class="muted">${g.grp === "FBS" ? "" : g.grp}</span></td>
      <td class="muted">${esc(g.kickoff.replace(" ET", ""))}</td><td class="r">${line(g.model_line)}</td><td class="r">${line(g.cons_line)}</td>
      <td class="r">${bk(g, "DK")}</td><td class="r">${bk(g, "FD")}</td><td class="r">${bk(g, "MGM")}</td>
      <td class="r">${g.model_total ?? "–"}</td><td class="r">${g.cons_total ?? "–"}</td>
      <td class="r">${g.tix_home == null ? "–" : g.tix_home + "% / " + (g.money_home ?? "–") + "%"}</td><td class="r">${g.wx ? Math.round(g.wx.wind) + " mph" : "–"}</td></tr>`).join("")}
    </tbody></table></div>`;
  // ratings
  const rt = (rows, title) => `<div class="group"><h2>${title}</h2><div class="tbl"><table><thead><tr><th class="r">#</th><th>Team</th><th class="r">Rating</th><th class="r">Offense</th><th class="r">Defense</th></tr></thead><tbody>
    ${(rows || []).map(r => `<tr><td class="r">${r.rank}</td><td>${esc(r.team)}</td><td class="r"><b>${sgn(r.net)}</b></td><td class="r">${sgn(r.off)}</td><td class="r">${sgn(r.dfn)}</td></tr>`).join("")}</tbody></table></div></div>`;
  page.ratings = () => `<p class="muted" style="margin:0">Points better than an average FBS team on a neutral field, from this season's results blended with a preseason estimate (last season, returning production, talent, recruiting).</p>
    <div class="two">${rt(S.ratings_fbs, "FBS top 25")}${rt(S.ratings_fcs, "FCS top 25")}</div>`;

  // how it works
  const bt = S.backtest || {};
  page.how = () => `<div class="prose">
    <h2>What the model does</h2>
    <p>Every FBS and FCS team gets an offense and defense rating, refit each week from this season's games (points, EPA per play and success rate with garbage time removed) and pulled toward a preseason estimate. The model's spread and total for each game are compared with the current DraftKings, FanDuel and BetMGM prices, and the best of the three is used.</p>
    <h2>What the backtest found</h2>
    <ul><li>${esc(bt.strong_fbs)}</li><li>${esc(bt.strong_fcs)}</li><li>${esc(bt.weather)}</li><li>${esc(bt.vs_close)}</li></ul>
    <p>That last point is the whole strategy. The market ends up close to the model's number by kickoff, so the value is in betting soon after lines open (Sunday evening to Tuesday). A play flagged on Friday at a price that has already moved is worth much less.</p>
    <h2>Tested and dropped</h2>
    <p>Byes, short weeks, letdown and lookahead spots, revenge, turnover luck, travel distance, home underdogs, big favorites, fading the public, "sharp" money splits and reverse line moves all failed to beat the closing line in 2014-19 and 2020-25. Two angles survived and appear as tags: visitors climbing 1,000m+ in altitude, and teams with 7+ losses late in the season.</p>
    <h2>Stakes</h2>
    <p>Every play is tracked here as a paper bet. You bet real money on FCS plays, FCS unders, FCS underdog moneylines and weather plays at $10 a unit. FCS graduated on Nov 4 after beating the closing line on 70% of 66 plays. Strong plays went paper-only on Dec 1: 36-33 for the season, about break-even, while FCS went 61-35, so the money moved to FCS. Stakes are sized by what the backtest says each kind of play is worth: strong plays with a 9+ point gap and FCS plays with a 7+ point gap 1.5u; other strong, FCS, FCS under and weather plays 1u; FCS underdog moneylines 0.5u; other leans 0.5u (FBS leans hit about 52% against the opener, close to break-even); research unders 1u, overs, near-miss wind and rain unders 0.5u, moneyline alternatives 0.25u (they double up a spread bet on the same side). Plays logged before Oct 6 were restated to these sizes. FCS plays with a 7+ point gap went to 1.5u on Nov 6: in 2021-25 they won 61.5% against the opener (200 bets), against 57.2% for gaps of 5-7 (173 bets). FCS plays logged before Nov 6 stay at 1u. Only bet at the "playable to" number or better.</p>
    <h2>Schedule</h2>
    <p>Prices are checked every 30 minutes on Sunday and Monday (when openers post) and hourly the rest of the week. Results and ratings update each morning.</p></div>`;
  return { S, page, bets, results, myBets, editKey, openPaper: plays.filter(p => !BET.includes(p.tier) && p.tier !== "ANGLE").length, tierNote: t => (TIER[t] || {}).note,
           tierTitle: t => (TIER[t] || {}).name || t };
}
return { key: "cfb", code: "CFB", name: "College football", short: "CFB", unit: UNIT, workbook: "CFB_Model_2026.xlsx", build };
})();
