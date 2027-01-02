/* The site: opening page, then one app for all three boards. site/boards/<board>.js turns each board's published data into
   bets / rows / research pages; this file only draws them. Address: #<all|nfl|cfb|cbb>/<picks|record|mine|lab>[/<page>[/<type>]]
   (pages: Research's, mine/past = log a past bet, record/mine = Record with the owner's own bets).
   Alerts and old links (/cfb/, /nfl/, /cbb/#rlm) land on that sport's picks and skip the opening page. */
(function () {
  const KEYS = ["nfl", "cfb", "cbb"], B = window.BOARDS, UNIT = 10;
  const TABS = [["picks", "Picks", "M4 6h16M4 12h16M4 18h10"], ["record", "Record", "M3 17l6-6 4 4 8-9"],
                ["mine", "My bets", "M5 4h14v16l-3-2-4 2-4-2-3 2z"], ["lab", "Research", "M9 3h6M10 3v6l-5 10h14L14 9V3"]];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sgn = (v, d = 1) => v == null || isNaN(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d).replace(/\.0+$/, "");
  const usd = (v, d = 2) => v == null || isNaN(v) ? "–" : (Math.abs(v) < .005 ? "" : v < 0 ? "−" : "+") + "$"
    + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\.00$/, "");
  const cash = v => usd(Math.abs(v)).replace("+", "") || "$0";
  const cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "";
  const minus = s => String(s ?? "").replace(/(^|[\s(])-(?=\d)/g, "$1−");
  const pct = (v, d = 0) => v == null ? "–" : (100 * v).toFixed(d) + "%";
  const many = (n, one, more) => `${n} ${n === 1 ? one : more || one + "s"}`;
  const GRADED = new Set(["W", "L", "P"]);
  const word = { W: "Won", L: "Lost", P: "Push" };

  // ---------------------------------------------------------------- dates (everything in Eastern time)
  const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const etDay = t => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const today = () => etDay(Date.now());
  const shift = (d, n) => { const t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dayName = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, o));
  const md = d => d ? dayName(d, { month: "short", day: "numeric" }) : "";
  // a kickoff as {day, time, sort}: ISO text, or the boards' "Sun Dec 20, 1:00 PM ET" / "Fri Dec 18 11:00 AM ET"
  function when(...xs) {
    for (const x of xs) {
      const s = String(x || "");
      if (/^\d{4}-\d\d-\d\d[T ]/.test(s)) {
        const t = new Date(s.replace(" ", "T"));
        if (!isNaN(t)) return { day: etDay(t), sort: t.getTime(), time: t.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) };
      }
      const m = /([A-Z][a-z]{2}) (\d{1,2}),? (\d{1,2}):(\d\d) ([AP])M/.exec(s);
      if (m && MON[m[1]] != null) {
        const now = new Date(), mo = MON[m[1]], h = (+m[3] % 12) + (m[5] === "P" ? 12 : 0);
        const y = now.getFullYear() + (mo + 6 < now.getMonth() ? 1 : mo - 6 > now.getMonth() ? -1 : 0);
        const day = `${y}-${String(mo + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
        return { day, sort: Date.parse(`${day}T${String(h).padStart(2, "0")}:${m[4]}:00-05:00`), time: `${+m[3]}:${m[4]} ${m[5]}M` };
      }
    }
    return { day: "", time: "", sort: 9e15 };
  }
  const dayTitle = d => !d ? "Open" : d === today() ? "Today" : d === shift(today(), 1) ? "Tomorrow"
    : d < shift(today(), 7) && d > today() ? dayName(d, { weekday: "long" }) : dayName(d, { weekday: "long", month: "short", day: "numeric" });

  // ---------------------------------------------------------------- data
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
                  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const raw = {};
  let data = {}, loadedAt = 0, loading = true;
  async function grab(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  async function loadBoard(k) {
    const [st, led, my, fl, sc] = await Promise.allSettled(["state", "ledger", "mybets", "flags", "scores"].map(f => k === "cbb" && f === "flags" ? Promise.reject() : grab(`${k}/${f}.json`)));   // CBB has no flags
    const S = st.status === "fulfilled" ? st.value : { bad: (st.reason && st.reason.message) || "unreadable data" };
    const put = (n, r) => { if (r.status === "fulfilled") S[n] = r.value; };
    put("fullLedger", led); put("myBets", my); put("flags", fl); put("scores", sc);
    raw[k] = S;
  }
  // "money" = the rows each board counts as real-money plays; "mine" = the owner's own bets as rows
  function build() {
    const reg = { takes: window.__takes = {}, edits: window.__edits = {}, flagplays: window.__flagplays = {} };
    data = {};
    KEYS.forEach(k => {
      if (!raw[k]) return;
      try {
        const d = B[k].build(raw[k], reg);
        d.results.rows.forEach(r => { r.board = k; });
        d.money = d.results.rows.filter(r => r.money && r.tier !== "MINE");
        d.mine = d.results.rows.filter(r => r.tier === "MINE");
        data[k] = d;
      } catch (e) {
        console.error(k, e);
        data[k] = { S: raw[k], broken: e.message || "unreadable data", money: [], mine: [], myBets: [], bets: { open: [] }, results: { rows: [], tiers: [] }, page: {},
                    editKey: () => "", tierNote: () => "", tierTitle: t => t, openPaper: 0 };
      }
    });
  }
  async function load() {
    await Promise.all(KEYS.map(k => loadBoard(k).then(() => { build(); draw(true); cover(); })));
    loading = false; loadedAt = Date.now();
    if (KEYS.every(k => !data[k].broken && !raw[k].bad))   // next visit shows the line at once, before the data arrives
      store.set("mp-cover", { pts: series(money("all")).map(p => [p[0], Math.round(p[1] * 100) / 100]), n: $("cover-n").textContent, day: today() });
  }
  window.__afterLog = () => { build(); draw(true); cover(); };   // after a bet is logged, edited or removed, or a play is flagged
  document.addEventListener("visibilitychange", () => {          // coming back to the page after a while: fresh prices
    if (!document.hidden && !loading && Date.now() - loadedAt > 3e5 && !document.body.classList.contains("lb-open")) { loading = true; load(); } });

  const on = sp => KEYS.filter(k => (sp === "all" || sp === k) && data[k]);
  const ready = sp => sp === "all" ? KEYS.every(k => data[k]) : !!data[sp];
  const money = sp => on(sp).flatMap(k => data[k].money);
  const graded = rows => rows.filter(r => GRADED.has(r.status));
  const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
  function stats(rows) {
    const g = graded(rows), n = s => g.filter(r => r.status === s).length, w = n("W"), l = n("L");
    const units = sum(g, r => +r.units || 0), risk = sum(g.filter(r => r.status !== "P"), r => +r.stake || 0);
    const clv = g.map(r => r.clv).filter(v => v != null && !isNaN(v));
    return { n: g.length, w, l, p: n("P"), units, usd: units * UNIT, risk, roi: risk ? units / risk : null, win: w + l ? w / (w + l) : null,
             clv: clv.length ? sum(clv, v => v) / clv.length : null, beat: clv.length ? clv.filter(v => v > 0).length / clv.length : null };
  }
  const rec = s => `${s.w}-${s.l}${s.p ? "-" + s.p : ""}`;
  // running profit in $ by game day: [[day, total], ...]
  function series(rows) {
    const by = {}; graded(rows).forEach(r => { if (r.date) by[r.date] = (by[r.date] || 0) + (+r.units || 0) * UNIT; });
    let t = 0; const out = Object.keys(by).sort().map(d => [d, t += by[d]]);
    return out.length ? [[shift(out[0][0], -1), 0], ...out] : [];
  }

  // ---------------------------------------------------------------- the profit line
  function shape(pts, w, h, pad) {
    const t = d => Date.parse(d), a = t(pts[0][0]), b = Math.max(t(pts[pts.length - 1][0]), a + 864e5), v = pts.map(p => p[1]), lo = Math.min(0, ...v), hi = Math.max(0, ...v);
    const y = x => pad + (1 - (x - lo) / (hi - lo || 1)) * (h - pad * 2), xy = pts.map(([d, u]) => [(t(d) - a) / (b - a) * w, y(u)]);
    return { xy, zero: y(0), d: "M" + xy.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") };
  }
  function coverLine() {
    const e = $("cover-line"), w = e.clientWidth, h = e.clientHeight, old = store.get("mp-cover", null);
    const pts = ready("all") ? series(money("all")) : old ? old.pts : [];
    if (pts.length < 2 || !w) { e.innerHTML = ""; return; }
    const s = shape(pts, w, h * .94, h * .05);
    e.setAttribute("viewBox", `0 0 ${w} ${h}`);
    e.innerHTML = `<path d="${s.d}H${w + 2}V${h + 2}H0Z"/>`;
  }
  // drag a finger (or the mouse) along the line to read the total on any day
  function chart(pts) {
    const e = $("chart"); if (!e) return;
    const w = e.clientWidth, h = e.clientHeight; if (!w || pts.length < 2) return;
    const s = shape(pts, w - 8, h, 9), end = s.xy[s.xy.length - 1], num = $("num"), sub = $("num-sub"), n0 = num.innerHTML, s0 = sub.innerHTML;
    e.setAttribute("viewBox", `0 0 ${w} ${h}`);
    e.innerHTML = `<path class="c0" d="M0 ${s.zero}H${w}"/><path class="cl" d="${s.d}"/><path class="cx" d=""/><circle class="cd" cx="${end[0]}" cy="${end[1]}" r="6"/>`;
    const dot = e.querySelector(".cd"), cx = e.querySelector(".cx"), put = p => { dot.setAttribute("cx", p[0]); dot.setAttribute("cy", p[1]); };
    const move = ev => {
      const x = ev.clientX - e.getBoundingClientRect().left; let i = 0;
      s.xy.forEach((p, j) => { if (Math.abs(p[0] - x) < Math.abs(s.xy[i][0] - x)) i = j; });
      put(s.xy[i]); cx.setAttribute("d", `M${s.xy[i][0]} 0V${h}`);
      num.textContent = usd(pts[i][1], 0); sub.textContent = `through ${dayName(pts[i][0], { month: "long", day: "numeric" })}`;
    };
    const back = () => { put(end); cx.setAttribute("d", ""); num.innerHTML = n0; sub.innerHTML = s0; };
    e.onpointermove = e.onpointerdown = move; e.onpointerleave = e.onpointercancel = back;
    e.onpointerup = ev => { if (ev.pointerType !== "mouse") back(); };
  }
  let chartPts = [];
  function head(num, sub, pts) {
    chartPts = pts;
    return `<div class="head"><p class="num" id="num">${num}</p><p id="num-sub">${sub}</p></div>`
      + (pts.length > 1 ? `<svg class="chart" id="chart" role="img" aria-label="Profit line: ${num} since ${md(pts[0][0])}"></svg>
        <div class="ax"><span>${md(pts[0][0])}</span><span>${pts[pts.length - 1][0] === today() ? "Today" : md(pts[pts.length - 1][0])}</span></div>` : "");
  }

  // ---------------------------------------------------------------- shared pieces
  const facts = rows => `<dl class="facts">${rows.filter(r => r && r[1]).map(([k, v, c]) => `<div><dt>${esc(k)}</dt><dd class="${c || ""}">${esc(minus(v))}</dd></div>`).join("")}</dl>`;
  const opened = new Set();   // rows the viewer opened: kept open when the view is redrawn
  const fold = (id, c, top, body) => `<details class="${c}" data-k="${esc(id)}"${opened.has(id) ? " open" : ""}><summary>${top}</summary><div class="more">${body}</div></details>`;
  document.addEventListener("toggle", e => { const k = e.target.dataset && e.target.dataset.k; if (k) e.target.open ? opened.add(k) : opened.delete(k); }, true);
  const sport = (sp, k) => sp === "all" ? B[k].short + ", " : "";   // names the sport on the All view only
  const cols = (a, b) => `<div class="cols"><section>${a}</section><section>${b}</section></div>`;
  const chips = (xs, cur, name) => `<div class="chips" role="group">${xs.map(([v, l]) => `<button type="button" data-${name}="${esc(v)}" aria-pressed="${v === cur}">${esc(minus(l))}</button>`).join("")}</div>`;

  // ---------------------------------------------------------------- Picks
  const nowP = p => p.cur && p.cur.pick ? p.cur : p;   // the price on offer now, else the one logged
  const mineLine = p => p.mine && p.mine.length ? `<p class="took">You bet ${p.mine.map(esc).join("; ")}</p>` : "";
  function acts(p) {
    const bet = p.mine && p.mine.length, f = p.flag, gone = p.now && p.now.kind === "gone";
    const log = p.take ? `<button class="btn" type="button" data-take="${esc(p.take)}">${bet ? "Log another bet" : "Log bet"}</button>` : "";
    const na = p.flagKey && !f && !bet && !gone ? `<button class="btn soft" type="button" data-flag="${esc(p.flagKey)}">Not available</button>` : "";
    const fl = f ? `<p class="note">${esc(minus(f.text))}</p>${f.force ? `<button class="btn soft" type="button" data-flag-force="${esc(f.force.id)}" data-flag-board="${esc(f.force.board)}" data-flag-play="${esc(f.force.play)}">Void anyway</button>` : ""}` : "";
    return (log || na ? `<div class="acts">${log}${na}</div>` : "") + fl;
  }
  const teased = l => { const [a, b] = l.pick.split("→"); return b ? `${a.trim().replace(/\s\S+$/, "")} ${b.trim()}` : a; };   // "BAL +2.5→+8.5": BAL +8.5
  function openPicks(sp) {
    return on(sp).flatMap(k => {
      const b = data[k].bets;
      const one = (b.open || []).map(p => ({ ...p, k, title: minus(nowP(p).pick), id: `${k}:${p.matchup}:${p.label}:${String(p.pick).replace(/[-+\d. ]+$/, "")}`, at: when(p.sortKey, p.kickoff) }));
      const two = (b.pairs || []).map(p => ({ ...p, k, label: p.legs.length > 1 ? "2-team teaser" : "Teaser leg", wait: p.legs.length < 2, title: minus(p.legs.map(teased).join(" & ")),
        matchup: p.legs.map(l => l.matchup).join(", "), id: `${k}:tz:${p.legs.map(l => l.matchup).join()}`, at: p.legs.map(l => when(l.kickoff)).sort((a, b) => a.sort - b.sort)[0] }));
      return one.concat(two);
    }).sort((a, b) => a.at.sort - b.at.sort);
  }
  const isGone = p => p.now && p.now.kind === "gone", isLive = p => p.now && p.now.kind === "live" && !p.wait;
  function pickRow(p, sp) {
    const n = nowP(p), tz = p.legs, st = +(n.stake ?? p.stake) || 0, price = tz ? (p.wait ? "waiting for a second leg" : "−130 or better") : `${esc(n.odds)} at ${esc(n.app)}`;
    const moved = !tz && p.logged && p.cur && (p.cur.pick !== p.pick || p.cur.odds !== p.odds || p.cur.app !== p.app);
    const note = p.now && !isGone(p) && (p.now.kind !== "ok" || p.k === "cbb") ? `<p class="note">${esc(minus(p.now.text))}</p>` : "";
    return fold(p.id, "row pick", `<span class="t">${esc(p.title)}</span><span class="v">${cash(st * UNIT)}</span>
        <small>${sport(sp, p.k)}${esc([p.at.time, p.label].filter(Boolean).join(", "))}${p.mine && p.mine.length ? ', <b>bet placed</b>' : ""}</small><small>${price}</small>`,
      `${mineLine(p)}${note}${facts([["Playable to", p.playTo], ["Bet", `${+st.toFixed(2)}u, ${cash(st * UNIT)}`], ["Game", p.matchup], ["Kickoff", tz ? [...new Set(p.legs.map(l => l.kickoff))].join(", ") : p.kickoff],
        tz ? ["Before the tease", p.legs.map(l => l.pick.split("→")[0].trim()).join(", ")] : null, ...(p.facts || []),
        ["Logged", p.logged ? (moved ? `${p.pick} ${p.odds} at ${p.app}, ${p.logged}` : p.logged) : "Logs on the next check"]])}${acts(p)}`);
  }
  function picksView(sp) {
    const all = openPicks(sp), gone = all.filter(isGone), live = all.filter(isLive), wait = all.filter(p => p.wait), s = stats(money(sp));
    const go = all.filter(p => !isGone(p) && !isLive(p) && !p.wait), days = [...new Set(go.map(p => p.at.day))], rows = ps => ps.map(p => pickRow(p, sp)).join("");
    const ahead = on(sp).flatMap(k => (data[k].ahead || []).map(p => ({ ...p, k, logged: "Not logged yet", title: minus(p.pick), id: `${k}:look:${p.matchup}:${p.label}`, at: when(p.sortKey, p.kickoff) })));
    const flagged = on(sp).flatMap(k => (data[k].bets.flagged || []).map(f => ({ ...f, k })));
    const empty = sp === "all" ? "Nothing to bet right now. Your phone gets an alert when a pick shows up." : data[sp].bets.emptyOpen || "Nothing to bet right now.";
    const folds = (gone.length ? fold(sp + ":gone", "fold", `${many(gone.length, "earlier pick")} no longer ${gone.length === 1 ? "qualifies" : "qualify"}`, `<p class="note">Not picks at current prices. Skip these unless you already bet them. They still get graded.</p>${rows(gone)}`) : "")
      + (wait.length ? fold(sp + ":wait", "fold", `${many(wait.length, "teaser leg")} waiting for a partner`, `<p class="note">Don't bet a single leg. A partner appears when another game qualifies.</p>${rows(wait)}`) : "")
      + (ahead.length ? fold(sp + ":ahead", "fold", `${many(ahead.length, "look-ahead line")} for later weeks`, `<p class="note">Posted early, so they may not be on your apps. Not logged or alerted yet.</p>${rows(ahead)}`) : "")
      + (flagged.length ? fold(sp + ":flagged", "fold", `${many(flagged.length, "pick")} flagged not available`, flagged.map(f => `<div class="row"><span class="t">${esc(minus(f.pick))}</span><span class="v muted">Voided</span>
          <small>${sport(sp, f.k)}${esc([f.label, f.matchup].filter(Boolean).join(", "))}</small><small>${esc(f.when)}</small><small class="full">${esc(minus(f.text))}</small></div>`).join("")) : "");
    const checked = on(sp).map(k => (sp === "all" ? B[k].short + " " : "") + ((/\d{1,2}:\d\d [AP]M/.exec(data[k].S.generated || "") || ["–"])[0])).join(", ");
    return cols(head(usd(s.usd, 0), `${rec(s)} this season at $${UNIT} a unit`, series(money(sp))),
      (days.length ? days.map(d => `<h2>${esc(dayTitle(d))}</h2>${rows(go.filter(p => p.at.day === d))}`).join("") : `<h2>No open picks</h2><p class="quiet">${esc(empty)}</p>`)
      + (live.length ? `<h2>In progress</h2>${rows(live)}` : "") + (folds ? `<div class="folds">${folds}</div>` : "")
      + `<p class="foot">${sp === "cbb" ? "" : "Never bet past the playable number. "}Prices checked ${esc(checked)} ET.</p>`);
  }

  // ---------------------------------------------------------------- settled plays, periods, calendar, weeks (Record and Research)
  const label = r => minus(String(r.label || "").replace(" (tracked)", ""));
  function resultRow(r, sp, dated) {
    if (r.bet) return mineRow(r.bet, sp);
    const m = r.units == null ? null : r.units * UNIT, done = GRADED.has(r.status);
    return fold("r:" + r.board + r.id + r.tier, "row", `<span class="t">${esc(minus(r.pick))}</span><span class="v ${done ? cls(m) : "muted"}">${done ? word[r.status] + (r.status === "P" ? "" : " " + usd(m)) : "Open"}</span>
        <small>${sport(sp, r.board)}${esc(r.matchup)}</small><small>${dated ? md(r.date) : esc(label(r))}</small>`,
      `${mineLine(r)}${facts([["Type", label(r)], ["Price", `${r.odds} at ${r.app}`], ["Bet", `${+(+r.stake || 0).toFixed(2)}u, ${cash((+r.stake || 0) * UNIT)}`], ["Kickoff", r.kickoff],
        done ? ["Final", r.final] : ["Playable to", r.playTo], r.clv != null ? ["Beat the close by", `${sgn(r.clv)} pts`, cls(r.clv)] : null, ["Logged", r.logged], !done && r.now ? ["Now", r.now.text] : null])}`
      + (r.take ? `<div class="acts"><button class="btn soft" type="button" data-take="${esc(r.take)}">${r.mine && r.mine.length ? "Log another bet" : "Log bet"}</button></div>` : ""));
  }
  const newest = (a, b) => String(b.date).localeCompare(a.date) || String(b.sortKey || "").localeCompare(String(a.sortKey || ""));
  const ui = { n: {}, month: null, pick: null, tier: null, day: null, scope: "all", log: null, past: "todo" };   // list lengths, calendar month, opened day / week, filters
  const more = (id, n, total, step) => total > n ? `<button class="link" type="button" data-more="${esc(id)}" data-to="${n + step}">Show ${Math.min(step, total - n)} more of ${total - n}</button>` : "";
  const list = (id, rows, sp) => { const n = ui.n[id] || 5; return rows.slice(0, n).map(r => resultRow(r, sp, true)).join("") + more(id, n, rows.length, 25); };
  const line4 = (name, s, sub, attr, d = 0) => { const t = attr ? "button" : "div"; return `<${t}${attr ? ` type="button" ${attr}` : ""} class="tr"><span>${name}${sub ? `<small>${sub}</small>` : ""}</span><span>${s.n ? rec(s) : "–"}</span><span>${pct(s.win)}</span><b class="${cls(s.usd)}">${s.n ? usd(s.usd, d) : "–"}</b></${t}>`; };

  const tue = d => { const t = new Date(d + "T12:00:00Z"); return shift(d, -((t.getUTCDay() + 5) % 7)); };   // on All, weeks start Tuesday like the NFL's
  const weekOf = sp => sp === "all" ? r => tue(r.date) : r => r.week;
  function periods(rows, sp, d = 0) {
    const t = today(), f = weekOf(sp), wk = sp === "all" ? tue(t) : (data[sp].S.week || 1), prev = sp === "all" ? shift(wk, -7) : wk - 1, of = g => stats(rows.filter(g));
    return `<div class="tbl4">${line4("Today", of(r => r.date === t), "", "", d)}${line4("This week", of(r => f(r) === wk), sp === "all" ? `since ${md(wk)}` : `week ${wk}`, "", d)}${line4("Last week", of(r => f(r) === prev), "", "", d)}${
      line4(dayName(t, { month: "long" }), of(r => r.date.slice(0, 7) === t.slice(0, 7)), "", "", d)}${line4("Season", stats(rows), "", "", d)}</div>`;
  }
  function calendar(rows, sp) {
    const month = ui.month || today().slice(0, 7), first = month + "-01", lead = new Date(first + "T12:00:00Z").getUTCDay(), days = [], by = {};
    for (let x = first; x.slice(0, 7) === month; x = shift(x, 1)) days.push(x);
    rows.forEach(r => (by[r.date] = by[r.date] || []).push(r));
    const top = Math.max(1, ...days.map(x => Math.abs(stats(by[x] || []).units))), ms = stats(rows.filter(r => r.date.slice(0, 7) === month));
    const cell = x => {
      const n = +x.slice(8), c = x === today() ? " now" : ""; if (!by[x]) return `<span class="d${c}"><i>${n}</i></span>`;
      const s = stats(by[x]), mix = Math.round(14 + 46 * Math.min(1, Math.abs(s.units) / top));
      return `<button type="button" class="d on${c}" aria-pressed="${ui.pick === "d" + x}" data-pick="d${x}" style="--mix:${mix}%;--c:var(--${s.units >= 0 ? "win" : "loss"})" aria-label="${md(x)}: ${rec(s)}, ${usd(s.usd)}"><i>${n}</i><b>${usd(s.usd, 0)}</b></button>`; };
    return `<div class="cal-h"><h2>${dayName(month + "-15", { month: "long" })}</h2><span class="${cls(ms.usd)}">${ms.n ? `${rec(ms)}, ${usd(ms.usd, 0)}` : ""}</span>
        <button type="button" data-month="-1" aria-label="Previous month">‹</button><button type="button" data-month="1" aria-label="Next month">›</button></div>
      <div class="cal">${["S", "M", "T", "W", "T", "F", "S"].map(w => `<em>${w}</em>`).join("")}${"<span></span>".repeat(lead)}${days.map(cell).join("")}</div>${picked("d", rows, sp)}`;
  }
  function picked(kind, rows, sp) {
    if (!ui.pick || ui.pick[0] !== kind) return "";
    const key = ui.pick.slice(1), f = weekOf(sp), rs = rows.filter(r => kind === "d" ? r.date === key : String(f(r)) === key).sort(newest), s = stats(rs);
    return `<div class="picked" id="picked"><h3>${kind === "d" ? dayName(key, { weekday: "long", month: "short", day: "numeric" }) : sp === "all" ? `Week of ${md(key)}` : `Week ${key}`}: ${rec(s)}, ${usd(s.usd)}</h3>${rs.map(r => resultRow(r, sp)).join("")}<button class="link" type="button" data-pick="${ui.pick}">Close</button></div>`;
  }
  function weeks(rows, sp, d = 0) {
    const f = weekOf(sp), ks = [...new Set(rows.map(f))].filter(x => x != null && x !== "").sort((a, b) => sp === "all" ? b.localeCompare(a) : b - a);
    return `<div class="tbl4">${ks.map(k => { const rs = rows.filter(r => f(r) === k), ds = rs.map(r => r.date).sort();
      return line4(sp === "all" ? `${md(k)} to ${md(shift(k, 6))}` : `Week ${k}`, stats(rs), sp === "all" ? "" : `${md(ds[0])} to ${md(ds[ds.length - 1])}`, `data-pick="w${k}" aria-pressed="${ui.pick === "w" + k}"`, d)
        + (ui.pick === "w" + k ? picked("w", rows, sp) : ""); }).join("")}</div>`;
  }
  const clvLine = s => s.n ? `<p class="foot top">Return ${sgn(100 * s.roi)}%.${s.clv == null ? "" : ` Beat the closing line ${pct(s.beat)} of the time, average ${sgn(s.clv)} pts.`}</p>` : "";

  // ---------------------------------------------------------------- Record (money plays only; #<sport>/record/mine: the owner's own bets, same page)
  // each own bet as a row, with the play type and week of the pick it was logged on
  function ownRows(sp) {
    return on(sp).flatMap(k => {
      const by = {}, bets = {}, weekOn = {};   // weekOn: for a bet that isn't on a board pick, the week of that day's picks
      data[k].results.rows.forEach(r => { by[r.id] = r; if (r.week != null) weekOn[r.date] = r.week; });
      data[k].myBets.forEach(b => { bets["mine-" + b.id] = b; });
      return data[k].mine.map(r => {
        const b = bets[r.id], p = by[b.play] || by[String(b.play).replace(/^look:/, "")];
        return { ...r, week: r.week ?? (p ? p.week : weekOn[r.date] ?? null), bet: { ...b, k, g: MyBets.grade(b, data[k].S.scores || {}) },
                 label: b.market === "teaser" ? "2-team teaser" : p ? p.label : b.tier === "LOOKAHEAD" ? "Look-ahead" : "Other bet" };
      });
    });
  }
  function recordView(sp, own) {
    return `<div class="chips who" role="group" aria-label="Whose record">${[["", "All picks"], ["/mine", "My bets"]].map(([p, l]) =>
      `<button type="button" data-go="${sp}/record${p}" aria-pressed="${own === !!p}">${l}</button>`).join("")}</div>${recordBody(sp, own)}`;
  }
  function recordBody(sp, own) {
    const cents = own ? 2 : 0, rows = graded(own ? ownRows(sp) : money(sp)), types = {}; rows.forEach(r => (types[r.board + "|" + r.label] = types[r.board + "|" + r.label] || []).push(r));
    if (ui.tier && !types[ui.tier]) ui.tier = null;
    if (!rows.length) return head("$0", own ? `No settled ${sp === "all" ? "" : B[sp].short + " "}bets yet` : "Nothing settled yet", [])
      + (own ? `<div class="acts late"><button class="btn soft" type="button" data-go="${sp}/mine/past">Log a past bet</button></div>` : "");
    const use = ui.tier ? types[ui.tier] : rows, s = stats(use), name = k => { const [b, l] = k.split("|"); return esc((sp === "all" && !l.startsWith(B[b].short) && !(b === "cfb" && l.startsWith("FCS")) ? B[b].short + " " : "") + minus(l)); };
    return cols(head(usd(s.usd, cents), ui.tier ? `${rec(s)} on ${own ? "your " : ""}${name(ui.tier)} ${own ? "bets" : "plays"}. <button class="link" type="button" data-tier="">Show all</button>`
        : own ? `${rec(s)} on your own ${sp === "all" ? "" : B[sp].short + " "}bets` : `${rec(s)} this season at $${UNIT} a unit`, series(use))
      + clvLine(s) + `<h2>Latest results</h2>${list("rec", use.slice().sort(newest), sp)}`,
      calendar(use, sp) + `<h2>So far</h2>${periods(use, sp, cents)}`
      + `<h2>By play type</h2><div class="tbl4">${Object.entries(types).sort((a, b) => b[1].length - a[1].length).map(([k, rs]) => line4(name(k), stats(rs), "", `data-tier="${esc(k)}" aria-pressed="${ui.tier === k}"`, cents)).join("")}</div>`
      + `<div class="folds">${fold(sp + ":weeks", "fold", "Week by week", weeks(use, sp, cents))}</div>`);
  }

  // ---------------------------------------------------------------- My bets (the owner's own bets, graded at their line and odds)
  const payout = o => o > 0 ? o / 100 : 100 / Math.abs(o);
  function mineRow(b, sp) {
    const isOpen = b.g.status === "open", v = MyBets.vsBoard(b), legs = b.market === "teaser" ? b.legs || [] : [], win = cash(b.amount * payout(b.odds));
    const started = b.kickoff && new Date(String(b.kickoff).replace(" ", "T")) < Date.now(), num = x => b.market === "total" ? x : x === 0 ? "PK" : sgn(x);
    const kind = b.market === "teaser" ? "2-team teaser" : b.tier === "OTHER" ? "Other bet" : b.tier === "LOOKAHEAD" ? "Look-ahead" : "Board play";
    return fold("m:" + b.k + b.id, "row", `<span class="t">${esc(minus(b.pick))}</span><span class="v ${isOpen ? "" : cls(b.g.profit)}">${isOpen ? cash(b.amount) : b.g.status === "P" ? "Push" : `${word[b.g.status]} ${usd(b.g.profit)}`}</span>
        <small>${sport(sp, b.k)}${esc(b.matchup)}</small><small>${isOpen ? (b.syncing ? "saving" : b.g.unlinked ? "not graded" : started ? "kicked off" : `to win ${win}`) : md(MyBets.day(b))}</small>`,
      `${b.syncing ? '<p class="note">Saving to GitHub. It is recorded within a couple of minutes.</p>' : b.g.unlinked ? '<p class="note">Not a board game, so it isn\'t graded automatically.</p>' : ""}${facts([
        ["You got", `${b.line != null && b.market !== "teaser" ? num(b.line) + " at " : ""}${MyBets.odds(b.odds)}, ${b.book}`], ["Amount", `${cash(b.amount)} to win ${win}`], ["Kind", kind],
        legs.length ? ["Legs", legs.map(x => `${x.pick} (${x.matchup})`).join(", ")] : null, ["Kickoff", MyBets.etTxt(legs.length ? legs.map(x => x.kickoff).sort().pop() : b.kickoff)], isOpen ? null : ["Final", b.g.final],
        b.board_line != null ? ["Board's line", `${num(b.board_line)} ${MyBets.odds(b.board_odds)} ${b.board_book || ""}${v == null ? "" : v === 0 ? ", same number" : `, yours was ${many(Math.abs(v), "pt")} ${v > 0 ? "better" : "worse"}`}`] : null,
        b.g.clv != null ? ["Beat the close by", `${sgn(b.g.clv)} pts`, cls(b.g.clv)] : null, ["Notes", b.notes], ["Logged", MyBets.etTxt(b.logged)]])}
       <div class="acts"><button class="btn soft" type="button" data-edit="${esc(data[b.k].editKey(b))}">Edit or remove</button></div>`);
  }
  // picks whose game has started, newest first: log the ones bet but never logged (page #<sport>/mine/past). Only money plays;
  // a CBB play with top-ups is one pick (its button carries the total stake)
  function pastPicks(sp) {
    return money(sp).filter(r => r.take && !r.topup && (GRADED.has(r.status) || when(r.sortKey, r.kickoff).sort < Date.now())).sort(newest);
  }
  function pastRow(r, sp) {
    const has = r.mine && r.mine.length, name = esc(minus(String(r.pick).split(" + ").map(p => teased({ pick: p })).join(" & "))), c = r.status === "W" ? "pos" : r.status === "L" ? "neg" : "";
    return `<div class="row past"><span class="t">${name}</span>${has ? '<span class="v pos">Logged</span>' : `<button class="btn" type="button" data-take="${esc(r.take)}" aria-label="Log bet: ${name}">Log bet</button>`}
        <small>${sport(sp, r.board)}${esc(r.matchup)}</small><small>${esc(minus(`${r.odds} at ${r.app}`))}, <span class="${c}">${word[r.status] || "not final yet"}</span></small>${has ? `<small class="took">You bet ${r.mine.map(esc).join("; ")}</small>` : ""}</div>`;
  }
  function pastView(sp) {
    const all = pastPicks(sp), rows = ui.past === "all" ? all : all.filter(r => !(r.mine && r.mine.length)), n = ui.n.past || 15, show = rows.slice(0, n);
    return `<div class="narrow"><a class="back" href="#${sp}/mine">‹ My bets</a><h2 class="big">Log a past bet</h2>
      <p class="note">Picks whose game has started, newest first. Tap Log bet on any you placed, then set the line, odds and amount you really got. It starts with the board's.</p>
      ${chips([["todo", "Not logged"], ["all", "All past picks"]], ui.past, "past")}
      ${[...new Set(show.map(r => r.date))].map(d => `<h3>${esc(dayTitle(d))}</h3>${show.filter(r => r.date === d).map(r => pastRow(r, sp)).join("")}`).join("") || `<p class="quiet">${all.length ? "Every past pick is logged." : "No past picks yet."}</p>`}${more("past", n, rows.length, 25)}</div>`;
  }
  function mineView(sp) {
    const bets = on(sp).flatMap(k => data[k].myBets.map(b => ({ ...b, k, g: MyBets.grade(b, data[k].S.scores || {}) }))), rows = on(sp).flatMap(k => data[k].mine), s = stats(rows), n = ui.n.mine || 10;
    const open = bets.filter(b => b.g.status === "open").sort((a, b) => String(a.kickoff).localeCompare(b.kickoff)), done = bets.filter(b => b.g.status !== "open");
    const risk = sum(done.filter(b => b.g.status !== "P"), b => b.amount), vs = bets.map(MyBets.vsBoard).filter(v => v != null), better = vs.length ? sum(vs, v => v) / vs.length : null;
    const past = done.sort((a, b) => MyBets.day(b).localeCompare(MyBets.day(a)) || String(b.logged).localeCompare(String(a.logged)));
    return cols(head(done.length ? usd(s.usd) : "$0", done.length ? `${rec(s)} on your own ${sp === "all" ? "" : B[sp].short + " "}bets` : "No settled bets yet", series(rows))
      + (done.length ? `<p class="foot top">Return ${risk ? sgn(100 * s.usd / risk) + "%" : "–"} on ${cash(risk)} bet.${better == null ? "" : Math.abs(better) < .05 ? " Your lines matched the board's on average." : ` Your lines were ${Math.abs(better).toFixed(1)} pts ${better > 0 ? "better" : "worse"} than the board's on average.`}${s.clv == null ? "" : ` Against the closing line: ${sgn(s.clv)} pts.`}</p>` : "")
      + `<h2>Open bets</h2>${open.length ? open.map(b => mineRow(b, sp)).join("") + `<p class="foot">${cash(sum(open, b => b.amount))} at risk to win ${cash(sum(open, b => b.amount * payout(b.odds)))}.</p>` : '<p class="quiet">No open bets logged. Open a pick and tap Log bet to add one.</p>'}
        <div class="acts late"><button class="btn soft" type="button" data-go="${sp}/mine/past">Log a past bet</button></div>`
      + (sp === "all" && done.length ? `<h2>By sport</h2><div class="tbl4">${KEYS.filter(k => data[k].mine.length).map(k => line4(B[k].name, stats(data[k].mine), "", "", 2)).join("")}</div>` : ""),
      (past.length ? `<h2>Settled</h2>${past.slice(0, n).map(b => mineRow(b, sp)).join("")}${more("mine", n, past.length, 25)}` : "")
      + `<p class="foot">${LogBet.connected() ? 'This phone is connected to GitHub for saving bets. <button class="link" type="button" data-disconnect="1">Disconnect</button>' : "The first time you log a bet, the site walks you through connecting this phone to GitHub."}</p>`);
  }

  // ---------------------------------------------------------------- Research: paper records, then everything else by page
  const PAGES = { plays: "Open model plays", days: "Plays by day", results: "Results by play type", log: "Every logged play", games: "All games", td: "Touchdown sheet", inj: "Injuries",
                  rlm: "Reverse line moves and trends", openers: "Openers", ratings: "Ratings", how: "How it works" };
  const ORDER = { nfl: ["plays", "games", "td", "inj", "rlm", "ratings", "days", "results", "log", "how"], cfb: ["plays", "games", "ratings", "days", "results", "log", "how"],
                  cbb: ["rlm", "plays", "games", "openers", "ratings", "days", "results", "log", "how"] };
  const title = (k, p) => k === "cbb" && p === "rlm" ? "Reverse line moves in detail" : PAGES[p];
  const plays = k => data[k].paper || data[k].results;   // every logged play with its type names (CBB keeps the model's plays apart from RLM)
  const isPaper = (k, r) => k === "cbb" ? !/^RLM(_80|_90)?$/.test(r.tier) : !r.money && r.tier !== "TEASER";
  function labView(sp) {
    return `<div class="narrow"><div class="head"><h2 class="big">Research</h2><p>Paper records, ratings and full logs. None of this counts in your record.</p></div>` + on(sp).map(k => {
      const d = data[k], by = {}, names = Object.fromEntries(plays(k).tiers);
      plays(k).rows.filter(r => r.tier !== "MINE" && isPaper(k, r)).forEach(r => (by[r.tier] = by[r.tier] || []).push(r));
      const rows = Object.entries(by).filter(([, rs]) => graded(rs).length).sort((a, b) => b[1].length - a[1].length);
      const body = `<h3>Paper records</h3><div class="tbl4">${rows.map(([t, rs]) => line4(esc(minus(names[t] || t)), stats(rs), k === "cfb" && t === "STRONG" ? "on paper since Dec 1" : "", `data-go="${k}/lab/results/${t}"`)).join("") || '<p class="quiet">Nothing settled yet.</p>'}</div>
        <h3>Look things up</h3>${ORDER[k].map(p => `<a class="go" href="#${k}/lab/${p}">${title(k, p)}${p === "plays" && d.openPaper ? `<span>${d.openPaper} open</span>` : ""}</a>`).join("")}${B[k].workbook ? `<a class="go" href="${k}/${B[k].workbook}">Weekly workbook<span>Excel</span></a>` : ""}`;
      return sp === "all" ? fold("lab:" + k, "fold big", B[k].name, body) : body; }).join("") + "</div>";
  }
  function dayView(k) {
    const day = ui.day || today(), s0 = plays(k).rows.filter(r => r.date === day && r.tier !== "MINE" && (r.inAll !== false || r.money) && (ui.scope === "all" || !isPaper(k, r)));
    const rows = s0.sort((a, b) => -newest(a, b)), s = stats(rows);
    return `<div class="cal-h"><h2>${day === today() ? "Today" : dayName(day, { weekday: "short", month: "short", day: "numeric" })}</h2><span>${day === today() ? "" : '<button class="link" type="button" data-day="0">Today</button>'}</span>
        <button type="button" data-day="-1" aria-label="Previous day">‹</button><button type="button" data-day="1" aria-label="Next day">›</button></div>
      ${chips([["all", "All plays"], ["money", "Money plays"]], ui.scope, "scope")}<p class="foot top">${rows.length ? `${many(rows.length, "play")}, ${rows.filter(r => r.status === "open").length} still open. Settled ${rec(s)}, ${usd(s.usd)}.` : "No plays on games this day."}</p>${rows.map(r => { r.board = k; return resultRow(r, k); }).join("")}`;
  }
  function resultsPage(k, tier) {
    const P = plays(k), xs = [["all", "All plays"]].concat(k === "cbb" ? [["money", "Main plays"]] : [], P.tiers.filter(t => !["MINE", "money", "all"].includes(t[0]))), cur = xs.some(x => x[0] === tier) ? tier : "all";
    const rows = graded(P.rows).filter(r => cur === "all" ? r.inAll !== false && r.tier !== "MINE" : cur === "money" ? r.money : r.tier === cur), s = stats(rows);
    rows.forEach(r => { r.board = k; });
    const note = [k === "cfb" && cur === "STRONG" ? "Includes the plays you bet before Dec 1, when this type went to paper." : "", data[k].tierNote(cur)].filter(Boolean).join(" ");
    return chips(xs, cur, "type") + (note ? `<p class="note">${esc(minus(note))}</p>` : "")
      + cols(head(rows.length ? usd(s.usd, 0) : "$0", rows.length ? `${rec(s)}, ${sgn(s.units, 2)}u at the logged sizes` : "Nothing settled yet", series(rows)) + (rows.length ? clvLine(s) + `<h2>Latest</h2>${list("res", rows.slice().sort(newest), k)}` : ""),
        rows.length ? `${calendar(rows, k)}<h2>So far</h2>${periods(rows, k)}<h2>Week by week</h2>${weeks(rows, k)}` : "");
  }
  function logPage(k) {
    const S = data[k].S, all = (S.fullLedger || S.ledger || []).slice().reverse(), ts = [...new Set(all.map(e => e.tier))], cur = ts.includes(ui.log) ? ui.log : "ALL", rows = all.filter(e => cur === "ALL" || e.tier === cur), n = ui.n.log || 40;
    const num = (e, v) => v == null ? null : e.market === "total" ? v : v === 0 ? "PK" : sgn(v), name = data[k].tierTitle;
    return `<p class="note">Every flagged play, logged once at the price available at that moment, then graded with the final score and the closing line. Voided plays are included.</p>${chips([["ALL", "All"], ...ts.map(t => [t, name(t)])], cur, "log")}
      ${rows.slice(0, n).map(e => fold(`l:${k}:${e.id}:${e.flagged}`, "row", `<span class="t">${esc(minus(e.pick))}</span><span class="v ${cls(e.units)}">${e.status === "open" ? '<span class="muted">Open</span>' : e.status === "void" ? '<span class="muted">Void</span>' : `${word[e.status] || esc(e.status)} ${e.units == null ? "" : sgn(e.units, 2) + "u"}`}</span>
          <small>${esc(e.matchup)}</small><small>${esc(md(etDay(String(e.flagged).replace(" ", "T"))))}</small>`,
        facts([["Type", name(e.tier)], ["Price", `${e.market === "teaser" ? "teaser leg" : MyBets.odds(e.odds)} ${e.book || ""}`], ["Stake", `${e.stake}u`], ["Gap", e.edge == null ? null : sgn(e.edge)], ["Opener", num(e, e.opener)], ["Close", num(e, e.close)],
          e.clv != null ? ["Beat the close by", `${sgn(e.clv)} pts`, cls(e.clv)] : null, ["Final", e.final], ["Logged", MyBets.etTxt(e.flagged)], ["Note", e.note]]))).join("") || '<p class="quiet">Nothing logged yet.</p>'}${more("log", n, rows.length, 100)}`;
  }
  // the model plays as rows: the pick, price and game show, the rest opens on a tap
  function compact(el) {
    el.querySelectorAll(".old .card").forEach((c, i) => {
      const q = x => c.querySelector(x), t = x => q(x) ? q(x).innerHTML : "", tag = q(".ucount") || q(".top .pill"), id = `old:${at.sp}:${at.page}:${q(".match") ? q(".match").textContent : i}:${tag ? tag.textContent : ""}`;
      const top = `<span class="t">${t(".pick")}</span><span class="v muted">${tag ? tag.innerHTML : ""}</span><small>${t(".match").replace(/<br>/g, ", ").replace(/ · /g, ", ")}</small><small>${t(".price").replace(/<br>/g, " ")}</small>`;
      [".top", ".pick", ".price"].forEach(x => { if (q(x)) q(x).remove(); });
      c.outerHTML = fold(id, "row", top, c.innerHTML);
    });
  }
  function pageView(k, p, arg) {
    const body = p === "days" ? `<div class="narrow">${dayView(k)}</div>` : p === "results" ? resultsPage(k, arg) : p === "log" ? `<div class="narrow">${logPage(k)}</div>` : `<div class="old">${data[k].page[p] ? data[k].page[p]() : ""}</div>`;
    return `<a class="back" href="#${k}/lab">‹ Research</a><h2 class="big">${title(k, p)}</h2>${body}`;
  }

  // ---------------------------------------------------------------- notices: old prices, failed checks
  function notices(sp) {
    return on(sp).map(k => {
      const S = data[k].S, age = S.generated_iso ? (Date.now() - new Date(S.generated_iso)) / 36e5 : null, out = [];
      if (S.bad || data[k].broken) return `<p class="warn">${B[k].name} data couldn't be read (${esc(S.bad || data[k].broken)}). Refresh in a few minutes. If it stays blank, the engine needs a fix.</p>`;
      if (S.live_ok === false) out.push("Live prices couldn't be loaded on the last check, so these are from the one before.");
      if (S.injuries_ok === false) out.push("The injury report couldn't be loaded. Quarterbacks use the last known starters.");
      if (age > 2) out.push(`Prices are ${age < 48 ? many(Math.round(age), "hour") : many(Math.round(age / 24), "day")} old (last checked ${esc(S.generated)}). Check each price at the book before you bet.`);
      return out.length ? `<p class="warn">${sp === "all" ? `<b>${B[k].name}:</b> ` : ""}${out.join(" ")}</p>` : "";
    }).join("");
  }

  // ---------------------------------------------------------------- address and drawing
  const old = k => ({ plays: k === "cbb" ? "lab/plays" : "picks", rlm: k === "nfl" ? "lab/rlm" : "picks", results: "record", records: "lab/log", games: "lab/games", td: "lab/td", inj: "lab/inj",
                      openers: "lab/openers", ratings: "lab/ratings", how: "lab/how" });   // the old boards' tab names (bets and today: picks)
  let at;
  function read() {
    let h = location.hash.slice(1).split("/");
    if (KEYS.includes(h[0]) && h[1] && old(h[0])[h[1]]) h = [h[0], ...old(h[0])[h[1]].split("/")];
    const sp = KEYS.includes(h[0]) ? h[0] : "all", tab = TABS.some(t => t[0] === h[1]) ? h[1] : "picks";
    return { sp, tab, page: tab === "mine" && h[2] === "past" ? "past" : tab === "record" && h[2] === "mine" ? "mine" : sp !== "all" && tab === "lab" && ORDER[sp].includes(h[2]) ? h[2] : null, arg: h[3] || null };
  }
  const hash = a => `#${a.sp}/${a.tab}${a.page ? "/" + a.page : ""}${a.arg ? "/" + a.arg : ""}`;
  function draw(keep) {
    const { sp, tab, page, arg } = at, v = $("view"), y = scrollY, f = document.activeElement && document.activeElement.dataset, was = f && (f.sp ? `[data-sp="${f.sp}"]` : f.tab ? `[data-tab="${f.tab}"]` : "");
    $("seg").innerHTML = [["all", "All"], ...KEYS.map(k => [k, B[k].short])].map(([k, l]) => `<button type="button" data-sp="${k}" aria-pressed="${k === sp}">${l}</button>`).join("");
    $("nav").innerHTML = TABS.map(([k, l, d]) => `<button type="button" data-tab="${k}" aria-current="${k === tab ? "page" : "false"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${l}</button>`).join("");
    if (was && document.querySelector(was)) document.querySelector(was).focus({ preventScroll: true });
    if (!ready(sp)) { v.innerHTML = '<div class="head"><p class="num muted">$…</p><p>Loading this season</p></div>'; return; }
    chartPts = [];
    v.innerHTML = notices(sp) + (page === "past" ? pastView(sp) : tab === "record" ? recordView(sp, page === "mine") : page ? pageView(sp, page, arg) : tab === "picks" ? picksView(sp) : tab === "mine" ? mineView(sp) : labView(sp));
    if (page && tab === "lab") compact(v);
    chart(chartPts);
    if (keep) scrollTo({ top: y, behavior: "instant" });
  }
  function cover() {
    coverLine();
    const last = store.get("mp-cover", null), e = $("cover-n");
    if (!ready("all")) { if (last && last.day === today()) e.textContent = last.n; return; }
    const ps = openPicks("all").filter(p => !p.wait && !isGone(p) && !isLive(p)), d = ps.length ? ps[0].at.day : "", n = ps.filter(p => p.at.day === d).length, name = dayTitle(d).replace(/^T(?=o)/, "t");
    e.textContent = !ps.length ? (KEYS.some(k => raw[k].bad || data[k].broken) ? "Some picks couldn't be loaded" : "No open picks right now") : n === ps.length ? `${many(n, "pick")} open for ${name}` : `${many(ps.length, "pick")} open, ${n} for ${name}`;
  }
  const toApp = how => scrollTo({ top: $("app").offsetTop, behavior: how || "instant" });
  addEventListener("hashchange", () => {
    const was = at; at = read();
    const moved = was.sp !== at.sp || was.tab !== at.tab || was.page !== at.page || was.arg !== at.arg;
    if (moved) Object.assign(ui, { n: {}, pick: null, month: null, day: null, scope: "all", log: null, tier: null, past: "todo" });
    draw(); if (moved || scrollY < $("app").offsetTop) toApp();
  });

  document.addEventListener("click", e => {
    const go = e.target.closest(".cover-go"); if (go) { e.preventDefault(); toApp("smooth"); return; }
    const b = e.target.closest("[data-sp],[data-tab],[data-more],[data-pick],[data-month],[data-tier],[data-day],[data-scope],[data-past],[data-type],[data-log],[data-go]"); if (!b) return;
    const d = b.dataset;
    if (d.sp || d.tab) { const h = hash({ sp: d.sp || at.sp, tab: d.tab || at.tab, page: d.sp && at.tab !== "lab" ? at.page : null }); if (location.hash === h) toApp("smooth"); else location.hash = h; return; }
    if (d.go) { location.hash = "#" + d.go; return; }
    if (d.type) { history.replaceState(null, "", hash({ ...at, arg: d.type })); at = read(); Object.assign(ui, { n: {}, pick: null }); draw(true); return; }
    if (d.more) ui.n[d.more] = +d.to;
    if (d.pick) ui.pick = ui.pick === d.pick ? null : d.pick;
    if (d.month) { const t = new Date((ui.month || today().slice(0, 7)) + "-15T12:00:00Z"); t.setUTCMonth(t.getUTCMonth() + +d.month); ui.month = t.toISOString().slice(0, 7); ui.pick = null; }
    if (d.tier != null) Object.assign(ui, { tier: ui.tier === d.tier ? null : d.tier || null, pick: null, n: {} });
    if (d.day) ui.day = +d.day ? shift(ui.day || today(), +d.day) : null;
    if (d.scope) ui.scope = d.scope;
    if (d.past) { ui.past = d.past; ui.n.past = 0; }
    if (d.log) { ui.log = d.log; ui.n.log = 0; }
    draw(true);
    if (d.tier != null) toApp("smooth");
    if (d.pick && $("picked")) $("picked").scrollIntoView({ block: "nearest" });
  });
  const nav = () => document.body.classList.toggle("in", scrollY > innerHeight * .35);
  addEventListener("scroll", nav, { passive: true });
  let w = innerWidth; addEventListener("resize", () => { coverLine(); if (innerWidth !== w) { w = innerWidth; draw(true); } });

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  at = read(); draw(); cover();
  if (/^#(nfl|cfb|cbb|all\/)/.test(location.hash)) toApp();
  nav(); load();
  window.App = { data: () => data, stats, money, openPicks, series };   // for checks in the console
})();
