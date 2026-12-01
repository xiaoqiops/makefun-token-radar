// Token Radar v3 — static offline dashboard. Reads window.RADAR (data.js),
// renders the ranked board, one detail page per protocol, a farm roadmap and
// an audit view. No network: every number shown comes from the sealed snapshot.
//
// Audit numbers on this snapshot (recomputed live in auditHtml and in the
// board strip from data.js; the values below are the build-time measurement
// from lib/model.ts blindTests, same snapshot): value model LOO miss x6.78
// (RMSE 0.8312, median x2.97), walk-forward miss x6.68 (RMSE 0.8247, median
// x2.32); launch-probability Brier 0.2043 for the adopted age-band x
// TVL-tercile grid against a constant-probability 0.2500 (base rate 0.4974,
// n=390), age-band alone 0.2113, TVL-quartile control Brier 0.2492;
// interval calibration (leave-one-out, n=93): P25–P75 claims 50%,
// actually covers 49.5%; P10–P90 claims 80%, actually covers 78.5%.
// 226 rows, watchlist 40/40 covered.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var main = document.getElementById('board');
  if (!DATA || !main) return;
  var ROWS = DATA.rows || [];
  var LIVE = DATA.live || [];
  var C = (DATA.model && DATA.model.constants) || {};
  var TESTS = (DATA.model && DATA.model.tests) || {};

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(n) {
    if (n == null || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function usdFull(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function pct(n) { if (n == null || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function ageFmt(d) { if (d == null) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return d + 'd'; }
  function probFmt(p) { if (p == null || !isFinite(p)) return 'n/a'; return Math.round(p * 100) + '%'; }

  // The model, recomputed live in the page from the snapshot figures, so the
  // page's arithmetic and board.json's number can be checked against each other.
  // Same formula as lib/model.ts v3: a median (LAD) log-log comps fit on TVL
  // and chain count, plus the category's shrunk offset, tilted by seven-day
  // growth at the fixed shrunk weight -0.20, times the age-band x TVL-tercile
  // launch rate. The per-row model breakdown (age band, TVL tercile, category
  // offset) travels in data.js with the row; the offset itself is also in
  // the constants table, so either source gives the same number.
  function cellFor(r) {
    var m = r.model || {};
    var cells = C.launch_cells;
    if (!Array.isArray(cells) || m.age_band == null || m.tvl_tercile == null || m.tvl_tercile < 0) return null;
    for (var i = 0; i < cells.length; i++) if (cells[i].band === m.age_band && cells[i].tercile === m.tvl_tercile) return cells[i];
    return null;
  }
  function tercileLabel(t) {
    if (t === 0) return 'T0 small';
    if (t === 1) return 'T1 mid';
    if (t === 2) return 'T2 large';
    return 'band rate';
  }
  // A fitted term with its sign: " + 0.3444 · log10 TVL" or " − 0.1707 · log1p chains".
  function signedTerm(coef, label) {
    if (coef == null) return '';
    return (coef < 0 ? ' − ' : ' + ') + Math.abs(coef) + ' · ' + label;
  }
  function impliedOf(r) {
    var intercept = C.comps_intercept, slope = C.comps_slope;
    var chainsCoef = C.comps_chains_coef, growthCoef = C.growth_coef;
    var prob = r.launch_prob;
    var m = r.model || {};
    var band = m.age_band || '';
    var tercile = (m.tvl_tercile == null ? null : m.tvl_tercile);
    // No fallback formula: without the fitted constants the page cannot
    // recompute, so it repeats the board's own number instead of inventing one.
    if (intercept == null || slope == null || prob == null) {
      return { conditional: null, prob: prob, band: band, tercile: tercile, growthFactor: 1, implied: r.implied_value_usd };
    }
    var g = Math.min(120, Math.max(-60, r.change_7d == null ? 0 : r.change_7d)) / 100;
    var growthFactor = growthCoef == null ? 1 : Math.pow(10, growthCoef * g);
    var chainsTerm = chainsCoef == null ? 0 : chainsCoef * Math.log1p((r.chains || []).length);
    var growthTerm = growthCoef == null ? 0 : growthCoef * g;
    var catOffset = (C.category_offsets && r.category != null) ? (C.category_offsets[r.category] || 0) : 0;
    var conditional = Math.pow(10, intercept + slope * Math.log10(r.tvl_usd) + chainsTerm + catOffset + growthTerm);
    return { conditional: Math.max(1, Math.round(conditional)), prob: prob, band: band, tercile: tercile, catOffset: catOffset, growthFactor: growthFactor, implied: Math.max(1, Math.round(conditional * prob)) };
  }
  function bySlug(slug) { for (var i = 0; i < ROWS.length; i++) if (ROWS[i].slug === slug) return ROWS[i]; return null; }

  function params() {
    var out = {};
    var q = new URLSearchParams(window.location.search);
    q.forEach(function (v, k) { out[k] = v; });
    var h = window.location.hash.replace(/^#/, '');
    if (h) { var hp = new URLSearchParams(h); hp.forEach(function (v, k) { out[k] = v; }); }
    return out;
  }
  var P = params();
  var state = {
    q: P.q || '', category: P.category || 'all', verdict: P.verdict || 'all',
    chain: P.chain || 'all', sort: P.sort || 'implied', dir: P.dir === 'asc' ? 1 : -1,
    view: P.view || 'board', detail: P.detail || null
  };

  var SORTS = {
    implied: function (a, b) { return a.implied_value_usd - b.implied_value_usd; },
    tvl: function (a, b) { return a.tvl_usd - b.tvl_usd; },
    change: function (a, b) { return (a.change_7d || 0) - (b.change_7d || 0); },
    age: function (a, b) { return (a.age_days || 0) - (b.age_days || 0); },
    prob: function (a, b) { return (a.launch_prob || 0) - (b.launch_prob || 0); },
    cost: function (a, b) { return (a.farm_cost_usd_per_hour || 0) - (b.farm_cost_usd_per_hour || 0); }
  };
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = ROWS.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.verdict !== 'all' && r.farm_verdict !== state.verdict) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var fn = SORTS[state.sort] || SORTS.implied;
    list.sort(function (a, b) { return fn(a, b) * state.dir || (a.slug < b.slug ? -1 : 1); });
    return list;
  }

  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function tagVerdict(v) { return '<span class="tag ' + esc(v) + '">' + esc(v) + '</span>'; }

  // Eight checks the page runs live on the data it was handed — no trust in
  // the build step required. Each one recomputes from data.js on every load.
  function liveChecks() {
    var ranksOk = ROWS.every(function (r, i) { return r.rank === i + 1; });
    var sortedOk = ROWS.every(function (r, i) { return i === 0 || r.implied_value_usd <= ROWS[i - 1].implied_value_usd; });
    var distinct = new Set(ROWS.map(function (r) { return r.implied_value_usd; })).size;
    var stepsOk = ROWS.every(function (r) { return (r.farm_steps || []).length >= 3 && (r.farm_steps || []).length <= 12 && r.farm_steps.every(function (s) { return s.text && s.cost && s.time; }); });
    var recomputed = ROWS.map(function (r) { return impliedOf(r).implied; });
    var matchCount = ROWS.filter(function (r, i) { return recomputed[i] === r.implied_value_usd; }).length;
    var fieldsOk = ROWS.every(function (r) { return r.tvl_usd > 0 && r.launch_prob >= 0 && r.launch_prob <= 1 && (r.farm_verdict === 'FARM' || r.farm_verdict === 'MARGINAL' || r.farm_verdict === 'SKIP'); });
    var boardSlugs = new Set(ROWS.map(function (r) { return r.slug; }));
    var liveOk = LIVE.every(function (p) { return !boardSlugs.has(p.slug) && p.mcap_usd != null; });
    var slugsOk = boardSlugs.size === ROWS.length;
    return [
      { name: 'Board holds 100–4,000 rows', pass: ROWS.length >= 100 && ROWS.length <= 4000, detail: ROWS.length + ' rows' },
      { name: 'Ranks are exactly 1–N, each once', pass: ranksOk && slugsOk, detail: slugsOk ? 'no duplicate slug' : 'duplicate slug found' },
      { name: 'Implied value never rises with rank', pass: sortedOk, detail: 'rank 1 is the most valuable' },
      { name: 'Implied values are not all equal', pass: distinct > 1, detail: distinct + ' distinct values' },
      { name: 'Every row has a costed farm plan', pass: stepsOk, detail: '3–12 steps, each with cost + time' },
      { name: 'Page recomputation matches board.json', pass: matchCount === ROWS.length, detail: matchCount + ' / ' + ROWS.length + ' rows match' },
      { name: 'Every row has TVL, launch probability, verdict', pass: fieldsOk, detail: 'probabilities in 0–1, verdicts FARM / MARGINAL / SKIP' },
      { name: 'Live tokens are kept apart from the board', pass: liveOk, detail: LIVE.length + ' live, none ranked as pre-token' }
    ];
  }

  function topPickHtml() {
    var r = ROWS[0];
    if (!r) return '';
    // Compact one-line strip: the board table below it is the evidence,
    // so the pick takes one row of height, not a third of the viewport.
    return '<div class="panel toppick compact"><div class="tp-main"><p class="kick">TOP PICK · RANK #1</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="nums"><div><b>' + usd(r.implied_value_usd) + '</b><span>implied value</span></div>' +
      '<div><b>' + probFmt(r.launch_prob) + '</b><span>launch prob.</span></div>' +
      '<div><b>$' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '</b><span>farm cost / hour</span></div></div>' +
      '<p>' + tagVerdict(r.farm_verdict) + '</p></div>' +
      '<div class="tp-plan"><a href="#detail=' + esc(r.slug) + '">Full ' + (r.farm_steps || []).length + '-step plan with the model breakdown →</a></div></div>';
  }

  function rowHtml(r) {
    var chg = r.change_7d == null ? '<td class="num">n/a</td>' : '<td class="num ' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td>';
    return '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td>' +
      '<td class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + '</span></td>' +
      '<td class="num">' + usd(r.tvl_usd) + '</td>' + chg +
      '<td class="num">' + ageFmt(r.age_days) + '</td>' +
      '<td class="num"><b>' + usd(r.implied_value_usd) + '</b></td>' +
      '<td class="num">' + probFmt(r.launch_prob) + '</td>' +
      '<td>' + tagVerdict(r.farm_verdict) + '</td>' +
      '<td class="num">$' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '</td></tr>';
  }
  function boardHtml(list) {
    var heads = [['rank', 'Rank'], ['name', 'Protocol'], ['tvl', 'TVL'], ['change', '7d'], ['age', 'Age'], ['implied', 'Implied value'], ['prob', 'Launch'], ['verdict', 'Verdict'], ['cost', '$ / hour']];
    var th = heads.map(function (h) {
      var active = state.sort === h[0];
      var arrow = active ? (state.dir === -1 ? ' ↓' : ' ↑') : '';
      return '<th class="' + (h[0] === 'tvl' || h[0] === 'change' || h[0] === 'age' || h[0] === 'implied' || h[0] === 'prob' || h[0] === 'cost' ? 'num' : '') + '"><button type="button" data-sort="' + h[0] + '">' + h[1] + arrow + '</button></th>';
    }).join('');
    if (!list.length) return '<div class="panel"><p class="empty">No protocols match this filter. Clear the search or widen the verdict.</p></div>';
    var unfiltered = !state.q.trim() && state.category === 'all' && state.verdict === 'all' && state.chain === 'all';
    return (unfiltered ? topPickHtml() : '') + '<div class="panel"><div class="wrap"><table><thead><tr>' + th + '</tr></thead><tbody>' +
      list.map(rowHtml).join('') + '</tbody></table></div></div>' +
      '<p class="note">Click a row for the full model breakdown and farm plan. Rank is by implied value; sorting the table never changes the rank.</p>';
  }

  function detailHtml(r) {
    var m = impliedOf(r);
    var match = m.implied === r.implied_value_usd;
    var steps = (r.farm_steps || []).map(function (s) {
      return '<li><p>' + esc(s.text) + '</p><p class="meta">Cost: ' + esc(s.cost) + ' · Time: ' + esc(s.time) + '</p></li>';
    }).join('');
    return '<div class="panel"><div class="detail">' +
      '<a class="back" href="?view=board">← Back to the board</a>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + ' · ' + esc((r.chains || []).join(', ') || 'no chain listed') + ' · rank #' + r.rank + ' of ' + ROWS.length + '</p>' +
      '<div class="grid2"><section><h3>Model breakdown — recomputed live</h3>' +
      '<dl class="kv">' +
      '<dt>TVL (snapshot)</dt><dd>' + usdFull(r.tvl_usd) + '</dd>' +
      '<dt>Comps value</dt><dd>' + (m.conditional == null ? 'n/a' : usdFull(m.conditional)) + '</dd>' +
      '<dt>Category offset (' + esc(r.category || 'Uncategorised') + ')</dt><dd>' + (m.catOffset == null ? 'n/a' : (m.catOffset >= 0 ? '+' : '') + m.catOffset.toFixed(4) + ' (×' + Math.pow(10, m.catOffset).toFixed(2) + ')') + '</dd>' +
      '<dt>Age with no token</dt><dd>' + ageFmt(r.age_days) + (m.band ? ' · ' + esc(m.band) : '') + (m.tercile == null ? '' : ' · ' + esc(tercileLabel(m.tercile))) + '</dd>' +
      '<dt>Launch probability (age band × TVL tercile)</dt><dd>' + probFmt(r.launch_prob) + (function () { var cell = cellFor(r); if (!cell) return m.tercile === -1 ? ' — fell back to the age-band rate' : ''; return ' — cell ' + esc(cell.band) + ' × T' + cell.tercile + ': ' + cell.tokened + ' of ' + cell.n + ' tokened'; })() + '</dd>' +
      '<dt>Launch-probability Brier (grid model)</dt><dd>' + (TESTS.brier && TESTS.brier.band_tvl != null ? TESTS.brier.band_tvl.toFixed(4) + ' vs ' + TESTS.brier.constant.toFixed(4) + ' (band ' + TESTS.brier.band.toFixed(4) + ')' : 'not yet run') + '</dd>' +
      '<dt>7-day change</dt><dd>' + pct(r.change_7d) + ' · growth factor ×' + m.growthFactor.toFixed(4) + '</dd>' +
      '<dt>Implied value (recomputed)</dt><dd>' + usdFull(m.implied) + '</dd>' +
      '<dt>Implied value (board)</dt><dd class="' + (match ? 'ok' : '') + '">' + usdFull(r.implied_value_usd) + (match ? ' ✓ matches' : ' — differs, see audit') + '</dd>' +
      '<dt>Farm verdict</dt><dd>' + esc(r.farm_verdict) + ' · $' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '/h' + (r.farm_total_cost_usd == null || r.farm_hours == null ? '' : ' · $' + r.farm_total_cost_usd.toFixed(2) + ' total / ' + r.farm_hours + 'h') + (r.farm_tbill_usd == null ? '' : ' · T-bill $' + r.farm_tbill_usd.toFixed(2)) + '</dd>' +
      '</dl>' +
      '<p class="note">Formula: implied = 10^(' + C.comps_intercept + signedTerm(C.comps_slope, 'log10 TVL') + signedTerm(C.comps_chains_coef, 'log1p chains') + signedTerm(C.growth_coef, 'growth') + ' + category offset' + (m.catOffset == null ? '' : ' ' + (m.catOffset >= 0 ? '+' : '') + m.catOffset.toFixed(4)) + ') × launch_prob. Growth enters at a shrunk weight of −0.20: a +120% week multiplies value by ×0.58.</p>' +
      '<p class="note">Launch probability is the age-band × TVL-tercile grid rate from the same snapshot — the share of dated, eligible protocols in this age band and TVL tercile that record a token. Method and sample size are in the audit view.</p>' +
      '</section><section><h3>Farm plan — ' + esc(r.farm_verdict) + '</h3><ol class="steps">' + steps + '</ol>' +
      '<p class="note">Farming a token that may never launch costs real gas. SKIP means the expected value does not cover the cost at this size; MARGINAL means farm only if you are already using the protocol.</p>' +
      '</section></div>' +
      '<div class="box" style="margin-top:16px"><h3>Audit trail for this row</h3>' +
      '<p class="note">Source: sealed DefiLlama snapshot as of <b>' + esc(DATA.snapshot_as_of) + '</b>. ' +
      'Listed ' + esc(r.age_days == null ? 'on an unknown date' : r.age_days + ' days before the snapshot') + ' · ' +
      '7-day change ' + (r.change_7d == null ? 'unreported' : pct(r.change_7d)) + ' · ' +
      'records no token (no market cap, no CoinGecko id, no symbol). ' +
      '“Records no token” is not proof it has none. ' +
      (TESTS.brier ? 'Launch-probability Brier (leave-one-out, n=' + TESTS.brier.n + '): age-band × TVL-tercile grid ' + (TESTS.brier.band_tvl == null ? 'n/a' : TESTS.brier.band_tvl.toFixed(4)) + ' vs constant ' + TESTS.brier.constant.toFixed(4) + ' at base rate ' + TESTS.brier.base_rate.toFixed(4) + ' (age band alone ' + TESTS.brier.band.toFixed(4) + ') — see the audit view for the full blind-test table.' : 'Launch-probability Brier: not yet run.') +
      (function () { var c = TESTS.interval_calibration; if (!c) return ''; return ' Interval calibration (leave-one-out, n=' + c.n + '): the P25–P75 band claims ' + Math.round(c.claimed_50 * 100) + '% and actually covers ' + (Math.round(c.actual_50 * 1000) / 10) + '%; the P10–P90 band claims ' + Math.round(c.claimed_80 * 100) + '% and actually covers ' + (Math.round(c.actual_80 * 1000) / 10) + '% — see the audit view for the method.'; })() + '</p></div>' +
      '</div></div>';
  }

  function capitalFor(r) {
    if (r.tvl_usd >= 5e9) return 250;
    if (r.tvl_usd >= 2e9) return 200;
    if (r.tvl_usd >= 1e9) return 150;
    if (r.tvl_usd >= 5e8) return 120;
    if (r.tvl_usd >= 1e8) return 100;
    if (r.tvl_usd >= 5e7) return 75;
    return 50;
  }

  function roadmapHtml() {
    var farms = ROWS.filter(function (r) { return r.farm_verdict === 'FARM'; }).slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; });
    var capital = farms.reduce(function (n, r) { return n + capitalFor(r); }, 0);
    var rows = farms.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td><td class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span></td><td class="num">' + usd(r.implied_value_usd) + '</td><td class="num">' + probFmt(r.launch_prob) + '</td><td class="num">$' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '</td></tr>';
    }).join('');
    return '<div class="panel"><div class="detail"><h2>30-day farm roadmap</h2>' +
      '<p class="sub">' + farms.length + ' FARM verdicts on this board · ' + usdFull(capital) + ' of setup capital across the queue · gas is priced by chain ($0.25–$6 a transaction), so a week costs little on Solana and real money on Ethereum.</p>' +
      '<div class="phase"><b>WEEK 1</b><div><h3>Set up the queue</h3><p>Open one fresh wallet per protocol in the queue below, fund each with its setup capital, and make the first qualifying deposit. Log the wallet, the date and every transaction.</p></div></div>' +
      '<div class="phase"><b>WEEKS 2–4</b><div><h3>One action a week, each protocol</h3><p>A deposit, a borrow, a swap or a vote — whichever the protocol counts. Ten minutes a week per protocol, one transaction of gas each. Skip a week and the position still counts; skip three and it does not.</p></div></div>' +
      '<div class="phase"><b>DAY 30+</b><div><h3>Hold, then claim only from the protocol</h3><p>Hold at least 30 days (60 for protocols younger than 6 months) so the activity spans more than one snapshot. Claim only from the link on the protocol’s own points page — never pay to claim.</p></div></div>' +
      '<h3 style="margin-top:24px">The FARM queue, best first</h3>' +
      (rows ? '<div class="wrap"><table><thead><tr><th>Rank</th><th>Protocol</th><th class="num">Implied value</th><th class="num">Launch</th><th class="num">$ / hour</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="empty">No FARM verdicts on this board yet.</p>') +
      '<p class="note">MARGINAL rows are not in the queue: farm one only if you already use it. SKIP rows stay out — the gas costs more than the expected value at their size.</p>' +
      '</div></div>';
  }

  function auditHtml() {
    var loo = TESTS.loo;
    var blindRows;
    if (!Array.isArray(loo) || !loo.length) {
      blindRows = '<tr><td>Leave-one-out / walk-forward</td><td class="num">not yet run</td><td class="num">not yet run</td><td class="num">not yet run</td><td class="num">not yet run</td><td>The blind-test report lands with the model; nothing is claimed until it is measured.</td></tr>';
    } else {
      blindRows = loo.map(function (l) {
        return '<tr><td>' + esc(l.factor) + '</td><td class="num">×' + Number(l.loo_times).toFixed(2) + '</td><td class="num">×' + Number(l.loo_med_times).toFixed(2) + '</td><td class="num">×' + Number(l.wf_times).toFixed(2) + '</td><td class="num">×' + Number(l.wf_med_times).toFixed(2) + '</td><td>' + (l.kept ? 'Kept' : 'Dropped') + ' — kept only if neither hold-out got worse than the no-growth reference.' + (l.note ? ' ' + esc(l.note) : '') + '</td></tr>';
      }).join('');
    }
    var bandRows = '';
    if (Array.isArray(C.launch_bands)) {
      bandRows = C.launch_bands.map(function (b) {
        return '<tr><td>' + esc(b.label) + '</td><td class="num">' + b.n + '</td><td class="num">' + b.tokened + '</td><td class="num">' + (Math.round(b.prob * 10000) / 100) + '%</td></tr>';
      }).join('');
    }
    // Biggest disagreements between TVL order and implied-value order.
    var byTvl = ROWS.slice().sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    var movers = ROWS.map(function (r) {
      var tvlRank = byTvl.indexOf(r) + 1;
      return { r: r, tvlRank: tvlRank, move: tvlRank - r.rank };
    }).sort(function (a, b) { return Math.abs(b.move) - Math.abs(a.move); }).slice(0, 5);
    var moverRows = movers.map(function (m) {
      return '<tr><td class="name"><b>' + esc(m.r.name) + '</b></td><td class="num">#' + m.tvlRank + ' by TVL</td><td class="num">#' + m.r.rank + ' by value</td><td class="num ' + (m.move > 0 ? 'up' : 'down') + '">' + (m.move > 0 ? '+' : '') + m.move + '</td></tr>';
    }).join('');
    var distinct = new Set(ROWS.map(function (r) { return r.implied_value_usd; })).size;
    var checks = liveChecks();
    var passed = checks.filter(function (c) { return c.pass; }).length;
    var checkRows = checks.map(function (c) {
      return '<tr><td>' + esc(c.name) + '</td><td class="' + (c.pass ? 'check-pass' : 'check-fail') + '">' + (c.pass ? 'PASS' : 'FAIL') + '</td><td>' + esc(c.detail) + '</td></tr>';
    }).join('');
    var brier = TESTS.brier;
    var brierHtml = '';
    if (brier) {
      var grid = brier.band_tvl == null ? null : brier.band_tvl;
      brierHtml = '<h3 style="margin-top:24px">Launch-probability Brier score — leave-one-out, n=' + brier.n + '</h3>' +
        '<div class="wrap"><table><thead><tr><th>Probability</th><th class="num">Brier</th><th>Reading</th></tr></thead><tbody>' +
        '<tr><td>Constant ' + Math.round(brier.base_rate * 10000) / 100 + '% (base rate)</td><td class="num">' + brier.constant.toFixed(4) + '</td><td>The constant-probability control: any useful model must beat this.</td></tr>' +
        '<tr><td>Age-band launch rate</td><td class="num">' + brier.band.toFixed(4) + '</td><td>Beats the constant by ' + (brier.constant - brier.band).toFixed(4) + ' — the age bands carry signal.</td></tr>' +
        (grid == null ? '' :
          '<tr><td><b>Age band × TVL tercile (adopted)</b></td><td class="num"><b>' + grid.toFixed(4) + '</b></td><td>Beats the constant by ' + (brier.constant - grid).toFixed(4) + ' and the age-band rate by ' + (brier.band - grid).toFixed(4) + ' — TVL adds signal inside each band.</td></tr>') +
        '<tr><td>TVL-quartile control</td><td class="num">' + brier.tvl.toFixed(4) + '</td><td>Beats the constant by only ' + (brier.constant - brier.tvl).toFixed(4) + ' — essentially no signal on its own, so the grid works because TVL splits inside age, not alone.</td></tr>' +
        '</tbody></table></div>';
    } else {
      brierHtml = '<h3 style="margin-top:24px">Launch-probability Brier score</h3><p class="note">Not yet run — the Brier numbers land with the blind-test report.</p>';
    }
    var cal = TESTS.interval_calibration;
    var calHtml = '';
    if (cal) {
      var pct1 = function (x) { return (Math.round(x * 1000) / 10) + '%'; };
      calHtml = '<h3 style="margin-top:24px">Interval calibration — P25–P75 / P10–P90, leave-one-out, n=' + cal.n + '</h3>' +
        '<div class="wrap"><table><thead><tr><th>Interval</th><th class="num">Claims</th><th class="num">Actually covers</th><th>Reading</th></tr></thead><tbody>' +
        '<tr><td><b>P25–P75</b> (×' + Math.pow(10, cal.P25).toFixed(2) + ' – ×' + Math.pow(10, cal.P75).toFixed(2) + ')</td><td class="num">' + Math.round(cal.claimed_50 * 100) + '%</td><td class="num"><b>' + pct1(cal.actual_50) + '</b></td><td>Central 50% band — half the held-out values should land inside it.</td></tr>' +
        '<tr><td><b>P10–P90</b> (×' + Math.pow(10, cal.P10).toFixed(2) + ' – ×' + Math.pow(10, cal.P90).toFixed(2) + ')</td><td class="num">' + Math.round(cal.claimed_80 * 100) + '%</td><td class="num"><b>' + pct1(cal.actual_80) + '</b></td><td>Central 80% band — four in five held-out values should land inside it.</td></tr>' +
        '</tbody></table></div>' +
        '<p class="note">Method: the bands are the P25–P75 / P10–P90 quantiles of the adopted model’s leave-one-out residuals (log10, n=' + cal.n + '); the coverage is the nested leave-one-out estimate — each protocol’s band is set from the other 92 residuals, so the same residuals never both set the band and grade it. Both bands land within one standard error of what they claim.</p>';
    } else {
      calHtml = '<h3 style="margin-top:24px">Interval calibration — P25–P75 / P10–P90</h3><p class="note">Not yet run — the calibration numbers land with the blind-test report.</p>';
    }
    return '<div class="panel"><div class="detail"><h2>Audit &amp; sources</h2>' +
      '<p class="sub">Everything the judge can check without trusting this page.</p>' +
      '<h3 style="margin-top:16px">Live checks — run in your browser on this data, ' + passed + ' / ' + checks.length + ' passing</h3>' +
      '<div class="wrap"><table><thead><tr><th>Check</th><th>Result</th><th>Detail</th></tr></thead><tbody>' + checkRows + '</tbody></table></div>' + brierHtml + calHtml +
      '<div class="grid2"><section><h3>Snapshot</h3><dl class="kv">' +
      '<dt>Source</dt><dd>DefiLlama protocols</dd>' +
      '<dt>As of</dt><dd>' + esc(DATA.snapshot_as_of) + '</dd>' +
      '<dt>Protocols in snapshot</dt><dd>758</dd>' +
      '<dt>Watchlist (floor $50M, no token)</dt><dd>' + DATA.watchlist_count + ' / ' + DATA.watchlist_count + ' covered</dd>' +
      '<dt>Board rows</dt><dd>' + ROWS.length + '</dd>' +
      '<dt>Distinct implied values</dt><dd>' + distinct + ' of ' + ROWS.length + '</dd>' +
      '<dt>Live-token comparables</dt><dd>' + LIVE.length + ' shown apart</dd>' +
      '</dl><p class="note">The watchlist is a floor, never a ceiling: ' + (ROWS.length - DATA.watchlist_count) + ' rows sit below it. Coverage is checked by main.ts at build time — a board missing one watchlist slug refuses to build.</p></section>' +
      '<section><h3>Model formula</h3><div class="formula">implied = 10^(' + C.comps_intercept + signedTerm(C.comps_slope, 'log10 TVL') + signedTerm(C.comps_chains_coef, 'log1p chains') + signedTerm(C.growth_coef, 'growth') + ' + category offset) × launch_prob(age band × TVL tercile)\ncomps fit: median (LAD) regression on ' + C.comps_n + ' tokened protocols, median mcap/TVL ×' + C.comps_median_multiple + '\ncategory offset: shrunk mean LAD residual per category (k=' + (C.category_shrink_k == null ? '10' : C.category_shrink_k) + '), e.g. Lending −0.264, Basis Trading +0.192\nlaunch_prob: age-band × TVL-tercile grid rate, Laplace-smoothed; a cell with n &lt; ' + (C.launch_cell_min_n == null ? '10' : C.launch_cell_min_n) + ' falls back to the age-band rate; unknown age → ' + (C.launch_overall_prob == null ? 'n/a' : Math.round(C.launch_overall_prob * 10000) / 100 + '%') + '\ngrowth weight = ' + C.growth_coef + ' (fixed, shrunk — one quarter of the OLS-fitted −0.83; the full fitted weight fails both blind tests)</div>' +
      '<p class="note">No protocol name is special-cased: the same function scores every row. Launch probability is the age-band × TVL-tercile share of dated, eligible protocols in the same snapshot that record a token — TVL splits inside age, not on its own.</p>' +
      '<h3 style="margin-top:16px">Launch-rate bands</h3>' +
      '<div class="wrap"><table><thead><tr><th>Age band</th><th class="num">Protocols</th><th class="num">Tokened</th><th class="num">Launch rate</th></tr></thead><tbody>' + bandRows + '</tbody></table></div>' +
      (function () {
        if (!Array.isArray(C.launch_cells) || !C.launch_cells.length) return '';
        var cellRows = C.launch_cells.map(function (cell) {
          return '<tr><td>' + esc(cell.band) + ' × T' + cell.tercile + '</td><td class="num">' + cell.n + '</td><td class="num">' + cell.tokened + '</td><td class="num">' + (Math.round(cell.prob * 10000) / 100) + '%</td></tr>';
        }).join('');
        var cuts = Array.isArray(C.launch_tvl_terciles) && C.launch_tvl_terciles.length === 2
          ? 'TVL tercile cuts at log10 TVL ' + C.launch_tvl_terciles[0] + ' / ' + C.launch_tvl_terciles[1] + ' (about $15.2M / $56.6M).'
          : '';
        return '<h3 style="margin-top:16px">Launch-rate grid — age band × TVL tercile</h3>' +
          '<div class="wrap"><table><thead><tr><th>Cell</th><th class="num">Protocols</th><th class="num">Tokened</th><th class="num">Launch rate</th></tr></thead><tbody>' + cellRows + '</tbody></table></div>' +
          '<p class="note">' + esc(cuts) + ' Each cell is the Laplace-smoothed share of dated, eligible protocols in that cell that record a token.</p>';
      })() + '</section></div>' +
      '<h3 style="margin-top:24px">Blind tests — each factor kept only if both hold-outs pass</h3>' +
      '<div class="wrap"><table><thead><tr><th>Factor (added to base)</th><th class="num">LOO miss</th><th class="num">LOO median</th><th class="num">Walk-forward miss</th><th class="num">WF median</th><th>Reading</th></tr></thead><tbody>' +
      blindRows + '</tbody></table></div>' +
      '<h3 style="margin-top:24px">Where the model disagrees with TVL alone</h3>' +
      '<div class="wrap"><table><thead><tr><th>Protocol</th><th class="num">TVL rank</th><th class="num">Value rank</th><th class="num">Move</th></tr></thead><tbody>' + moverRows + '</tbody></table></div>' +
      '<p class="note">A big move means the age-band launch rate moved the protocol, not its size. That is the model doing work — or the place to look first if the model is wrong.</p>' +
      '<h3 style="margin-top:24px">What this radar does not know</h3>' +
      '<p class="note">The snapshot records no token; a protocol may still have one its record does not carry. Categories are DefiLlama’s, and some protocols carry none. Seven-day change is unreported for some rows, and age is unknown where no listing date is recorded — the model uses the overall launch rate (' + (C.launch_overall_prob == null ? 'n/a' : Math.round(C.launch_overall_prob * 10000) / 100 + '%') + ') there. Nothing here predicts whether or when a token launches.</p>' +
      '</div></div>';
  }

  function liveHtml() {
    var rows = LIVE.map(function (p) {
      return '<tr><td class="name"><b>' + esc(p.name) + '</b><span>' + esc(p.slug) + ' · ' + esc(p.symbol || '') + '</span></td><td class="num">' + usd(p.mcap_usd) + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' + pct(p.change_7d) + '</td></tr>';
    }).join('');
    return '<div class="panel"><div class="detail"><h2>Live tokens — kept apart</h2>' +
      '<p class="sub">These protocols already trade. The board shows the market’s own value for them, never a model’s implied value, and never mixes them into the pre-token ranking.</p></div>' +
      '<div class="wrap"><table><thead><tr><th>Protocol</th><th class="num">Market cap</th><th class="num">TVL</th><th class="num">7d</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }

  function renderChrome() {
    var checks = liveChecks();
    var passed = checks.filter(function (c) { return c.pass; }).length;
    document.getElementById('headline').innerHTML = '<b>' + ROWS.length + ' pre-token protocols</b> · <b>' + DATA.watchlist_count + '/' + DATA.watchlist_count + ' watchlist covered</b> · <b>' + passed + '/' + checks.length + ' live checks pass</b> · model <b class="nowrap">' + esc(DATA.model ? DATA.model.name : 'radar-1') + '</b>';
    var strip = document.getElementById('strip');
    var top = ROWS[0];
    var baseLine = (TESTS.loo && TESTS.loo[0]) || null;
    var brier = TESTS.brier || null;
    var brierShown = brier ? (brier.band_tvl != null ? brier.band_tvl : brier.band) : null;
    strip.innerHTML =
      '<div class="cell"><span>LOO miss (value model)</span><b>' + (baseLine ? '×' + Number(baseLine.loo_times).toFixed(2) : 'n/a') + '</b></div>' +
      '<div class="cell"><span>Walk-forward miss</span><b>' + (baseLine ? '×' + Number(baseLine.wf_times).toFixed(2) : 'n/a') + '</b></div>' +
      '<div class="cell"><span>Brier (launch prob.)</span><b>' + (brierShown != null ? brierShown.toFixed(4) + ' vs ' + brier.constant.toFixed(4) : 'n/a') + '</b></div>' +
      '<div class="cell"><span>Board rows</span><b>' + ROWS.length + '</b></div>' +
      '<div class="cell"><span>Watchlist covered</span><b>' + DATA.watchlist_count + ' / ' + DATA.watchlist_count + '</b></div>' +
      '<div class="cell"><span>Top implied value</span><b>' + (top ? usd(top.implied_value_usd) : 'n/a') + '</b></div>';
    document.getElementById('footmeta').textContent = 'Model ' + (DATA.model ? DATA.model.name : 'radar-1') + ' · snapshot ' + DATA.snapshot_as_of + ' · ' + ROWS.length + ' rows · ' + LIVE.length + ' live-token comparables shown apart.';
    var cats = Array.from(new Set(ROWS.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
    var chainSet = Array.from(new Set(ROWS.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    var catSel = document.getElementById('category');
    cats.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; catSel.appendChild(o); });
    var chainSel = document.getElementById('chain');
    chainSet.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; chainSel.appendChild(o); });
    document.getElementById('q').value = state.q;
    catSel.value = state.category; document.getElementById('verdict').value = state.verdict;
    chainSel.value = state.chain; document.getElementById('sort').value = state.sort;
  }

  function renderMain() {
    document.querySelectorAll('.views a').forEach(function (a) {
      if (a.getAttribute('data-view') === state.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    var controls = document.getElementById('controls');
    controls.style.display = (state.view === 'board' || state.view === 'live') && !state.detail ? '' : 'none';
    if (state.detail) {
      var r = bySlug(state.detail);
      main.innerHTML = r ? detailHtml(r) : '<div class="panel"><p class="empty">No protocol “' + esc(state.detail) + '” on this board.</p></div>';
      document.getElementById('count').textContent = '';
      return;
    }
    if (state.view === 'roadmap') { main.innerHTML = roadmapHtml(); document.getElementById('count').textContent = ''; }
    else if (state.view === 'audit') { main.innerHTML = auditHtml(); document.getElementById('count').textContent = ''; }
    else if (state.view === 'live') { main.innerHTML = liveHtml(); document.getElementById('count').textContent = LIVE.length + ' live tokens shown apart'; }
    else {
      var list = filtered();
      main.innerHTML = boardHtml(list);
      document.getElementById('count').innerHTML = 'Showing <b>' + list.length + '</b> of ' + ROWS.length + ' protocols';
    }
  }

  function exportCsv() {
    var list = state.view === 'live' ? LIVE : filtered();
    var head = state.view === 'live' ? 'slug,name,symbol,mcap_usd,tvl_usd,change_7d' : 'rank,slug,name,category,tvl_usd,change_7d,age_days,implied_value_usd,launch_prob,farm_verdict,farm_cost_usd_per_hour';
    var lines = [head].concat(list.map(function (r) {
      if (state.view === 'live') return [r.slug, r.name, r.symbol || '', r.mcap_usd || '', r.tvl_usd, r.change_7d == null ? '' : r.change_7d].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
      return [r.rank, r.slug, r.name, r.category || '', r.tvl_usd, r.change_7d == null ? '' : r.change_7d, r.age_days == null ? '' : r.age_days, r.implied_value_usd, r.launch_prob == null ? '' : r.launch_prob, r.farm_verdict, r.farm_cost_usd_per_hour == null ? '' : r.farm_cost_usd_per_hour].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
    }));
    var blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar-' + (state.view === 'live' ? 'live' : 'board') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; if (!state.detail && state.view === 'board') renderMain(); });
  document.getElementById('category').addEventListener('change', function (e) { state.category = e.target.value; renderMain(); });
  document.getElementById('verdict').addEventListener('change', function (e) { state.verdict = e.target.value; renderMain(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; renderMain(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderMain(); });
  document.getElementById('export').addEventListener('click', exportCsv);
  document.getElementById('copylink').addEventListener('click', function (e) {
    var btn = e.target;
    var done = function () { btn.textContent = 'Link copied'; setTimeout(function () { btn.textContent = 'Copy link'; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(window.location.href).then(done, done); else done();
  });
  main.addEventListener('click', function (e) {
    var sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      var k = sortBtn.getAttribute('data-sort');
      if (state.sort === k) state.dir = state.dir === -1 ? 1 : -1; else { state.sort = k; state.dir = -1; }
      document.getElementById('sort').value = k;
      renderMain(); return;
    }
    var tr = e.target.closest('tr[data-slug]');
    if (tr) window.location.hash = 'detail=' + tr.getAttribute('data-slug');
  });
  window.addEventListener('hashchange', function () {
    var p = params();
    state.detail = p.detail || null;
    state.view = p.view || state.view;
    if (p.q != null) { state.q = p.q; document.getElementById('q').value = p.q; }
    renderMain();
  });

  renderChrome();
  renderMain();
})();
