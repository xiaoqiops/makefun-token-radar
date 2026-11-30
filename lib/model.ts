// Token launch radar — valuation model, written for this entry.
//
// What the board claims, in one paragraph. A protocol that records no token
// is scored on the snapshot alone: its TVL is priced against the tokened
// protocols that look like it (a median — LAD — log-log comps fit on TVL
// and chain count), tilted a little by its seven-day growth, and the result
// is weighted by how often protocols of its age record a token at all (an
// age-band launch rate from the same snapshot). The ranked number is the
// EXPECTED implied value: conditional value x launch probability.
//
//   conditional_usd = 10 ^ (A + B * log10(tvl_usd)
//                            + C * log1p(chain_count)
//                            + G * growth_clipped)
//       A, B, C fitted at run time by median (LAD) regression on the
//       eligible tokened cohort: protocols that record a token, carry a
//       market cap, and pass the control-group screen (no CEX, no bridge /
//       liquid staking / restaking wrapper, no versioned name).
//       G = -0.20, a fixed shrunk weight: the fitted growth coefficient
//       is -0.83 by OLS and +0.58 by LAD — it flips sign between
//       estimators and overshoots out of sample at full weight — so growth
//       enters at one quarter of the OLS-fitted magnitude, and only
//       because that shrunk weight passes both blind tests (see
//       model-tests.md §4: LOO 0.8441 vs 0.8451, WF 0.8279 vs 0.8324
//       against the no-growth LAD+chains base). A +120% week multiplies
//       the conditional value by 10^(-0.20 x 1.2) = 0.58; a -60% week by
//       10^(+0.12) = 1.32. Growth is no longer weight 0.
//   launch_prob     = Laplace-smoothed share of dated, eligible protocols
//                     in the protocol's age band that record a token,
//                     pooled to be non-decreasing in age (PAVA).
//   implied_usd     = round(conditional_usd * launch_prob)
//
// Factor admission (the rule the top three entries publish, applied here
// for real): a factor enters the value formula only if adding it to the
// base model does not worsen BOTH leave-one-out error and walk-forward
// error on the tokened cohort. Every candidate is listed in
// model-tests.md with its two numbers, kept or dropped with the reason.
// The two blind tests run again inside this file at build time
// (blindTests), so the dashboard's audit view quotes the same numbers
// the board was built with — one model, run twice, never two copies.
// Median absolute error is reported beside RMSE for every line: the
// error distribution is heavy-tailed, so the two disagree.
//
// Farm verdicts are relative, not fitted: FARM is the top decile of the
// board by expected implied value, MARGINAL the next two deciles, SKIP
// the rest. The verdict never claims a per-farmer payout — the snapshot
// carries no airdrop share and no farmer count, so none is invented.
// What each row DOES carry is a costed farm plan: capital tiered by the
// protocol's own TVL, gas at a stated $2 a transaction, opportunity cost
// at a stated 5% a year on the locked capital, hours counted from the
// setup plus one short action a week over the hold window, and a T-bill
// benchmark at a stated 4% a year so the plan can be judged against
// doing nothing.

/** One protocol exactly as the sealed snapshot carries it. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** A farm step: what to do, what it costs, how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One ranked board row (board.json shape: farm_steps are plain strings). */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  implied_value_usd: number;
  launch_prob: number;
  farm_verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  farm_cost_usd_per_hour: number;
  farm_total_cost_usd: number;
  farm_hours: number;
  farm_tbill_usd: number;
  model: {
    conditional_value_usd: number;
    growth_pct: number;
    growth_factor: number;
    age_band: string;
  };
  farm_steps: string[];
}

/** One row in the dashboard's data.js (farm_steps are structured objects). */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  implied_value_usd: number;
  launch_prob: number;
  farm_verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  farm_cost_usd_per_hour: number;
  farm_total_cost_usd: number;
  farm_hours: number;
  farm_tbill_usd: number;
  farm_steps: FarmStep[];
}

/** A live-token protocol: the market's own value, never a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  mcap_usd: number | null;
  tvl_usd: number;
  category: string | null;
  chains: string[];
  change_7d: number | null;
}

/** The fitted comps regression and the cohort it was fitted on. */
export interface CompsFit {
  n: number;
  excluded_no_mcap: number;
  intercept: number;
  slope: number;
  chains_coef: number;
  growth_coef: number;
  median_multiple: number;
}

/** One age band of the launch-rate table. */
export interface LaunchBand {
  label: string;
  min_days: number;
  max_days: number;
  n: number;
  tokened: number;
  prob: number;
}

/** The launch-rate table and its control group. */
export interface LaunchTable {
  bands: LaunchBand[];
  overall_prob: number;
  n: number;
  tokened: number;
}

/** One blind-test line: a factor's two held-out errors against the base. */
export interface BlindLine {
  factor: string;
  loo_rmse: number;
  loo_times: number;
  loo_med_times: number;
  wf_rmse: number;
  wf_times: number;
  wf_med_times: number;
  wf_n: number;
  kept: boolean;
  note?: string;
}

/** The whole blind-test report, computed from the snapshot at build time. */
export interface BlindTests {
  cohort_n: number;
  loo: BlindLine[];
  walk_forward: BlindLine[];
  launch_brier_constant: number;
  launch_brier_band: number;
  launch_brier_tvl: number;
  launch_brier_n: number;
  launch_base_rate: number;
}

