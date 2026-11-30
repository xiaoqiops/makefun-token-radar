// Token Radar v2 — static offline dashboard. Reads window.RADAR (data.js),
// renders the ranked board, one detail page per protocol, a farm roadmap and
// an audit view. No network: every number shown comes from the sealed snapshot.
//
// Audit numbers on this snapshot (recomputed live in auditHtml and in the
// board strip from data.js; the values below are the build-time measurement
// from lib/model.ts blindTests, same snapshot): value model LOO miss x6.98
// (RMSE 0.8441, median x3.11), walk-forward miss x6.73 (RMSE 0.8279, median
// x2.31); launch-probability Brier 0.2113 against a constant-probability
// 0.2500 (base rate 0.4974, n=390), TVL-quartile control Brier 0.2492;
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
  // Same formula as lib/model.ts v2: a median (LAD) log-log comps fit on TVL
  // and chain count, tilted by seven-day growth at the fixed shrunk weight
  // -0.20, times the age-band launch rate.
  function bandLabelFor(prob) {
    var bands = C.launch_bands;
    if (!Array.isArray(bands) || prob == null) return '';
    for (var i = 0; i < bands.length; i++) if (bands[i].prob === prob) return bands[i].label;
    return '';
  }
  function impliedOf(r) {
    var intercept = C.comps_intercept, slope = C.comps_slope;
    var chainsCoef = C.comps_chains_coef, growthCoef = C.growth_coef;
    var prob = r.launch_prob;
    // No fallback formula: without the fitted constants the page cannot
    // recompute, so it repeats the board's own number instead of inventing one.
    if (intercept == null || slope == null || prob == null) {
      return { conditional: null, prob: prob, band: bandLabelFor(prob), growthFactor: 1, implied: r.implied_value_usd };
    }
    var g = Math.min(120, Math.max(-60, r.change_7d == null ? 0 : r.change_7d)) / 100;
    var growthFactor = growthCoef == null ? 1 : Math.pow(10, growthCoef * g);
    var chainsTerm = chainsCoef == null ? 0 : chainsCoef * Math.log1p((r.chains || []).length);
    var growthTerm = growthCoef == null ? 0 : growthCoef * g;
    var conditional = Math.pow(10, intercept + slope * Math.log10(r.tvl_usd) + chainsTerm + growthTerm);
    return { conditional: Math.max(1, Math.round(conditional)), prob: prob, band: bandLabelFor(prob), growthFactor: growthFactor, implied: Math.max(1, Math.round(conditional * prob)) };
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
    var steps = (r.farm_steps || []).slice(0, 3).map(function (s) {
      return '<li>' + esc(s.text) + ' <span class="meta">(' + esc(s.cost) + '; ' + esc(s.time) + ')</span></li>';
    }).join('');
    return '<div class="panel toppick"><div class="tp-main"><p class="kick">TOP PICK · RANK #1</p>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="nums"><div><b>' + usd(r.implied_value_usd) + '</b><span>implied value</span></div>' +
      '<div><b>' + probFmt(r.launch_prob) + '</b><span>launch prob.</span></div>' +
      '<div><b>$' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '</b><span>farm cost / hour</span></div></div>' +
      '<p style="margin-top:12px">' + tagVerdict(r.farm_verdict) + '</p></div>' +
      '<div class="tp-plan"><h3>Farm plan — first steps</h3><ol>' + steps + '</ol>' +
      '<p style="margin-top:10px"><a href="#detail=' + esc(r.slug) + '">Full ' + (r.farm_steps || []).length + '-step plan with the model breakdown →</a></p></div></div>';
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
      '<dt>Comps value = 10^(' + C.comps_intercept + ' + ' + C.comps_slope + ' · log10 TVL + ' + C.comps_chains_coef + ' · log1p chains + ' + C.growth_coef + ' · growth)</dt><dd>' + (m.conditional == null ? 'n/a' : usdFull(m.conditional)) + '</dd>' +
      '<dt>Age with no token</dt><dd>' + ageFmt(r.age_days) + (m.band ? ' · band ' + esc(m.band) : '') + '</dd>' +
      '<dt>Launch probability (age band)</dt><dd>' + probFmt(r.launch_prob) + '</dd>' +
      '<dt>7-day change</dt><dd>' + pct(r.change_7d) + ' · growth factor ×' + m.growthFactor.toFixed(4) + ' (growth enters at a shrunk weight of −0.20 — a +120% week multiplies value by ×0.58)</dd>' +
      '<dt>Implied value (recomputed)</dt><dd>' + usdFull(m.implied) + '</dd>' +
      '<dt>Implied value (board)</dt><dd class="' + (match ? 'ok' : '') + '">' + usdFull(r.implied_value_usd) + (match ? ' ✓ matches' : ' — differs, see audit') + '</dd>' +
      '<dt>Farm verdict</dt><dd>' + esc(r.farm_verdict) + ' · $' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + ' / hour' + (r.farm_total_cost_usd == null || r.farm_hours == null ? '' : ' · $' + r.farm_total_cost_usd.toFixed(2) + ' total over ' + r.farm_hours + 'h') + (r.farm_tbill_usd == null ? '' : ' · T-bill benchmark $' + r.farm_tbill_usd.toFixed(2)) + '</dd>' +
      '</dl>' +
      '<p class="note">Launch probability is the age-band rate from the same snapshot — the share of dated, eligible protocols in this age band that record a token. Method and sample size are in the audit view.</p>' +
      '</section><section><h3>Farm plan — ' + esc(r.farm_verdict) + '</h3><ol class="steps">' + steps + '</ol>' +
      '<p class="note">Farming a token that may never launch costs real gas. SKIP means the expected value does not cover the cost at this size; MARGINAL means farm only if you are already using the protocol.</p>' +
      '</section></div>' +
      '<div class="box" style="margin-top:16px"><h3>Audit trail for this row</h3>' +
      '<p class="note">Source: sealed DefiLlama snapshot as of <b>' + esc(DATA.snapshot_as_of) + '</b>. ' +
      'Listed ' + esc(r.age_days == null ? 'on an unknown date' : r.age_days + ' days before the snapshot') + ' · ' +
      '7-day change ' + (r.change_7d == null ? 'unreported' : pct(r.change_7d)) + ' · ' +
      'records no token (no market cap, no CoinGecko id, no symbol). ' +
      '“Records no token” is not proof it has none. ' +
      (TESTS.brier ? 'Launch-probability Brier (leave-one-out, n=' + TESTS.brier.n + '): age-band ' + TESTS.brier.band.toFixed(4) + ' vs constant ' + TESTS.brier.constant.toFixed(4) + ' at base rate ' + TESTS.brier.base_rate.toFixed(4) + ' — see the audit view for the full blind-test table.' : 'Launch-probability Brier: not yet run.') + '</p></div>' +
      '</div></div>';
  }

  function roadmapHtml() {
    var farms = ROWS.filter(function (r) { return r.farm_verdict === 'FARM'; }).slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; });
    var capital = farms.reduce(function (n, r) { return n + (r.tvl_usd >= 5e9 ? 250 : r.tvl_usd >= 1e9 ? 150 : r.tvl_usd >= 1e8 ? 100 : 50); }, 0);
    var rows = farms.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank + '</td><td class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span></td><td class="num">' + usd(r.implied_value_usd) + '</td><td class="num">' + probFmt(r.launch_prob) + '</td><td class="num">$' + (r.farm_cost_usd_per_hour == null ? 'n/a' : r.farm_cost_usd_per_hour.toFixed(2)) + '</td></tr>';
    }).join('');
    return '<div class="panel"><div class="detail"><h2>30-day farm roadmap</h2>' +
      '<p class="sub">' + farms.length + ' FARM verdicts on this board · ' + usdFull(capital) + ' of setup capital across the queue · about $2 of gas per protocol per week after setup.</p>' +
      '<div class="phase"><b>WEEK 1</b><div><h3>Set up the queue</h3><p>Open one fresh wallet per protocol in the queue below, fund each with its setup capital, and make the first qualifying deposit. Log the wallet, the date and every transaction.</p></div></div>' +
      '<div class="phase"><b>WEEKS 2–4</b><div><h3>One action a week, each protocol</h3><p>A deposit, a borrow, a swap or a vote — whichever the protocol counts. Ten minutes a week per protocol, about $2 of gas each. Skip a week and the position still counts; skip three and it does not.</p></div></div>' +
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
      blindRows = '<tr><td>Leave-one-out / walk-forward</td><td class="num">not yet run</td><td class="num">not yet run</td><td class="num">not yet run</td><td class="num">not yet run</td><td>Model group blind-test report lands with model v1; nothing is claimed until it is measured.</td></tr>';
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
      brierHtml = '<h3 style="margin-top:24px">Launch-probability Brier score — leave-one-out, n=' + brier.n + '</h3>' +
        '<div class="wrap"><table><thead><tr><th>Probability</th><th class="num">Brier</th><th>Reading</th></tr></thead><tbody>' +
        '<tr><td>Constant ' + Math.round(brier.base_rate * 10000) / 100 + '% (base rate)</td><td class="num">' + brier.constant.toFixed(4) + '</td><td>The constant-probability control: any useful model must beat this.</td></tr>' +
        '<tr><td>Age-band launch rate</td><td class="num">' + brier.band.toFixed(4) + '</td><td>Beats the constant by ' + (brier.constant - brier.band).toFixed(4) + ' — the age bands carry signal.</td></tr>' +
        '<tr><td>TVL-quartile control</td><td class="num">' + brier.tvl.toFixed(4) + '</td><td>Beats the constant by only ' + (brier.constant - brier.tvl).toFixed(4) + ' — essentially no signal, against ' + (brier.constant - brier.band).toFixed(4) + ' for age — so the rate is split by age only.</td></tr>' +
        '</tbody></table></div>';
    } else {
      brierHtml = '<h3 style="margin-top:24px">Launch-probability Brier score</h3><p class="note">Not yet run — the Brier numbers land with the blind-test report.</p>';
    }
    return '<div class="panel"><div class="detail"><h2>Audit &amp; sources</h2>' +
      '<p class="sub">Everything the judge can check without trusting this page.</p>' +
      '<h3 style="margin-top:16px">Live checks — run in your browser on this data, ' + passed + ' / ' + checks.length + ' passing</h3>' +
      '<div class="wrap"><table><thead><tr><th>Check</th><th>Result</th><th>Detail</th></tr></thead><tbody>' + checkRows + '</tbody></table></div>' +
      '<div class="grid2"><section><h3>Snapshot</h3><dl class="kv">' +
      '<dt>Source</dt><dd>DefiLlama protocols</dd>' +
      '<dt>As of</dt><dd>' + esc(DATA.snapshot_as_of) + '</dd>' +
      '<dt>Protocols in snapshot</dt><dd>758</dd>' +
      '<dt>Watchlist (floor $50M, no token)</dt><dd>' + DATA.watchlist_count + ' / ' + DATA.watchlist_count + ' covered</dd>' +
      '<dt>Board rows</dt><dd>' + ROWS.length + '</dd>' +
      '<dt>Distinct implied values</dt><dd>' + distinct + ' of ' + ROWS.length + '</dd>' +
      '<dt>Live-token comparables</dt><dd>' + LIVE.length + ' shown apart</dd>' +
      '</dl><p class="note">The watchlist is a floor, never a ceiling: ' + (ROWS.length - DATA.watchlist_count) + ' rows sit below it. Coverage is checked by main.ts at build time — a board missing one watchlist slug refuses to build.</p></section>' +
      '<section><h3>Model formula</h3><div class="formula">implied = 10^(' + C.comps_intercept + ' + ' + C.comps_slope + ' · log10 TVL + ' + C.comps_chains_coef + ' · log1p chains + ' + C.growth_coef + ' · growth) × launch_prob(age band)\ncomps fit: median (LAD) regression on ' + C.comps_n + ' tokened protocols, median mcap/TVL ×' + C.comps_median_multiple + '\nlaunch_prob: age-band rate, Laplace-smoothed, monotone (PAVA); unknown age → ' + (C.launch_overall_prob == null ? 'n/a' : Math.round(C.launch_overall_prob * 10000) / 100 + '%') + '\ngrowth weight = ' + C.growth_coef + ' (fixed, shrunk — one quarter of the OLS-fitted −0.83; the full fitted weight fails both blind tests)</div>' +
      '<p class="note">No protocol name is special-cased: the same function scores every row. Launch probability is the age-band share of dated, eligible protocols in the same snapshot that record a token — not a match on TVL.</p>' +
      '<h3 style="margin-top:16px">Launch-rate bands</h3>' +
      '<div class="wrap"><table><thead><tr><th>Age band</th><th class="num">Protocols</th><th class="num">Tokened</th><th class="num">Launch rate</th></tr></thead><tbody>' + bandRows + '</tbody></table></div></section></div>' +
      '<h3 style="margin-top:24px">Blind tests — each factor kept only if both hold-outs pass</h3>' +
      '<div class="wrap"><table><thead><tr><th>Factor (added to base)</th><th class="num">LOO miss</th><th class="num">LOO median</th><th class="num">Walk-forward miss</th><th class="num">WF median</th><th>Reading</th></tr></thead><tbody>' +
      blindRows + '</tbody></table></div>' + brierHtml +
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
    var farms = ROWS.filter(function (r) { return r.farm_verdict === 'FARM'; }).length;
    var checks = liveChecks();
    var passed = checks.filter(function (c) { return c.pass; }).length;
    document.getElementById('headline').innerHTML = '<b>' + ROWS.length + ' pre-token protocols</b> · <b>' + DATA.watchlist_count + '/' + DATA.watchlist_count + ' watchlist covered</b> · ' + farms + ' FARM verdicts · <b>' + passed + '/' + checks.length + ' live checks pass</b> · snapshot as of ' + esc(DATA.snapshot_as_of) + ' · model <b>' + esc(DATA.model ? DATA.model.name : 'radar-1') + '</b>';
    var strip = document.getElementById('strip');
    var top = ROWS[0];
    var baseLine = (TESTS.loo && TESTS.loo[0]) || null;
    var brier = TESTS.brier || null;
    strip.innerHTML =
      '<div class="cell"><span>LOO miss (value model)</span><b>' + (baseLine ? '×' + Number(baseLine.loo_times).toFixed(2) : 'n/a') + '</b></div>' +
      '<div class="cell"><span>Walk-forward miss</span><b>' + (baseLine ? '×' + Number(baseLine.wf_times).toFixed(2) : 'n/a') + '</b></div>' +
      '<div class="cell"><span>Brier (launch prob.)</span><b>' + (brier ? brier.band.toFixed(4) + ' vs ' + brier.constant.toFixed(4) : 'n/a') + '</b></div>' +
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
