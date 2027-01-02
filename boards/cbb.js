/* College basketball: turns the board's published data into what the site shows (site/app.js draws it). The tier notes, money tiers, unit size,
   "playable to" and teaser / RLM rules live here. build(S, reg): S = state.json + fullLedger, myBets, flags, scores;
   reg = the button registries site/logbet.js reads. */
(window.BOARDS = window.BOARDS || {}).cbb = (function () {
const BOOKN = { DK: "DraftKings", FD: "FanDuel", MGM: "BetMGM" };
// rules from research/EDGE.md (owner's call, Nov 4 2026); backtest = corrected blend vs the opener at -110, 2023-26
const TIER = {
  NOV_FAV: { name: "Nov favourites 4+ (research)", code: "F", note: "Moved out of main plays on Nov 9 after a 21-32 (-13.6u) start. November: the corrected model backs the FAVOURITE by 4+ points more than the best DK / FD / BetMGM spread. Backtest 56.4% ATS, +7.7% ROI, but the filter was chosen after seeing those seasons, and about half its CLV is the normal November drift toward favourites (+1.32, only +0.68 beyond the drift). So read this tier's CLV with care. As of Nov 8 it has no CLV beyond that drift since going live." },
  NOV_OVER: { name: "Nov overs 5+", code: "O", note: "November: the corrected total is 5+ points OVER the best book total. Backtest: CLV +1.82 (not drift), beat the close 67%, 56.7%, +8.2% ROI, most of it from one season (+20.6 / +2.3 / +4.6). The filter was chosen after seeing those seasons." },
  SPREAD: { name: "Spreads 4+", code: "S", note: "December on: the corrected model differs from the best DK / FD / BetMGM spread by 4+ points, either side. Backtest Dec-Mar: CLV +2.03, beat the close 82%, 62.5% ATS, +19.3% ROI (+22.9 / +11.1 / +22.1)." },
  TOTAL: { name: "Totals 6+", code: "T", note: "December on: the corrected total differs from the best book total by 6+ points. Backtest: CLV +2.86, beat the close 79%, 57.6%, +9.9% ROI." },
  SPREAD_LEAN: { name: "Spreads 3-4", code: "s", note: "December on, a gap of 3 to 4 points. Backtest (all gaps 3+): CLV +1.40, beat the close 71%, 57.6%, +9.8% ROI (+11.6 / +7.2 / +10.4)." },
  TOTAL_LEAN: { name: "Totals 5-6", code: "t", note: "December on, a gap of 5 to 6 points. Backtest (all gaps 5+): CLV +2.42, beat the close 76%, 56.3%, +7.5% ROI (+3.6 / +7.1 / +11.2)." },
  RLM: { name: "RLM 65-79% (0.5u)", code: "L", note: "65-79% of tickets on one side and the DK / FD / BetMGM line moved 1+ point the other way from the opener: backs the other side at the best price when the signal fires. Half a unit since Dec 9 (1u before): backtest at that price 51.9%, about break-even." },
  RLM_80: { name: "RLM 80-89% (2u)", code: "X", note: "80-89% of tickets on one side, line moved 1+ the other way. 2 units since Dec 9 (before that this tier held every 80%+ play at 1u). Backtest at the price when it fires 54.7%." },
  RLM_90: { name: "RLM 90%+ (3u)", code: "N", note: "90%+ of tickets on one side, line moved 1+ the other way. 3 units. Backtest at the price when it fires 57.0%, and the only band that also won at the closing number (53.7%)." },
  RLM_T: { name: "RLM totals (stopped)", code: "U", note: "Stopped Nov 23 (owner's call) after 145-167, -34.5u: the total kept moving the RLM way after the signal (CLV +0.6) but the plays still lost. Logged Nov 9-23; no new plays." },
  LATE: { name: "Late gaps (research)", code: "Z", note: "Since Nov 18. The model's gap clears its tier at the current price but did not at the opener: the line moved against the model first. Live Nov 4-17 these lost (totals 75-70, -2.1u; overs 27-32) while gaps already there at the opener made money (totals 76-59, +9.7u), and the backtest only ever bet opener gaps." },
  NOV: { name: "November research", code: "R", note: "Every other November gap (underdogs, unders, spreads of 3-4): logged to learn from, not to bet. In the backtest November underdogs beat the close only 45% of the time and unders lost every season. Plays logged Nov 1-4 under the old model are here too." },
};
const ORDER = ["NOV_OVER", "SPREAD", "TOTAL", "SPREAD_LEAN", "TOTAL_LEAN", "LATE", "RLM_90", "RLM_80", "RLM", "RLM_T", "NOV_FAV", "NOV"];
const RLMS = ["RLM_90", "RLM_80", "RLM"];   // RLM spread tiers (alerts + units since Dec 9 2026); RLM_T = totals, stopped Nov 23
const isRlm = t => RLMS.includes(t) || t === "RLM_T";
const MAIN = ["NOV_OVER", "SPREAD", "TOTAL"];   // "Main plays" (Nov favourites moved to research Nov 8 after 21-32)
const MAIN_FROM = "2026-11-18T13:00";   // the opener rule went live: the Main record starts here, a clean out-of-sample count
const isMain = e => MAIN.includes(e.tier) && String(e.flagged || "") >= MAIN_FROM;
const DT = e => e.tier;
const dtName = k => TIER[k] ? TIER[k].name : k;
const SHOW = ["NOV_OVER", "SPREAD", "TOTAL", "SPREAD_LEAN", "TOTAL_LEAN", "LATE", "RLM_90", "RLM_80", "RLM", "RLM_T", "NOV_FAV", "NOV"];
const UNIT = 10;   // $ per unit, for the paper dollars on Today / Results
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sgn = (v, d = 1) => v == null || isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0$/, "");
const odds = v => v == null ? "" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v));
const line = v => v == null ? "–" : (v === 0 ? "PK" : sgn(v));
const pct = v => v == null ? "–" : (v * 100).toFixed(1) + "%";
const etTxt = s => { try { return new Date(s).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET"; } catch (e) { return s || ""; } };
const etDate = s => { try { return new Date(s).toLocaleDateString("en-CA", { timeZone: "America/New_York" }); } catch (e) { return ""; } };

function favText(g, l) { // home-spread convention -> "Team −x"
  if (l == null || isNaN(l)) return "–";
  if (Math.abs(l) < 0.25) return "Pick'em";
  return l < 0 ? `${g.home} ${sgn(l)}` : `${g.away} ${sgn(-l)}`;
}

// ---------------------------------------------------------------- RLM tab (Dec 9 2026, owner's request)
function renderRLM(S, games, plays, full, H) {
  const R = S.rules || {}, BT = (S.backtest || {}).rlm_bands || [];
  const U = R.rlm_units || { RLM: 0.5, RLM_80: 2, RLM_90: 3 };
  const FROM = R.rlm_ladder_from || "9999";
  const TOP = R.rlm_top || 90, MID = R.rlm_strict || 80, LOW = R.rlm_tickets || 65;
  const band = t => t >= TOP ? "RLM_90" : t >= MID ? "RLM_80" : "RLM";
  const BANDN = { RLM_90: `${TOP}%+`, RLM_80: `${MID}-${TOP - 1}%`, RLM: `${LOW}-${MID - 1}%` };
  const sp = full.filter(e => e.signal === "rlm" && e.market === "spread");
  const tot = full.filter(e => e.signal === "rlm" && e.market === "total");
  const done = rows => rows.filter(e => ["W", "L", "P"].includes(e.status));
  const per1 = e => e.stake ? (e.units || 0) / e.stake : 0;          // result per unit staked
  const rec = rows => { rows = done(rows); const w = rows.filter(e => e.status === "W").length, l = rows.filter(e => e.status === "L").length;
    return { w, l, p: rows.length - w - l, u: rows.reduce((a, e) => a + (e.units || 0), 0), u1: rows.reduce((a, e) => a + per1(e), 0),
             uL: rows.reduce((a, e) => a + per1(e) * (U[band(e.tix)] || 1), 0) }; };
  const wl = r => `${r.w}-${r.l}${r.p ? "-" + r.p : ""}`;
  const winp = r => r.w + r.l ? (100 * r.w / (r.w + r.l)).toFixed(1) + "%" : "–";
  const cls = u => u > 0 ? "pos" : u < 0 ? "neg" : "";
  const usd = u => `${u < 0 ? "−" : u > 0 ? "+" : ""}$${Math.abs(Math.round(u * UNIT)).toLocaleString()}`;
  const um = u => `<span class="${cls(u)}">${sgn(u, 1)}u · ${usd(u)}</span>`;

  // open plays: logged RLM spreads on games that haven't tipped, one card per team backed (top-ups added together)
  const now = Date.now();
  const openE = sp.filter(e => e.status === "open" && new Date(e.kickoff).getTime() > now);
  const byBase = {};
  openE.forEach(e => { (byBase[e.base || e.id] = byBase[e.base || e.id] || []).push(e); });
  const firing = Object.fromEntries(plays.filter(p => p.signal === "rlm").map(p => [p.id, p]));
  const notLogged = plays.filter(p => p.signal === "rlm" && p.market === "spread" && !p.ledger_id && !byBase[p.id]);
  const groups = Object.entries(byBase).map(([base, es]) => ({ base, es: es.sort((a, b) => String(a.flagged).localeCompare(b.flagged)),
    units: es.reduce((a, e) => a + (e.stake || 0), 0), g: games[es[0].game_id], kick: es[0].kickoff }))
    .sort((a, b) => String(a.kick).localeCompare(b.kick));
  const rcard = x => {
    const e0 = x.es[0], last = x.es[x.es.length - 1], p = firing[x.base];
    const mine = x.es.flatMap(e => H.mineOf(e.id));
    const take = `${mine.length ? `<div class="b-mine">✓ You bet ${mine.map(esc).join("; ")}</div>` : ""}
      <div class="b-acts"><button class="b-take" type="button" data-take="${esc(H.takeFor(e0, p, x.units))}">${mine.length ? "Log another bet on this" : `Log bet (${x.units}u = $${Math.round(x.units * UNIT)})`}</button></div>`;
    const ups = x.es.slice(1).map(e => `<div class="logline">Topped up +${e.stake}u at ${esc(e.pick)} ${odds(e.odds)} ${esc(BOOKN[e.book] || e.book)} (${esc(etTxt(e.flagged))}) when ${e.tix}% of tickets were on the other side</div>`).join("");
    const state = p ? `<div class="state ok">Still firing now: ${p.tix}% of tickets on the other side, best now ${esc(p.pick)} ${odds(p.odds)} at ${esc(BOOKN[p.book] || p.book)}</div>`
      : `<div class="state gone">Not firing at the moment (line moved back or the ticket share fell). The logged bet stands.</div>`;
    return `<article class="card rlm" id="rlm-${esc(x.base)}">
      <div class="top"><span class="match">${esc(e0.matchup)} · ${esc(e0.grp || "")}<br>Tips ${esc(etTxt(x.kick))}</span><span class="ucount">${x.units}u</span></div>
      <div><div class="pick">${esc(e0.pick)}</div><div class="price num">${odds(e0.odds)} at ${esc(BOOKN[e0.book] || e0.book)} · fired ${esc(etTxt(e0.flagged))}</div></div>
      <div class="kv"><div><span>Tickets on the other side</span><span class="num">${last.tix}%</span></div>
        <div><span>Money on the other side</span><span class="num">${last.money ?? "–"}%</span></div>
        <div><span>Line moved toward this team</span><span class="num">${last.moved} pt${last.moved === 1 ? "" : "s"}</span></div>
        <div><span>Opener</span><span class="num">${line(e0.opener)}</span></div>
        <div><span>Bets counted</span><span class="num">${last.bets ? Number(last.bets).toLocaleString() : "–"}</span></div>
        <div><span>Band</span><span class="num">${esc(BANDN[band(last.tix)])}</span></div></div>
      ${ups}${take}${String(e0.flagged) < FROM && x.es.length === 1 ? `<div class="logline">Logged before the unit ladder started (Dec 9, 10 AM ET), so it is 1u; if it fires again in a higher band it is topped up to that band's units.</div>` : ""}${state}</article>`;
  };
  const pending = p => { const g = games[p.game_id];
    return `<article class="card rlm"><div class="top"><span class="match">${esc(g.away)} ${g.neutral ? "vs" : "@"} ${esc(g.home)}<br>Tips ${esc(etTxt(g.kickoff_iso))}</span><span class="ucount">${p.stake}u</span></div>
      <div><div class="pick">${esc(p.pick)}</div><div class="price num">${odds(p.odds)} at ${esc(BOOKN[p.book] || p.book)}</div></div>
      <div class="state">Firing now: ${p.tix}% of tickets on the other side, line moved ${p.moved} pt${p.moved === 1 ? "" : "s"}. Logs (and alerts) on the next check.</div></article>`; };
  const n = groups.length + notLogged.length;
  // records
  const lad = rec(sp.filter(e => String(e.flagged) >= FROM)), all = rec(sp), tt = rec(tot);
  const tile = (lab, wlTxt, l2, l3) => `<div class="rec"><span class="lab">${lab}</span><span class="wl num">${wlTxt}</span><span class="sub num">${l2}</span>${l3 ? `<span class="sub num">${l3}</span>` : ""}</div>`;
  const tiles = tile("Since the unit ladder (Dec 9)", wl(lad), um(lad.u), `win ${winp(lad)} · real units`)
    + tile("All RLM spreads (Nov 9 on)", wl(all), um(all.u), `win ${winp(all)} · units as logged`)
    + RLMS.map(k => { const r = rec(sp.filter(e => band(e.tix) === k));
        return tile(`${BANDN[k]} of tickets · ${U[k]}u`, wl(r), `win ${winp(r)} · flat 1u ${sgn(r.u1, 1)}u`, `at ${U[k]}u: ${um(r.uL)}`); }).join("")
    + tile("RLM totals (stopped Nov 23)", wl(tt), um(tt.u), "no new plays");

  // ladder table: backtest (at -110) and live, in units at the current unit sizes
  const W110 = 100 / 110;
  const bt = (k, kind, season) => { const b = BT.find(x => x.tier === k) || {}, c = (season ? (b.seasons || {})[season] || {} : b)[kind];
    if (!Array.isArray(c)) return null; const [w, l, p] = c; return { w, l, p, u1: w * W110 - l, u: (w * W110 - l) * U[k], risk: (w + l + p) * U[k] }; };
  const wlpTxt = r => r ? `${r.w}-${r.l}${r.p ? "-" + r.p : ""}` : "–";
  const pctTxt = r => r && r.w + r.l ? (100 * r.w / (r.w + r.l)).toFixed(1) + "%" : "–";
  const uCell = u => u == null ? `<td class="r">–</td><td class="r">–</td>` : `<td class="r ${cls(u)}"><b>${sgn(u, 1)}u</b></td><td class="r ${cls(u)}">${usd(u)}</td>`;
  const liveB = k => { const r = rec(sp.filter(e => band(e.tix) === k)); return { w: r.w, l: r.l, p: r.p, u: r.uL, u1: r.u1 }; };
  const sum = (rs, f) => rs.reduce((a, r) => a + (r ? f(r) : 0), 0);
  const ladder = RLMS.slice().reverse().map(k => { const f = bt(k, "fire"), c = bt(k, "close"), lv = liveB(k);
    return `<tr><td><b>${esc(BANDN[k])}</b></td><td class="r hl"><b>${U[k]}u</b></td>
      <td class="r">${wlpTxt(f)}</td><td class="r">${pctTxt(f)}</td>${uCell(f && f.u)}
      <td class="r">${wlpTxt(c)}</td><td class="r">${pctTxt(c)}</td>${uCell(c && c.u)}
      <td class="r">${wlpTxt(lv)}</td><td class="r">${pctTxt(lv)}</td>${uCell(lv.u)}</tr>`; }).join("");
  const F = RLMS.map(k => bt(k, "fire")), C = RLMS.map(k => bt(k, "close")), LV = RLMS.map(liveB);
  const totOf = (rs, key) => ({ w: sum(rs, r => r.w), l: sum(rs, r => r.l), p: sum(rs, r => r.p), u: sum(rs, r => r[key]) });
  const totRow = (lab, key, unitTxt) => { const f = totOf(F, key), c = totOf(C, key), lv = totOf(LV, key);
    return `<tr><td><b>${lab}</b></td><td class="r">${unitTxt}</td><td class="r">${wlpTxt(f)}</td><td class="r">${pctTxt(f)}</td>${uCell(f.u)}
      <td class="r">${wlpTxt(c)}</td><td class="r">${pctTxt(c)}</td>${uCell(c.u)}<td class="r">${wlpTxt(lv)}</td><td class="r">${pctTxt(lv)}</td>${uCell(lv.u)}</tr>`; };
  const ladderTot = totRow("All bands, these sizes", "u", "") + totRow("Same plays, flat 1u", "u1", "1u");
  const seasons = [["2023", "2023-24"], ["2024", "2024-25"], ["2025", "2025-26"]].map(([s, lab]) => {
    const f = RLMS.map(k => bt(k, "fire", s)), c = RLMS.map(k => bt(k, "close", s));
    const fu = sum(f, r => r.u), cu = sum(c, r => r.u), f1 = sum(f, r => r.u1);
    return `<tr><td>${lab}</td><td class="r">${sum(f, r => r.w + r.l + r.p).toLocaleString()}</td>${uCell(fu)}${uCell(cu)}<td class="r ${cls(f1)}">${sgn(f1, 1)}u</td></tr>`; }).join("");

  // a play and its top-ups are one bet: they share the owner's bets and one Log bet button for the total stake
  const bet = {};
  sp.concat(tot).filter(e => e.status !== "void").sort((a, b) => String(a.flagged).localeCompare(b.flagged)).forEach(e => { const k = e.base || e.id; (bet[k] = bet[k] || { es: [] }).es.push(e); });
  Object.entries(bet).forEach(([k, b]) => { const e = b.es[0]; b.take = H.takeFor(e, e.status === "open" ? firing[k] : null, b.es.reduce((a, x) => a + (x.stake || 0), 0)); b.mine = b.es.flatMap(x => H.mineOf(x.id)); });

  // result rows: RLM only, bands by the ticket share when the play fired
  const rows = sp.concat(tot).filter(e => e.status !== "void").map(e => ({ id: e.id, date: etDate(e.kickoff), kickoff: etTxt(e.kickoff), sortKey: String(e.kickoff),
    week: e.week, tier: e.market === "total" ? "RLM_T" : band(e.tix), label: e.market === "total" ? "RLM totals" : `RLM ${BANDN[band(e.tix)]}`,
    money: e.market === "spread", inAll: true, status: e.status, units: e.units, stake: e.stake, clv: e.clv, pick: e.pick, matchup: e.matchup,
    odds: odds(e.odds), app: BOOKN[e.book] || e.book, final: e.final, logged: etTxt(e.flagged), playTo: `${e.pick}`,
    now: e.status === "open" ? (firing[e.base || e.id] ? { kind: "ok", text: "Still firing" } : { kind: "gone", text: "Not firing now; the logged bet stands" }) : null,
    take: bet[e.base || e.id].take, topup: bet[e.base || e.id].es[0] !== e, mine: bet[e.base || e.id].mine }));
  rows.push(...MyBets.rows(H.myBets, S.scores || {}, UNIT, null));

  // recent plays
  const recent = sp.filter(e => e.status !== "void").slice().sort((a, b) => String(b.flagged).localeCompare(a.flagged)).slice(0, 60);
  const recentRows = recent.map(e => `<tr><td><span class="pill ${e.status}">${e.status === "open" ? "Pending" : e.status}</span></td><td>${esc(etTxt(e.flagged))}</td>
      <td>${esc(e.matchup)}</td><td><b>${esc(e.pick)}</b></td><td class="r">${odds(e.odds)} ${esc(e.book || "")}</td><td class="r">${e.tix}%</td><td class="r">${e.money ?? "–"}%</td>
      <td class="r">${e.moved}</td><td class="r">${e.stake}u</td><td class="r ${cls(e.units)}">${e.units == null ? "–" : sgn(e.units, 2)}</td>
      <td class="r ${cls(e.units)}">${e.units == null ? "–" : usd(e.units)}</td><td class="muted">${esc(e.final || "")}</td></tr>`).join("");

  const rc = S.recorder;
  const recTxt = rc ? `Recording since ${esc(rc.since ? rc.since.slice(4, 6) + "/" + rc.since.slice(6, 8) : "today")}: ${Number(rc.snapshot_rows || 0).toLocaleString()} ticket-share snapshots
      (${Number(rc.rows_today || 0).toLocaleString()} today, ${rc.run_rows} on the last check) and ${Number(rc.histories || 0).toLocaleString()} full line histories (${rc.run_hist} on the last check).`
    : "Starts with the next check.";

  const html = () => `<div class="rlm-intro">
      <h2>Reverse line movement</h2>
      <p><b>The signal:</b> at least ${LOW}% of the bets (tickets) are on one team, but the DraftKings / FanDuel / BetMGM line has moved ${R.rlm_move || 1}+ point toward the other team since it opened. The board takes the other team at the best of the three books the moment that shows up (checked every 30 minutes) and sends a phone alert.</p>
      <p><b>Units:</b> the heavier the public side, the more often the other team covered at that price in 2023-26, so the units go up with it: ${RLMS.slice().reverse().map(k => `${BANDN[k]} ${U[k]}u`).join(", ")}. If the share later climbs into a higher band, the play is topped up to that band's units at the new price (another alert). Judged on the record at the price when it fired, not on closing-line value.</p>
    </div>
    <div class="records">${tiles}</div>
    <div class="group"><div class="group-head"><h2>Open RLM plays</h2><span class="muted num">${n}</span></div>
      ${n ? `<div class="cards">${groups.map(rcard).join("")}${notLogged.map(pending).join("")}</div>` : `<div class="muted">None right now. Alerts go to your phone the moment one fires.</div>`}</div>
    <div class="group"><div class="group-head"><h2>Unit ladder</h2><p>Backtest: 2023-24 to 2025-26 spreads, at -110. "When it fires" grades at the number when the move first reached 1 point (the best case: past games only keep the opener, the close and the ticket share at tip); "at the close" at the closing number (the worst case). Units and $ use each band's current size ($${UNIT} a unit); live plays logged before the sizes existed are counted at them too, by the ticket share when they fired.</p></div>
      <div class="tbl"><table><thead><tr><th rowspan="2">Tickets on the public side</th><th class="r" rowspan="2">Units</th><th colspan="4">Backtest, bet when it fires</th><th colspan="4">Backtest, bet at the close</th><th colspan="4">Live since Nov 9 (when it fired)</th></tr>
        <tr><th class="r">W-L</th><th class="r">Win %</th><th class="r">Units</th><th class="r">$</th><th class="r">W-L</th><th class="r">Win %</th><th class="r">Units</th><th class="r">$</th><th class="r">W-L</th><th class="r">Win %</th><th class="r">Units</th><th class="r">$</th></tr></thead>
      <tbody>${ladder}${ladderTot}</tbody></table></div>
      <div class="tbl"><table><thead><tr><th>Backtest by season, these sizes</th><th class="r">Plays</th><th class="r">Units (fires)</th><th class="r">$ (fires)</th><th class="r">Units (close)</th><th class="r">$ (close)</th><th class="r">Flat 1u (fires)</th></tr></thead>
      <tbody>${seasons}</tbody></table></div>
      <p class="muted" style="margin:0">Break-even at -110 is 52.4%. Move size didn't matter once the line had moved 1+ point; money share, the CBB model agreeing, home/away and conference didn't help either. Totals RLM lost (stopped Nov 23).</p></div>
    <div class="group"><div class="group-head"><h2>Recent RLM spreads</h2><p>Tickets and money are the public side's shares when the play fired; units won include the stake.</p></div>
      <div class="tbl"><table><thead><tr><th>Result</th><th>Fired</th><th>Game</th><th>Bet</th><th class="r">Price</th><th class="r">Tickets</th><th class="r">Money</th><th class="r">Moved</th><th class="r">Stake</th><th class="r">Units</th><th class="r">$</th><th>Final</th></tr></thead>
      <tbody>${recentRows || `<tr><td colspan="12" class="muted">No RLM plays yet.</td></tr>`}</tbody></table></div></div>
    <div class="group"><div class="group-head"><h2>Data recorder</h2><p>${recTxt} No free source keeps intraday ticket shares, so the board saves them every check, plus each game's full line history before Action Network deletes it (about 3 days after the game). In a few weeks that tests any ticket / move rule at the exact moment it fired.</p></div></div>`;
  const todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const results = { rows, unit: UNIT, today: todayET, week: S.week || 1,
    tiers: [["money", "All RLM spreads"], ["MINE", "My bets"], ["RLM_90", BANDN.RLM_90], ["RLM_80", BANDN.RLM_80], ["RLM", BANDN.RLM], ["RLM_T", "Totals (stopped)"]] };
  return { groups, notLogged, firing, results, html, BANDN, band };
}

function build(S, reg) {
  const page = {};
  const games = Object.fromEntries((S.games || []).map(g => [g.game_id, g]));
  const ledger = Object.fromEntries((S.fullLedger || S.ledger || []).map(e => [e.id, e]));
  const plays = (S.plays || []).filter(p => games[p.game_id])
    .sort((a, b) => ORDER.indexOf(a.tier) - ORDER.indexOf(b.tier) || String(games[a.game_id].kickoff_iso).localeCompare(games[b.game_id].kickoff_iso));
  const full = (S.fullLedger || S.ledger || []).filter(e => e.status !== "void");
  const counters = {};
  plays.forEach(p => { counters[p.tier] = (counters[p.tier] || 0) + 1; p.code = TIER[p.tier].code + counters[p.tier]; });
  const mplays = plays.filter(p => !isRlm(p.tier));
  // My bets hooks (site/logbet.js + site/mybets.js): the owner's bets (published + saved on this
  // phone but not recorded yet, minus ones just removed), a "Log bet" panel registered per play, a redraw after a save
  const goneIds = LogBet.removed();
  const myBets = (S.myBets || []).filter(b => !goneIds.has(b.id)).concat(LogBet.pending("CBB", S.myBets || []));
  const mineBy = {};
  myBets.forEach(b => (mineBy[b.play] = mineBy[b.play] || []).push(`$${b.amount} at ${b.line != null ? line(b.line) + " " : ""}${odds(b.odds)} ${b.book}${b.syncing ? " (saving)" : ""}`));
  // scores.json only has games with a logged bet. For the other settled RLM plays the score comes from the play itself, so a bet
  // logged after the game is graded at once. Home / away follow the final (ESPN can swap them), matched by the backed team's name
  const past = {};
  full.filter(e => isRlm(e.tier) && ["W", "L", "P"].includes(e.status)).forEach(e => {
    const m = /^(.*) (\d+) - (.*) (\d+)$/.exec(e.final || ""); if (!m) return;
    const s = past[e.game_id] = past[e.game_id] || { away: m[1], home: m[3], away_pts: +m[2], home_pts: +m[4], away_eid: 0, home_eid: 0, close_spread: null, close_total: null };
    if (e.market === "total") { s.close_total = e.close ?? s.close_total; return; }
    const home = String(e.pick).replace(/\s(PK|[-+][\d.]+)$/, "") === s.home;
    if (e.team_eid != null) s[home ? "home_eid" : "away_eid"] = e.team_eid;
    if (e.close != null) s.close_spread = home ? e.close : -e.close;
  });
  S.scores = Object.assign(past, S.scores);
  const { takes, edits, flagplays } = reg;   // Log bet / Edit / Not available buttons, shared by all boards
  let nKey = 0;
  const H = {
    myBets, mineOf: id => mineBy[id] || [],
    editKey: b => { const k = "cbb-e" + (++nKey); edits[k] = b; return k; },
    takeFor: (e, p, units) => {   // p: the play firing now (its price), else the logged one
      const g = games[e.game_id] || S.scores[e.game_id], k = "cbb-t" + (++nKey);
      const [away, home] = g ? [g.away, g.home] : String(e.matchup || "").split(/ @ | vs /);
      const side = g && e.team_eid != null ? (+e.team_eid === +g.home_eid ? "home" : "away") : e.side;
      const x = p || e;
      takes[k] = { board: "CBB", play: e.id, game_id: e.game_id, matchup: e.matchup, away, home, kickoff: e.kickoff, kickoffTxt: etTxt(e.kickoff),
                   market: e.market, side, line: x.line, odds: x.odds, book: x.book, amount: Math.round((units || e.stake || 1) * UNIT),
                   pickLabel: x.pick, boardLine: e.line, boardTxt: `${e.pick} ${odds(e.odds)} ${BOOKN[e.book] || e.book}` };
      return k;
    },
  };
  const rlm = renderRLM(S, games, plays, full, H);
  page.rlm = rlm.html;
  // plays panel
  const le = p => ledger[p.ledger_id || p.id];
  const card = p => {
    const g = games[p.game_id], e = le(p);
    const mk = p.signal === "rlm"
      ? `<div><span>Tickets on the other side</span><span class="num">${p.tix}%</span></div>
         <div><span>Money on the other side</span><span class="num">${p.money ?? "–"}%</span></div>
         <div><span>Line moved away from them</span><span class="num">${p.moved} pts</span></div>
         <div><span>Opener</span><span class="num">${p.market === "total" ? p.opener : line(p.opener)}</span></div>
         <div><span>Bets counted</span><span class="num">${p.bets ?? "–"}</span></div>`
      : p.market === "spread"
      ? `<div><span>Model</span><span class="num">${esc(favText(g, g.model_line))}</span></div>
         <div><span>Gap</span><span class="num">${p.edge} pts</span></div>
         <div><span>Playable to</span><span class="num">${esc(p.team)} ${line(p.limit)}</span></div>
         <div><span>Opener</span><span class="num">${esc(favText(g, g.open_line))}</span></div>
         <div><span>Gap at the opener</span><span class="num">${p.gap_open == null ? "–" : sgn(p.gap_open) + " pts"}</span></div>
         <div><span>Results model</span><span class="num">${esc(favText(g, g.model_pts))}</span></div>
         <div><span>Market model</span><span class="num">${esc(favText(g, g.model_mkt))}</span></div>`
      : `<div><span>Model total</span><span class="num">${g.model_total ?? "–"}</span></div>
         <div><span>Gap</span><span class="num">${p.edge} pts</span></div>
         <div><span>Playable to</span><span class="num">${p.side === "over" ? "Over " + p.limit : "Under " + p.limit}</span></div>
         <div><span>Opener</span><span class="num">${g.open_total ?? "–"}</span></div>
         <div><span>Gap at the opener</span><span class="num">${p.gap_open == null ? "–" : sgn(p.gap_open) + " pts"}</span></div>
         <div><span>Results model</span><span class="num">${g.total_pts ?? "–"}</span></div>
         <div><span>Market model</span><span class="num">${g.total_mkt ?? "–"}</span></div>`;
    const log = e ? (e.status === "open" ? `Logged ${esc(etTxt(e.flagged))} at ${esc(e.pick)} ${odds(e.odds)} (${esc(e.book)})`
      : e.status === "void" ? `<span class="pill void">Void</span> ${esc(e.note || "")}`
      : `<span class="pill ${e.status}">${e.status}</span> ${sgn(e.units, 2)}u · ${esc(e.final || "")}${e.clv != null ? " · CLV " + sgn(e.clv) : ""}`)
      : "Not logged yet (logs on the next check)";
    return `<article class="card" id="${esc(p.code || p.id)}">
      <div class="top"><span class="match">${esc(g.away)} ${g.neutral ? "vs" : "@"} ${esc(g.home)} · ${esc(g.grp)}<br>${esc(etTxt(g.kickoff_iso))}${g.notes ? " · " + esc(g.notes) : ""}</span>
        <span class="pill ${p.tier}">${p.code}</span></div>
      <div><div class="pick">${esc(p.pick)}</div><div class="price num">${odds(p.odds)} at ${BOOKN[p.book] || esc(p.book)}</div></div>
      <div class="kv">${mk}</div>
      <div class="logline">${log}</div></article>`;
  };
  page.plays = () => ORDER.filter(t => !isRlm(t)).sort((a, b) => plays.some(p => p.tier === b) - plays.some(p => p.tier === a)).map(t => {
    const ps = plays.filter(p => p.tier === t);
    return `<div class="group"><div class="group-head"><h2>${TIER[t].name}</h2><span class="muted num">${ps.length}</span><p>${TIER[t].note}</p></div>
      ${ps.length ? `<div class="cards">${ps.map(card).join("")}</div>` : `<div class="muted">None at current prices.</div>`}</div>`;
  }).join("");

  // result rows for the model's plays: every logged play on its game's Eastern date
  const anyPlay = {};
  plays.forEach(p => { anyPlay[p.ledger_id || p.id] = p; });
  const playTo = (e, p) => {
    const lim = p && p.tier === e.tier && p.limit != null ? p.limit : e.limit;
    if (e.market === "total") return `${e.side === "over" ? "Over" : "Under"} ${lim ?? e.line}`;
    return `${String(e.pick).replace(/\s(PK|[-+][\d.]+)$/, "")} ${line(lim ?? e.line)}`;
  };
  const nowOf = (g, p) => !g ? { kind: "live", text: "Tipped off, result pending" }
    : !p ? { kind: "gone", text: "No longer a play at current prices" }
    : { kind: "ok", text: `Still a play: ${p.pick} ${odds(p.odds)} at ${BOOKN[p.book] || p.book}` };
  const trackRows = (S.fullLedger || S.ledger || []).filter(e => e.status !== "void").map(e => {
    const p = anyPlay[e.id] && anyPlay[e.id].tier === e.tier ? anyPlay[e.id] : null;
    return { id: e.id, date: etDate(e.kickoff), kickoff: etTxt(e.kickoff), sortKey: String(e.kickoff), week: e.week, tier: DT(e),
             label: dtName(DT(e)), money: isMain(e), status: e.status, units: e.units, stake: e.stake,
             clv: e.clv, pick: e.pick, matchup: e.matchup, odds: odds(e.odds), app: BOOKN[e.book] || e.book, final: e.final, logged: etTxt(e.flagged),
             playTo: playTo(e, p), now: e.status === "open" ? nowOf(games[e.game_id], p) : null };
  });
  const todayET = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  // paper board: open on every play (the main tiers only start in December)
  const paper = { rows: trackRows, unit: UNIT, today: todayET, week: S.week || 1,
    tiers: [["money", "Main plays"], ...SHOW.map(k => [k, dtName(k)]), ["all", "All plays"]] };

  // all games
  const flagged = new Set(plays.map(p => p.game_id));
  const bk = (g, k) => { const v = g.books?.[k]; return v && v.sp_home != null ? `${line(v.sp_home)} <span class="muted">${odds(v.sp_home_odds)}</span>` : "–"; };
  const bt = (g, k) => { const v = g.books?.[k]; return v && v.tot != null ? v.tot : "–"; };
  page.games = () => `<p class="muted" style="margin:0">Spreads are for the home team (negative = home favored). Model = the blend (average of the results model and the market-ratings model). Highlighted rows have a play.</p>
    <div class="tbl"><table><thead><tr><th>Matchup</th><th>Tip</th><th class="r">Model</th><th class="r">Opener</th><th class="r">DK</th><th class="r">FD</th><th class="r">MGM</th><th class="r">Model total</th><th class="r">Opener</th><th class="r">DK</th><th class="r">FD</th><th class="r">MGM</th></tr></thead><tbody>
    ${(S.games || []).map(g => `<tr class="${flagged.has(g.game_id) ? "flag" : ""}"><td>${esc(g.away)} ${g.neutral ? "vs" : "@"} <b>${esc(g.home)}</b> <span class="muted">${esc(g.grp)}</span>${g.suspect ? ` <span class="muted" title="Gap too big to log: usually news the model can't see">⚠ ${esc(g.suspect.join(", "))}</span>` : ""}</td>
      <td class="muted">${esc(etTxt(g.kickoff_iso))}</td><td class="r">${line(g.model_line)}</td><td class="r">${line(g.open_line)}</td>
      <td class="r">${bk(g, "DK")}</td><td class="r">${bk(g, "FD")}</td><td class="r">${bk(g, "MGM")}</td>
      <td class="r">${g.model_total ?? "–"}</td><td class="r">${g.open_total ?? "–"}</td><td class="r">${bt(g, "DK")}</td><td class="r">${bt(g, "FD")}</td><td class="r">${bt(g, "MGM")}</td></tr>`).join("")}
    </tbody></table></div>`;
  // openers: is Action's opener (what the backtest used) a number DK / FD / BetMGM actually post?
  const sn = S.seen || {}, sb = sn.books || {};
  const srow = (bkey, mk) => { const x = (sb[bkey] || {})[mk]; return x ? `<tr><td>${BOOKN[bkey]}</td><td>${mk === "sp" ? "Spread" : "Total"}</td><td class="r">${x.n}</td>
      <td class="r">${pct(x.same_as_opener)}</td><td class="r">${x.avg_diff}</td><td class="r">${x.moved}</td><td class="r">${x.avg_move ?? "–"}</td><td class="r">${x.move_left ?? "–"}</td></tr>` : ""; };
  const srows = ["DK", "FD", "MGM"].flatMap(k => [srow(k, "sp"), srow(k, "tot")]).join("");
  page.openers = () => `<div class="prose"><p>The backtest measured CLV from Action Network's opener. This tab checks whether our books post that number: for every finished game where the board saw a book post its first line, how often it matched the opener, and how much of the opener-to-close move was still left at that first line (games that moved 1+ points). If "move left" is close to the average move, the backtest's edge is there to take; if it is near zero, the books open where the market closes.</p>
    <p class="muted">${sn.games || 0} finished games tracked so far.</p></div>
    ${srows ? `<div class="tbl"><table><thead><tr><th>Book</th><th>Market</th><th class="r">Games</th><th class="r">First = opener</th><th class="r">Avg gap to opener</th><th class="r">Moved 1+</th><th class="r">Avg move</th><th class="r">Move left at first line</th></tr></thead><tbody>${srows}</tbody></table></div>`
      : `<div class="muted">Nothing yet: fills in as games finish.</div>`}`;

  // ratings
  page.ratings = () => `<p class="muted" style="margin:0">Points better than an average D1 team on a neutral floor. Blend = average of the results model (points scored) and the market model (what earlier games' closing lines implied), each refit from this season's games and pulled toward last season. ${S.model ? `${S.model.games_used} games played so far; home court worth ${S.model.home_court} pts.` : ""}</p>
    <div class="tbl"><table><thead><tr><th class="r">#</th><th>Team</th><th>Conf</th><th class="r">Blend</th><th class="r">Results</th><th class="r">Market</th><th class="r">Games</th></tr></thead><tbody>
    ${(S.ratings || []).map(r => `<tr><td class="r">${r.rank}</td><td>${esc(r.team)}</td><td class="muted">${esc(r.conf)}</td><td class="r"><b>${sgn(r.net)}</b></td><td class="r">${sgn(r.pts)}</td><td class="r">${sgn(r.mkt)}</td><td class="r">${r.gp}</td></tr>`).join("")}</tbody></table></div>`;

  // how it works
  const B = S.backtest || {}, R = S.rules || {};
  page.how = () => `<div class="prose">
    <h2>Paper only</h2>
    <p>Nothing here is a bet yet. Every play is tracked at 1 unit so the model can earn a live record; which plays (if any) become money tiers is the owner's call once the live CLV is in.</p>
    <h2>What the model does</h2>
    <p>Two ratings for every D1 team, refit each run from this season's finished games (older games count less) and pulled toward last season's final ratings and the team's conference. The <b>results model</b> rates teams on points scored and allowed. The <b>market model</b> rates them on the points earlier games' closing lines expected them to score. The board uses the average of the two (the blend), compared with the current DraftKings, FanDuel and BetMGM prices; the best of the three is logged.</p>
    <p><b>Two corrections since Nov 4.</b> The ratings are pulled toward their priors, so raw margins run about 7% too narrow and the model kept backing big underdogs: margins are multiplied by ${S.model ? S.model.margin_scale.toFixed(3) : "about 1.06"} (fitted on past seasons). The model's scoring level can also drift from the market's (this season it opened about 5 points under the books, so it backed nearly every under): totals are measured against the market, minus the model's average gap to the opening totals over the last ${R.level_days} days${S.model && S.model.total_level != null ? ` (now ${sgn(S.model.total_level)} pts)` : ""}.</p>
    <h2>Rules</h2>
    <ul><li>November: main plays are favourites with a spread gap of ${R.spread}+ and overs with a total gap of ${R.total_lean}+; other gaps of ${R.spread_lean}+ / ${R.total_lean}+ are logged as research.</li>
      <li>December on: spreads ${R.spread_lean}-${R.spread} and ${R.spread}+, totals ${R.total_lean}-${R.total} and ${R.total}+, either side.</li>
      <li>Spread gaps of ${R.max_spread}+ and total gaps of ${R.max_total}+ are not logged (usually news the model can't see). No prices worse than ${R.worst_odds}. A book ${R.stale_spread}+ points off the market (spread) or ${R.stale_total}+ (total) is ignored as stale.</li>
      <li>A play logged in a lower tier that later clears a higher one is logged again at the new price.</li>
      <li>Opener rule (since Nov 18): a model play keeps its tier only if the gap also clears it against Action's opener (DraftKings' first number 89% of the time); otherwise it logs as a Late gap.</li>
      <li>RLM (its own tab, phone alerts since Dec 9): ${R.rlm_tickets}%+ of tickets on one side (at least ${R.rlm_min_bets} bets counted) and the DK / FD / BetMGM line moved ${R.rlm_move}+ point the other way from the opener. Units by the ticket share when it fires: ${R.rlm_tickets}-${R.rlm_strict - 1}% ${(R.rlm_units || {}).RLM ?? 0.5}u, ${R.rlm_strict}-${R.rlm_top - 1}% ${(R.rlm_units || {}).RLM_80 ?? 2}u, ${R.rlm_top}%+ ${(R.rlm_units || {}).RLM_90 ?? 3}u. Tracked separately from the model's plays.</li></ul>
    <h2>What the backtest found (corrected model, 2023-24 to 2025-26, research/EDGE.md)</h2>
    <ul><li>${esc(B.spread)}</li><li>${esc(B.total)}</li><li>${esc(B.nov)}</li><li>${esc(B.rlm)}</li><li>${esc(B.opener)}</li></ul>
    <p>${esc(B.caveat)}</p>
    <p>Live CLV here is measured from the best of three books, so it also includes the value of shopping for the best number; the backtest's CLV was from the single opener. Compare the Openers tab before reading too much into either.</p>
  </div>`;
  // the money plays: open RLM spreads, one per team backed (top-ups added together), then signals that log on the next check
  const price = x => ({ pick: x.pick, odds: odds(x.odds), app: BOOKN[x.book] || x.book });
  const why = x => [["Tickets", `${x.tix}% on the other side`], ["Money", x.money == null ? "" : `${x.money}% on the other side`], ["Line moved", `${x.moved} pt${x.moved === 1 ? "" : "s"} toward this team`]];
  const open = rlm.groups.map(x => { const e = x.es[0], last = x.es[x.es.length - 1], p = rlm.firing[x.base];
      return { ...price(e), label: `RLM ${rlm.BANDN[rlm.band(last.tix)]}`, stake: x.units, matchup: e.matchup, kickoff: etTxt(x.kick), sortKey: x.kick, logged: etTxt(e.flagged),
               cur: p ? { ...price(p), stake: x.units } : null, facts: [...why(last), ["Opener", line(e.opener)], ...x.es.slice(1).map(t => ["Topped up", `+${t.stake}u at ${t.pick} ${odds(t.odds)} ${BOOKN[t.book] || t.book}`])],
               now: p ? { kind: "ok", text: `Still firing: ${p.tix}% of tickets on the other side, best now ${p.pick} ${odds(p.odds)} at ${BOOKN[p.book] || p.book}` }
                 : { kind: "hold", text: "Not firing right now (the line moved back or the ticket share fell). The logged bet stands." },
               take: H.takeFor(e, p, x.units), mine: x.es.flatMap(t => H.mineOf(t.id)) }; })
    .concat(rlm.notLogged.map(p => { const g = games[p.game_id]; return { ...price(p), label: "RLM", stake: p.stake, matchup: `${g.away} ${g.neutral ? "vs" : "@"} ${g.home}`,
      kickoff: etTxt(g.kickoff_iso), sortKey: g.kickoff_iso, logged: null, cur: { ...price(p), stake: p.stake }, facts: why(p), now: { kind: "ok", text: "Firing now. It logs and alerts on the next check." } }; }));
  const bets = { unit: UNIT, open, emptyOpen: "Nothing has fired for the games ahead. Tickets and lines are checked every 30 minutes, and your phone gets an alert the moment one fires." };
  return { S, page, bets, results: rlm.results, paper, myBets, editKey: H.editKey, openPaper: plays.filter(p => !isRlm(p.tier)).length, tierNote: t => (TIER[t] || {}).note,
           tierTitle: t => (TIER[t] || {}).name || t };
}
return { key: "cbb", code: "CBB", name: "College basketball", short: "CBB", unit: UNIT, build };
})();