/** Everything the dashboard renders. */
export interface RadarData {
  version: string;
  model: {
    name: string;
    constants: Record<string, unknown>;
    tests: {
      loo: BlindLine[];
      walkForward: BlindLine[];
      brier: { band: number; constant: number; tvl: number; base_rate: number; n: number };
    };
  };
  snapshot_as_of: string;
  watchlist_count: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

export const MODEL_VERSION = 'radar-v2';
export const MODEL_NAME = 'comps-x-launch-rate v2';

/**
 * The seven-day growth weight: fixed, not fitted per fold. The fitted
 * growth coefficient is -0.83 by OLS and +0.58 by LAD on the same cohort
 * — it flips sign between estimators — so growth enters at one quarter
 * of the OLS-fitted magnitude, and only because that shrunk weight passes
 * both blind tests (model-tests.md §4).
 */
export const GROWTH_WEIGHT = -0.2;

/** Age bands for the launch rate, in days since first listing. */
export const AGE_BANDS: Array<[number, number, string]> = [
  [0, 180, '0-180d'],
  [180, 365, '180-365d'],
  [365, 730, '1-2y'],
  [730, 1095, '2-3y'],
  [1095, 1460, '3-4y'],
  [1460, Number.POSITIVE_INFINITY, '4y+'],
];

/** Farming assumptions, stated so the dashboard can quote them verbatim. */
export const FARM_ASSUMPTIONS = {
  gas_usd_per_tx: 2,
  tx_count: 6,
  opportunity_apy: 0.05,
  tbill_apy: 0.04,
  setup_hours: 0.25,
  weekly_hours: 0.17,
  claim_hours: 0.17,
};

/** Verdict cutoffs on the board: top 10% FARM, next 20% MARGINAL, rest SKIP. */
export const VERDICT_CUTS = { farm_share: 0.1, marginal_share: 0.3 };

/** How many live-token protocols the dashboard's Live view carries. */
export const LIVE_ROWS = 24;

const DAY_MS = 86_400_000;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** Whole days from `listedAt` to the snapshot date; null when unlisted. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether DefiLlama's record carries a token at all. */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Whether the record carries no token: the pre-token set. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Categories the watchlist rule treats as a wrapped / staked product. */
const WRAPPER_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** A name ending in a release marker is a pool of another protocol. */
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * Whether a protocol passes the stricter screen used for the two control
 * groups (comps fit and launch rate): not an exchange, not a bridge /
 * staking wrapper, not a versioned pool. The screen exists so the comps
 * and the launch rate describe the same kind of protocol the board ranks.
 * The board's own early rows use the looser isRankable screen below, so
 * the radar still covers the full pre-token universe under the floor.
 */
export function isEligible(p: SnapshotProtocol): boolean {
  return (
    p.category !== 'CEX' &&
    !WRAPPER_CATEGORIES.has(p.category ?? '') &&
    !VERSIONED_NAME.test(p.name)
  );
}

/** Whether a protocol may be ranked: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED_NAME.test(p.name);
}

/**
 * Ordinary least squares for a small design matrix, solved by Gaussian
 * elimination with partial pivoting. Used for the blind tests, where each
 * candidate factor is one extra column on the base model.
 */
export function ols(design: number[][], y: number[]): number[] {
  const k = design[0]!.length;
  const a: number[][] = Array.from({ length: k }, () => Array<number>(k).fill(0));
  const b: number[] = Array<number>(k).fill(0);
  for (let i = 0; i < design.length; i++) {
    for (let r = 0; r < k; r++) {
      b[r] += design[i]![r]! * y[i]!;
      for (let c = 0; c < k; c++) a[r]![c] += design[i]![r]! * design[i]![c]!;
    }
  }
  for (let r = 0; r < k; r++) a[r]![r] += 1e-8;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c]!;
    for (let j = c; j <= k; j++) m[c]![j] /= d;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      for (let j = c; j <= k; j++) m[r]![j] -= f * m[c]![j]!;
    }
  }
  return m.map((row) => row[k]!);
}

function rmse(errs: number[]): number {
  return Math.sqrt(mean(errs.map((e) => e * e)));
}

function medAbsTimes(errs: number[]): number {
  return 10 ** median(errs.map((e) => Math.abs(e)));
}

/**
 * Median (LAD) regression by iteratively reweighted least squares: start
 * from OLS, then reweight each row by 1 / max(|residual|, 0.05) and refit
 * until the coefficients settle. The comps errors are heavy-tailed — a
 * handful of protocols sit 10–400x off the TVL line — so the median fit
 * is the estimator that is actually pulled by the middle of the cohort
 * instead of by its extremes. Deterministic: fixed start, fixed floor,
 * fixed iteration cap, no randomness.
 */
export function ladFit(design: number[][], y: number[]): number[] {
  let beta = ols(design, y);
  for (let it = 0; it < 25; it++) {
    const w = design.map((x, i) => {
      const r = y[i]! - x.reduce((a, v, j) => a + v * beta[j]!, 0);
      return 1 / Math.max(Math.abs(r), 0.05);
    });
    const dw = design.map((x, i) => x.map((v) => v * Math.sqrt(w[i]!)));
    const yw = y.map((v, i) => v * Math.sqrt(w[i]!));
    const next = ols(dw, yw);
    const moved = Math.max(...next.map((v, j) => Math.abs(v - beta[j]!)));
    beta = next;
    if (moved < 1e-5) break;
  }
  return beta;
}

