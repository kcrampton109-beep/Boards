/* My bets, shared by every board: the owner's own bets, graded from the board's scores.json at the owner's own line and odds.
   A bet is logged with site/logbet.js; .github/workflows/mybets.yml saves it and republishes the board's mybets.json.
     MyBets.grade(bet, scores)                 {status: open | W | L | P, profit ($), clv (pts), final}
     MyBets.rows(bets, scores, unit, weekOf)   the bets as result rows (tier "MINE")
     MyBets.vsBoard(bet)                       points better (+) or worse than the board's logged line
   site/app.js draws the My bets tab. */
(function () {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sgn = (v, d = 1) => v == null || isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0+$/, "");
  const cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "";
  const usd = v => v == null || isNaN(v) ? "–" : (v < 0 ? "−$" : v > 0 ? "+$" : "$") + Math.abs(v).toFixed(2).replace(/\.00$/, "");
  const odds = v => v == null ? "" : (v > 0 ? "+" : "−") + Math.abs(Math.round(v));
  const line = v => v == null ? "" : Math.abs(v) < 0.25 ? "PK" : sgn(v);
  const payout = o => o > 0 ? o / 100 : 100 / Math.abs(o);
  const etDate = s => { if (!s) return ""; const t = new Date(String(s).replace(" ", "T")); return isNaN(t) ? "" : t.toLocaleDateString("en-CA", { timeZone: "America/New_York" }); };
  const etTxt = s => { if (!s) return ""; const t = new Date(String(s).replace(" ", "T")); return isNaN(t) ? String(s)
    : t.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET"; };

  function legResult(l, s, teaser) {
    const hp = s.home_pts, ap = s.away_pts;
    let r;
    if (l.market === "total") r = (hp + ap - l.line) * (l.side === "over" ? 1 : -1);
    else { const m = l.side === "home" ? hp - ap : ap - hp; r = l.market === "moneyline" ? m : m + l.line + (teaser ? 6 : 0); }
    return r > 0 ? "W" : r < 0 ? "L" : "P";
  }

  function grade(b, scores) {
    if (!b.market) return { status: "open", unlinked: true };
    const teaser = b.market === "teaser";
    const legs = teaser ? (b.legs || []).map(l => Object.assign({ market: "spread" }, l)) : [{ game_id: b.game_id, market: b.market, side: b.side, line: b.line, team_eid: b.team_eid }];
    // CBB: ESPN can swap home / away after a game is listed, so a bet that names its team is graded by that team
    const sideOf = (l, s) => l.team_eid != null && s.home_eid != null && l.market !== "total" ? (+l.team_eid === +s.home_eid ? "home" : "away") : l.side;
    const res = [], finals = [];
    for (const l of legs) {
      const s = scores[String(l.game_id)];
      if (!s) return { status: "open" };
      res.push(legResult(Object.assign({}, l, { side: sideOf(l, s) }), s, teaser));
      finals.push(`${s.away} ${s.away_pts} - ${s.home} ${s.home_pts}`);
    }
    const status = res.includes("L") ? "L" : res.every(r => r === "W") ? "W" : "P";
    const profit = status === "W" ? b.amount * payout(b.odds) : status === "L" ? -b.amount : 0;
    let clv = null;
    const s = scores[String(b.game_id)];
    if (s && b.market === "spread" && s.close_spread != null) clv = b.line - (sideOf(legs[0], s) === "home" ? s.close_spread : -s.close_spread);
    if (s && b.market === "total" && s.close_total != null) clv = b.side === "under" ? b.line - s.close_total : s.close_total - b.line;
    return { status, profit, clv, final: finals.join(" · ") };
  }

  // points better (+) or worse (−) than the line the board logged for the same play
  const vsBoard = b => b.board_line == null || b.line == null || !(b.market === "spread" || b.market === "total") ? null
    : (b.line - b.board_line) * (b.side === "over" ? -1 : 1);
  const price = b => `${b.line != null && b.market !== "teaser" ? (b.market === "total" ? b.line + " " : "") : ""}${odds(b.odds)}`;

  function rows(bets, scores, unit, weekOf) {
    return (bets || []).map(b => {
      const g = grade(b, scores), legs = b.legs || [];
      const ko = b.market === "teaser" && legs.length ? legs.map(l => l.kickoff).sort().pop() : b.kickoff;
      return { id: "mine-" + b.id, date: etDate(ko) || etDate(b.logged), kickoff: etTxt(ko), sortKey: String(ko || b.logged),
               week: weekOf ? weekOf(b) : null, tier: "MINE", label: "My bet", money: false, inAll: false, status: g.status,
               units: g.status === "open" ? null : g.profit / unit, stake: b.amount / unit, clv: g.clv, pick: b.pick, matchup: b.matchup,
               odds: odds(b.odds), app: b.book, final: g.final, logged: etTxt(b.logged) };
    });
  }

  // the day a bet counts on: its (last) game's Eastern date
  const day = b => etDate((b.legs || []).length && b.market === "teaser" ? b.legs.map(l => l.kickoff).sort().pop() : b.kickoff) || etDate(b.logged);

  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-disconnect]");
    if (t && typeof LogBet !== "undefined" && confirm("Disconnect this phone from GitHub? You'd paste the key again to log bets.")) {
      LogBet.disconnect(); if (window.__afterLog) window.__afterLog(); }
  });
  window.MyBets = { grade, rows, vsBoard, day, odds, etTxt };
})();