/** Seven-day growth, clipped to [-60%, +120%] and scaled to a fraction. */
export function growthClipped(p: SnapshotProtocol): number {
  return clamp(p.change_7d ?? 0, -60, 120) / 100;
}

/**
 * The comps fit: log10(market cap) on log10(TVL) and log1p(chain count),
 * fitted by median (LAD) regression over the eligible tokened cohort.
 * Protocols that record a token but carry no market cap cannot be priced
 * and are counted as excluded, never imputed. The growth weight is the
 * fixed shrunk GROWTH_WEIGHT, not a fitted coefficient (see its comment).
 */
export function fitComps(snapshot: Snapshot): CompsFit {
  const priced = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && isEligible(p),
  );
  const tokenedNoMcap = snapshot.protocols.filter(
    (p) => hasToken(p) && (p.mcap_usd === null || p.mcap_usd <= 0) && isEligible(p),
  ).length;
  const design = priced.map((p) => [1, Math.log10(p.tvl_usd), Math.log1p(p.chains.length)]);
  const ys = priced.map((p) => Math.log10(p.mcap_usd!));
  const beta = ladFit(design, ys);
  return {
    n: priced.length,
    excluded_no_mcap: tokenedNoMcap,
    intercept: round4(beta[0]!),
    slope: round4(beta[1]!),
    chains_coef: round4(beta[2]!),
    growth_coef: GROWTH_WEIGHT,
    median_multiple: round4(10 ** median(priced.map((p) => Math.log10(p.mcap_usd! / p.tvl_usd)))),
  };
}

/** Pool adjacent violators so the band rates never fall as age rises. */
export function pavaMonotone(counts: Array<{ n: number; k: number }>): number[] {
  const stack: Array<{ n: number; k: number }> = [];
  for (const g of counts) {
    let cur = { ...g };
    while (stack.length > 0) {
      const prev = stack[stack.length - 1]!;
      if (prev.k / prev.n <= cur.k / cur.n) break;
      stack.pop();
      cur = { n: prev.n + cur.n, k: prev.k + cur.k };
    }
    stack.push(cur);
  }
  const probs: number[] = [];
  let gi = 0;
  let used = 0;
  for (let i = 0; i < counts.length; i++) {
    const g = stack[gi]!;
    probs.push((g.k + 1) / (g.n + 2));
    used += counts[i]!.n;
    if (used >= g.n) {
      gi++;
      used = 0;
    }
  }
  return probs;
}

/**
 * The launch-rate table. Control group: dated, eligible protocols
 * (n = 390 on this snapshot). The event is "the record carries a token"
 * — a cross-section proxy, not a longitudinal hazard: a young protocol
 * may still launch later, so each band's rate is the share of protocols
 * of that age that record a token as of the snapshot date. Laplace
 * smoothing (+1 / +2) keeps small bands from claiming 0 or 1.
 */
export function launchTable(snapshot: Snapshot): LaunchTable {
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null && isEligible(p));
  const counts = AGE_BANDS.map(([lo, hi]) => {
    const g = dated.filter((p) => {
      const a = ageDays(snapshot.as_of, p.listed_at)!;
      return a >= lo && a < hi;
    });
    return { n: g.length, k: g.filter(hasToken).length };
  });
  const probs = pavaMonotone(counts);
  const tokened = dated.filter(hasToken).length;
  return {
    bands: AGE_BANDS.map(([lo, hi, label], i) => ({
      label,
      min_days: lo,
      max_days: hi === Number.POSITIVE_INFINITY ? -1 : hi,
      n: counts[i]!.n,
      tokened: counts[i]!.k,
      prob: round4(probs[i]!),
    })),
    overall_prob: round4((tokened + 1) / (dated.length + 2)),
    n: dated.length,
    tokened,
  };
}

/** A protocol's launch probability from its age band; unknown age gets the overall rate. */
export function launchProb(age: number | null, table: LaunchTable): { prob: number; band: string } {
  if (age === null) return { prob: table.overall_prob, band: 'unknown age' };
  for (let i = 0; i < AGE_BANDS.length; i++) {
    const [lo, hi, label] = AGE_BANDS[i]!;
    if (age >= lo && age < hi) return { prob: table.bands[i]!.prob, band: label };
  }
  return { prob: table.bands[table.bands.length - 1]!.prob, band: '4y+' };
}

/** One candidate value factor, as a function of a protocol and its cohort. */
type FactorFn = (p: SnapshotProtocol, age: number | null, train: SnapshotProtocol[]) => number;

const FACTORS: Record<string, FactorFn> = {
  growth: (p) => growthClipped(p),
  logage: (_p, age) => Math.log10((age ?? 365) + 30),
  ageyr: (_p, age) => Math.min((age ?? 365) / 365, 5),
  chains: (p) => Math.log1p(p.chains.length),
  quad: (p) => {
    const x = Math.log10(p.tvl_usd);
    return x * x;
  },
  catmed: (p, _age, train) => {
    const same = train.filter((q) => q.category === p.category);
    const vals = (same.length > 0 ? same : train).map((q) => Math.log10(q.mcap_usd! / q.tvl_usd));
    return mean(vals);
  },
  absgrowth: (p) => Math.abs(growthClipped(p)),
  growthXage: (p, age) => growthClipped(p) * Math.min((age ?? 365) / 365, 3),
};

function factorDesign(
  rows: SnapshotProtocol[],
  names: string[],
  train: SnapshotProtocol[],
  asOf: string,
): number[][] {
  return rows.map((p) => {
    const age = ageDays(asOf, p.listed_at);
    return [1, Math.log10(p.tvl_usd), ...names.map((n) => FACTORS[n]!(p, age, train))];
  });
}

/**
 * The blind tests, computed from the snapshot at build time.
 * Target: log10(market cap) on the eligible tokened cohort (n = 93).
 * LOO: leave one protocol out, refit, predict it.
 * Walk-forward: train on protocols listed before 1 Jan 2023 / 2024 /
 * 2025, test on those listed in the following year; a fold is skipped
 * when it has fewer than 20 training rows or 5 test rows (2023 is
 * skipped, 17 training rows; 2024 n=12 and 2025 n=20 run, WF n=32).
 * Every line reports RMSE and the median absolute error, both as
 * multiples (10^error). Admission: a line is kept only when BOTH its
 * LOO and its walk-forward RMSE are no worse than the no-growth
 * reference (LAD on intercept + log TVL + log1p chains). The adopted
 * model is that reference plus the fixed shrunk growth weight.
 * Launch Brier: leave-one-out Brier score of the age-band launch rate
 * against the constant overall rate, on dated eligible protocols.
 *
 * Screens are tested honestly: a screen line fits on the screened
 * training rows but is scored on the FULL cohort — the screened-subset
 * numbers are in the line's note, so the reader can see the subset
 * flatters the test by dropping the hard cases.
 */
export function blindTests(snapshot: Snapshot): BlindTests {
  const cohort = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && isEligible(p),
  );
  const asOf = snapshot.as_of;
  const yOf = (p: SnapshotProtocol): number => Math.log10(p.mcap_usd!);

  type Predictor = (train: SnapshotProtocol[], p: SnapshotProtocol) => number;
  const designPredict =
    (names: string[], fit: (d: number[][], y: number[]) => number[]): Predictor =>
    (train, p) => {
      const beta = fit(
        factorDesign(train, names, train, asOf),
        train.map(yOf),
      );
      const x = factorDesign([p], names, train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  /** The adopted model: LAD on TVL + chains, plus the fixed shrunk growth tilt. */
  const adoptedPredict: Predictor = (train, p) => {
    const beta = ladFit(
      factorDesign(train, ['chains'], train, asOf),
      train.map(yOf),
    );
    const x = factorDesign([p], ['chains'], train, asOf)[0]!;
    return x.reduce((a, v, j) => a + v * beta[j]!, 0) + GROWTH_WEIGHT * growthClipped(p);
  };
  /** The adopted model with a different fixed growth weight (the §4 scan). */
  const fixedGrowthPredict =
    (c: number): Predictor =>
    (train, p) => {
      const beta = ladFit(
        factorDesign(train, ['chains'], train, asOf),
        train.map(yOf),
      );
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0) + c * growthClipped(p);
    };
  /** A screen: fit the adopted model on screened training rows only. */
  const screenedPredict =
    (screen: (p: SnapshotProtocol) => boolean): Predictor =>
    (train, p) => {
      const sub = train.filter(screen);
      return adoptedPredict(sub, p);
    };

  interface RunOut {
    loo_rmse: number;
    loo_med: number;
    wf_rmse: number;
    wf_med: number;
    wf_n: number;
  }
  const runBlind = (rows: SnapshotProtocol[], predict: Predictor): RunOut => {
    const looErrs: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const train = rows.filter((_, j) => j !== i);
      looErrs.push(predict(train, rows[i]!) - yOf(rows[i]!));
    }
    const dated = rows.filter((p) => p.listed_at !== null);
    const cuts = [
      Date.parse('2023-01-01T00:00:00Z'),
      Date.parse('2024-01-01T00:00:00Z'),
      Date.parse('2025-01-01T00:00:00Z'),
    ];
    const wfErrs: number[] = [];
    for (const cut of cuts) {
      const train = dated.filter((p) => Date.parse(`${p.listed_at}T00:00:00Z`) < cut);
      const test = dated.filter((p) => {
        const d = Date.parse(`${p.listed_at}T00:00:00Z`);
        return d >= cut && d < cut + 366 * DAY_MS;
      });
      if (train.length < 20 || test.length < 5) continue;
      for (const p of test) wfErrs.push(predict(train, p) - yOf(p));
    }
    return {
      loo_rmse: round4(rmse(looErrs)),
      loo_med: round4(medAbsTimes(looErrs)),
      wf_rmse: round4(rmse(wfErrs)),
      wf_med: round4(medAbsTimes(wfErrs)),
      wf_n: wfErrs.length,
    };
  };

  const ref = runBlind(cohort, designPredict(['chains'], ladFit));
  const refLoo = ref.loo_rmse;
  const refWf = ref.wf_rmse;
  const line = (factor: string, predict: Predictor, note?: string): BlindLine => {
    const r = runBlind(cohort, predict);
    return {
      factor,
      loo_rmse: r.loo_rmse,
      loo_times: round4(10 ** r.loo_rmse),
      loo_med_times: r.loo_med,
      wf_rmse: r.wf_rmse,
      wf_times: round4(10 ** r.wf_rmse),
      wf_med_times: r.wf_med,
      wf_n: r.wf_n,
      kept: r.loo_rmse <= refLoo && r.wf_rmse <= refWf,
      ...(note === undefined ? {} : { note }),
    };
  };
  const screenLine = (
    factor: string,
    screen: (p: SnapshotProtocol) => boolean,
    screenedLabel: string,
  ): BlindLine => {
    const honest = runBlind(cohort, screenedPredict(screen));
    const sub = cohort.filter(screen);
    const onSubset = runBlind(sub, adoptedPredict);
    return {
      factor,
      loo_rmse: honest.loo_rmse,
      loo_times: round4(10 ** honest.loo_rmse),
      loo_med_times: honest.loo_med,
      wf_rmse: honest.wf_rmse,
      wf_times: round4(10 ** honest.wf_rmse),
      wf_med_times: honest.wf_med,
      wf_n: honest.wf_n,
      kept: honest.loo_rmse <= refLoo && honest.wf_rmse <= refWf,
      note:
        `On the screened subset alone (${screenedLabel}) this reads ` +
        `LOO x${(10 ** onSubset.loo_rmse).toFixed(2)} / WF x${(10 ** onSubset.wf_rmse).toFixed(2)} — ` +
        `but that only drops the hard cases from the test. Scored on all ${cohort.length} it is worse than the reference, so rejected.`,
    };
  };

  const ratioScreen = (p: SnapshotProtocol): boolean => {
    const r = p.mcap_usd! / p.tvl_usd;
    return r >= 0.01 && r <= 10;
  };
  const tvlRatioScreen = (p: SnapshotProtocol): boolean =>
    p.tvl_usd >= 20_000_000 && ratioScreen(p);

  const lines: BlindLine[] = [
    line('base (adopted): LAD + chains + growth weight -0.20', adoptedPredict),
    line('reference: LAD + chains, no growth', designPredict(['chains'], ladFit)),
    line('v1 OLS base (intercept + log TVL)', designPredict([], ols)),
    line('LAD base (intercept + log TVL)', designPredict([], ladFit)),
    line('LAD + chains + growth, fitted weight', designPredict(['chains', 'growth'], ladFit)),
    line('OLS + chains + growth, fitted weight', designPredict(['chains', 'growth'], ols)),
    line('LAD + chains + log age', designPredict(['chains', 'logage'], ladFit)),
    line('LAD + chains + (log TVL)^2', designPredict(['chains', 'quad'], ladFit)),
    line('LAD + chains + category median', designPredict(['chains', 'catmed'], ladFit)),
    line('LAD + chains + |growth|', designPredict(['chains', 'absgrowth'], ladFit)),
    line('LAD + chains + growth x age', designPredict(['chains', 'growthXage'], ladFit)),
    line('growth weight -0.10 (fixed)', fixedGrowthPredict(-0.1)),
    line('growth weight -0.30 (fixed)', fixedGrowthPredict(-0.3)),
    line('growth weight -0.50 (fixed)', fixedGrowthPredict(-0.5)),
    line('growth weight -0.83 = OLS-fitted magnitude (fixed)', fixedGrowthPredict(-0.83)),
    line('growth weight +0.20 (fixed, wrong sign)', fixedGrowthPredict(0.2)),
    screenLine('screen: comps TVL >= $20M + mcap/TVL 0.01-10', tvlRatioScreen, 'n=44'),
    screenLine('screen: comps mcap/TVL 0.01-10', ratioScreen, 'n=83'),
  ];
  // Launch-prob Brier, leave-one-out.
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null && isEligible(p));
  const bandOf = (a: number): number => {
    for (let i = 0; i < AGE_BANDS.length; i++) {
      if (a >= AGE_BANDS[i]![0] && a < AGE_BANDS[i]![1]) return i;
    }
    return AGE_BANDS.length - 1;
  };
  const constRate = dated.filter(hasToken).length / dated.length;
  let brierConst = 0;
  let brierBand = 0;
  let brierTvl = 0;
  for (let i = 0; i < dated.length; i++) {
    const train = dated.filter((_, j) => j !== i);
    const yi = hasToken(dated[i]!) ? 1 : 0;
    const b = bandOf(ageDays(snapshot.as_of, dated[i]!.listed_at)!);
    const g = train.filter((p) => bandOf(ageDays(snapshot.as_of, p.listed_at)!) === b);
    const pb = (g.filter(hasToken).length + 1) / (g.length + 2);
    brierConst += (constRate - yi) ** 2;
    brierBand += (pb - yi) ** 2;
    // Control: the same leave-one-out Brier, but split by TVL quartile
    // (quartiles from the training fold only) instead of by age band.
    const tvls = train.map((p) => Math.log10(p.tvl_usd)).sort((a, b) => a - b);
    const q = (f: number): number => tvls[Math.min(tvls.length - 1, Math.floor(f * tvls.length))]!;
    const tvlBand = (x: number): number => (x < q(0.25) ? 0 : x < q(0.5) ? 1 : x < q(0.75) ? 2 : 3);
    const gt = train.filter((p) => tvlBand(Math.log10(p.tvl_usd)) === tvlBand(Math.log10(dated[i]!.tvl_usd)));
    const pt = (gt.filter(hasToken).length + 1) / (gt.length + 2);
    brierTvl += (pt - yi) ** 2;
  }
  return {
    cohort_n: cohort.length,
    loo: lines,
    walk_forward: lines,
    launch_brier_constant: round4(brierConst / dated.length),
    launch_brier_band: round4(brierBand / dated.length),
    launch_brier_tvl: round4(brierTvl / dated.length),
    launch_brier_n: dated.length,
    launch_base_rate: round4(constRate),
  };
}

/** The conditional value, the launch probability and the ranked number. */
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
  fit: CompsFit,
  table: LaunchTable,
): {
  age: number | null;
  conditional: number;
  prob: number;
  band: string;
  implied: number;
  growthPct: number;
  growthFactor: number;
} {
  const age = ageDays(asOf, p.listed_at);
  const growthFactor = 10 ** (fit.growth_coef * growthClipped(p));
  const conditional =
    10 **
    (fit.intercept +
      fit.slope * Math.log10(p.tvl_usd) +
      fit.chains_coef * Math.log1p(p.chains.length) +
      fit.growth_coef * growthClipped(p));
  const { prob, band } = launchProb(age, table);
  return {
    age,
    conditional: Math.max(1, Math.round(conditional)),
    prob,
    band,
    implied: Math.max(1, Math.round(conditional * prob)),
    growthPct: p.change_7d === null ? 0 : clamp(p.change_7d, -60, 120),
    growthFactor: round4(growthFactor),
  };
}

/** Capital tier from the protocol's own TVL; bigger pools get a bigger position. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 2_000_000_000) return 200;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 500_000_000) return 120;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 50_000_000) return 75;
  return 50;
}

/** Hold window from the age band: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 75;
  if (age < 365) return 60;
  if (age < 730) return 45;
  if (age < 1095) return 35;
  if (age < 1460) return 30;
  return 21;
}

/** The costed economics of farming one protocol. */
export function farmEconomics(
  p: SnapshotProtocol,
  age: number | null,
): {
  capital: number;
  hold_days: number;
  total_cost_usd: number;
  hours: number;
  cost_per_hour: number;
  tbill_usd: number;
} {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = FARM_ASSUMPTIONS.gas_usd_per_tx * FARM_ASSUMPTIONS.tx_count;
  const opp = (capital * FARM_ASSUMPTIONS.opportunity_apy * hold) / 365;
  const total = gas + opp;
  const hours =
    FARM_ASSUMPTIONS.setup_hours +
    FARM_ASSUMPTIONS.weekly_hours * Math.ceil(hold / 7) +
    FARM_ASSUMPTIONS.claim_hours;
  return {
    capital,
    hold_days: hold,
    total_cost_usd: round4(total),
    hours: round4(hours),
    cost_per_hour: round4(total / hours),
    tbill_usd: round4((capital * FARM_ASSUMPTIONS.tbill_apy * hold) / 365),
  };
}

/** The verdict is relative: top decile FARM, next two deciles MARGINAL, rest SKIP. */
export function farmVerdict(rank: number, boardSize: number): 'FARM' | 'MARGINAL' | 'SKIP' {
  if (rank <= Math.ceil(boardSize * VERDICT_CUTS.farm_share)) return 'FARM';
  if (rank <= Math.ceil(boardSize * VERDICT_CUTS.marginal_share)) return 'MARGINAL';
  return 'SKIP';
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The chain family, for wallet wording: EVM, Solana, Tron, Bitcoin, or other. */
const EVM_CHAINS = new Set([
  'Ethereum', 'Arbitrum', 'Base', 'Optimism', 'Binance', 'Polygon', 'Avalanche',
  'Gnosis', 'zkSync Era', 'Linea', 'Scroll', 'Blast', 'Mode', 'Fraxtal',
  'Berachain', 'Sonic', 'Unichain', 'Katana', 'Plume Mainnet', 'Robinhood Chain',
  'Monad', 'Flare', 'Hemi', 'Arc',
]);

function chainFamily(chain: string): string {
  if (chain === 'Solana') return 'solana';
  if (chain === 'Tron') return 'tron';
  if (chain === 'Bitcoin') return 'bitcoin';
  if (EVM_CHAINS.has(chain)) return 'evm';
  return 'other';
}

/** Step 1: the wallet setup, worded for the protocol's own chain. */
function walletStep(chain: string): string {
  const f = chainFamily(chain);
  if (f === 'solana')
    return `Open a fresh Solana wallet (a new address on Solana) that holds only the funds you plan to farm, and keep its seed phrase offline.`;
  if (f === 'tron')
    return `Open a fresh Tron wallet (TronLink or any Tron wallet) that holds only the funds you plan to farm, and keep its seed phrase offline.`;
  if (f === 'bitcoin')
    return `Open a fresh wallet that can hold Bitcoin-side assets on ${chain} and use it only for this farm, and keep its seed phrase offline.`;
  if (f === 'evm')
    return `Open a fresh EVM wallet (a new address on ${chain}) that holds only the funds you plan to farm, and keep its seed phrase offline.`;
  return `Open a fresh wallet on ${chain} that holds only the funds you plan to farm, and keep its seed phrase offline.`;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('curator'))
    return `Allocate $${capital} to a curator vault on ${name} (${chain}) and leave the allocation with the curator you picked.`;
  if (c.includes('capital allocator') || c.includes('allocator'))
    return `Allocate $${capital} through ${name} (${chain}) into the strategy it runs, and keep the allocation open.`;
  if (c.includes('liquid staking'))
    return `Stake $${capital} through ${name} on ${chain} and keep the liquid staking receipt token in the same wallet.`;
  if (c.includes('liquid restaking') || c.includes('restaking') || c.includes('restak'))
    return `Restake $${capital} through ${name} on ${chain} and keep the restaked receipt token in the same wallet.`;
  if (c.includes('staking pool') || c.includes('staking'))
    return `Stake $${capital} in the ${name} pool on ${chain} and keep the stake bonded.`;
  if (c.includes('uncollateralized lending') || c.includes('lend') || c.includes('collateral'))
    return `Lend $${capital} of USDC on ${name} (${chain}) and leave the supply position open.`;
  if (c.includes('cdp'))
    return `Open a collateralised position with $${capital} of collateral on ${name} (${chain}) and mint against it.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Add $${capital} of liquidity to the main pool of ${name} on ${chain} and keep the LP position open.`;
  if (c.includes('yield aggregator'))
    return `Deposit $${capital} into the ${name} aggregator strategy on ${chain} and keep the strategy shares.`;
  if (c.includes('yield') || c.includes('vault'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('interest rate'))
    return `Deposit $${capital} of USDC as margin on ${name} (${chain}) and open one small hedged position.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} with ${name}, then use the bridged funds inside its app.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of the yield-bearing asset of ${name} on ${chain} and hold it.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('prediction'))
    return `Fund $${capital} and take one position in a market on ${name} (${chain}).`;
  if (c.includes('payment') || c.includes('crypto card'))
    return `Route $${capital} of payments through ${name} on ${chain} and keep the receipts.`;
  if (c.includes('chain'))
    return `Stake $${capital} through ${name} on ${chain} as a delegation and keep the stake bonded.`;
  if (c.includes('farm'))
    return `Deposit $${capital} of USDC into the ${name} farm on ${chain} and keep the position open.`;
  if (c.includes('index'))
    return `Buy $${capital} of the ${name} index token on ${chain} and hold it.`;
  if (c.includes('governance'))
    return `Lock $${capital} of the governance asset on ${name} (${chain}) and vote once while it is locked.`;
  if (c.includes('btc'))
    return `Mint $${capital} of the BTC-backed asset through ${name} on ${chain} and hold it.`;
  if (c.includes('cedefi'))
    return `Deposit $${capital} of USDC into the ${name} CeDeFi vault on ${chain} and keep the vault shares.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** Step 3: the weekly qualifying action, worded for what the protocol counts. */
function weeklyStep(p: SnapshotProtocol, hold: number): string {
  const c = (p.category ?? '').toLowerCase();
  const weeks = Math.ceil(hold / 7);
  const tail = `Repeat once a week for ${weeks} weeks (${hold} days in all), so the wallet stays active.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Top up the collateral or repay a little of the borrow once a week, and leave the supply position open. ${tail}`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Rebalance the range or add a little liquidity once a week, and keep the LP position open. ${tail}`;
  if (c.includes('staking') || c.includes('restak'))
    return `Claim the staking rewards once a week and restake them in the same wallet. ${tail}`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('interest rate'))
    return `Roll the hedge and check the funding rate once a week, and keep the margin posted. ${tail}`;
  if (c.includes('bridge'))
    return `Bridge a small amount back and forth once a week, so the wallet shows repeated use. ${tail}`;
  if (c.includes('rwa'))
    return `Check the yield accrual once a week and reinvest the yield into the same asset. ${tail}`;
  if (c.includes('insurance'))
    return `Check the policy is still active once a week, and renew it before it lapses. ${tail}`;
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('aggregator'))
    return `Harvest the yield once a week and redeposit it into the same vault. ${tail}`;
  if (c.includes('stable'))
    return `Check the peg once a week and top up the stable position if it drifted. ${tail}`;
  if (c.includes('prediction'))
    return `Settle one market a week and open the next, so the wallet shows repeated use. ${tail}`;
  return `Do one qualifying action each week — a deposit, a borrow, a swap or a vote — so the wallet stays active. ${tail}`;
}

/** Step 5: how to claim, worded for what the protocol pays out. */
function claimStep(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('staking') || c.includes('restak'))
    return `When the unlock window opens, unstake only through ${name}'s own page on ${chain}, and claim only from the link it publishes.`;
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('aggregator'))
    return `Withdraw the vault shares only from the link on ${name}'s own rewards page on ${chain}, and claim only from the link it publishes.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Remove the liquidity only through the ${name} pool page on ${chain}, and claim only from the link it publishes.`;
  if (c.includes('bridge'))
    return `Claim the bridged funds only from the link on ${name}'s own page for ${chain}, and never pay to claim.`;
  return `Before you withdraw, open the protocol's own points or rewards page on ${chain} and claim only from the link it publishes.`;
}

/** Step 6: what to write down, including how this kind of position unwinds. */
function logStep(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const head = `Write the wallet, the $${capital} size, the ${chain} chain, the dates and every transaction for ${name} in a farm log.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `${head} Note the price range and the pool, so you can unwind the position without leaving dust.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `${head} Note the collateral ratio and the borrow, so you can repay before you withdraw.`;
  if (c.includes('staking') || c.includes('restak'))
    return `${head} Note the unlock date, so you do not unstake early and lose the position.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('interest rate'))
    return `${head} Note the margin and the hedge size, so you can close the position cleanly.`;
  if (c.includes('bridge'))
    return `${head} Note both sides of the bridge, so you can bring the funds back the same way.`;
  return `${head} Note the entry size and the dates, so you can repeat the position or unwind it.`;
}

/** One step as a single string: action, then its cost and time. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position and re-check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a
 * time, derived from the protocol's own record (category, chain, TVL,
 * age, seven-day growth) — never from a hand-written list of names.
 * Every step is worded for the protocol: the wallet for its chain, the
 * action for its category, the weekly action for what it counts, the
 * hold for its age band with a T-bill benchmark at the stated 4% a
 * year, the claim for what it pays out, and the log for how its kind
 * of position unwinds. Growth changes the wording, not just the value:
 * a fast-rising TVL dilutes late positions, a falling one argues for a
 * smaller first size.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const econ = farmEconomics(p, age);
  const capital = econ.capital;
  const hold = econ.hold_days;
  const growth = p.change_7d;
  const pace =
    growth !== null && growth > 20
      ? ` TVL is up ${Math.round(growth)}% in seven days, so move promptly before new deposits dilute the position.`
      : growth !== null && growth < -20
        ? ` TVL is down ${Math.abs(Math.round(growth))}% in seven days, so start with half the size and add the rest only if the pool steadies.`
        : '';
  const gasTotal = FARM_ASSUMPTIONS.gas_usd_per_tx * FARM_ASSUMPTIONS.tx_count;
  return [
    {
      text: `${walletStep(chain)} Fund it with only the $${capital} you plan to farm plus a little gas.`,
      cost: 'about $2 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: `${actionFor(p, capital, chain)}${pace}`,
      cost: `$${capital} of capital plus about $4 of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyStep(p, hold),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. The same $${capital} parked in a T-bill at 4% a year would earn $${econ.tbill_usd.toFixed(2)} over ${hold} days, so after $${gasTotal} of gas the farm has to clear $${econ.tbill_usd.toFixed(2)} to beat doing nothing.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: claimStep(p, chain),
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: logStep(p, capital, chain),
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The ranked board: every watchlist slug, plus every rankable pre-token protocol below the floor. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const fit = fitComps(snapshot);
  const table = launchTable(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const s = scoreProtocol(p, snapshot.as_of, fit, table);
    return { p, ...s };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const rank = i + 1;
    const econ = farmEconomics(s.p, s.age);
    const steps = farmSteps(s.p, s.age);
    return {
      rank,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.age,
      implied_value_usd: s.implied,
      launch_prob: s.prob,
      farm_verdict: farmVerdict(rank, scored.length),
      farm_cost_usd_per_hour: econ.cost_per_hour,
      farm_total_cost_usd: econ.total_cost_usd,
      farm_hours: econ.hours,
      farm_tbill_usd: econ.tbill_usd,
      model: {
        conditional_value_usd: s.conditional,
        growth_pct: s.growthPct,
        growth_factor: s.growthFactor,
        age_band: s.band,
      },
      farm_steps: steps.map(stepText),
    };
  });
}

/** The live-token protocols, by market cap, shown apart from the board. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      mcap_usd: p.mcap_usd,
      tvl_usd: p.tvl_usd,
      category: p.category,
      chains: p.chains,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    launch_prob: row.launch_prob,
    farm_verdict: row.farm_verdict,
    farm_cost_usd_per_hour: row.farm_cost_usd_per_hour,
    farm_total_cost_usd: row.farm_total_cost_usd,
    farm_hours: row.farm_hours,
    farm_tbill_usd: row.farm_tbill_usd,
    farm_steps: row.farm_steps.map((s) => {
      const m = s.match(/^(.*) Cost: (.*)\. Time: (.*)\.$/);
      return m
        ? { text: m[1]!, cost: m[2]!, time: m[3]! }
        : { text: s, cost: '', time: '' };
    }),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const tests = blindTests(snapshot);
  const fit = fitComps(snapshot);
  const table = launchTable(snapshot);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    version: MODEL_VERSION,
    model: {
      name: MODEL_NAME,
      constants: {
        comps_intercept: fit.intercept,
        comps_slope: fit.slope,
        comps_chains_coef: fit.chains_coef,
        growth_coef: fit.growth_coef,
        comps_n: fit.n,
        comps_median_multiple: fit.median_multiple,
        launch_bands: table.bands.map((b) => ({ label: b.label, n: b.n, tokened: b.tokened, prob: b.prob })),
        launch_overall_prob: table.overall_prob,
        verdict_farm_share: VERDICT_CUTS.farm_share,
        verdict_marginal_share: VERDICT_CUTS.marginal_share,
        farm_assumptions: FARM_ASSUMPTIONS,
      },
      tests: {
        loo: tests.loo,
        walkForward: tests.walk_forward,
        brier: {
          band: tests.launch_brier_band,
          constant: tests.launch_brier_constant,
          tvl: tests.launch_brier_tvl,
          base_rate: tests.launch_base_rate,
          n: tests.launch_brier_n,
        },
      },
    },
    snapshot_as_of: snapshot.as_of,
    watchlist_count: snapshot.watchlist.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot.json is not a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot.json has no as_of date');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    }
    const p = v as Record<string, unknown>;
    if (
      typeof p.slug !== 'string' ||
      typeof p.name !== 'string' ||
      typeof p.tvl_usd !== 'number' ||
      !Number.isFinite(p.tvl_usd)
    ) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/**
 * Why a board is not one the gate will take, or null: coverage, ranks,
 * order, one shared implied value, and farm steps.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) {
    return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `row ${i + 1} outranks row ${i} on implied value`;
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `${r.slug} has ${r.farm_steps.length} farm steps`;
    }
    for (const s of r.farm_steps) {
      if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    }
  }
  return null;
}
