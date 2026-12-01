// Token launch radar — valuation model, written for this entry.
//
// What the board claims, in one paragraph. A protocol that records no token
// is scored on the snapshot alone: its TVL is priced against the tokened
// protocols that look like it (a median — LAD — log-log comps fit on TVL
// and chain count, plus a shrunk category offset: categories whose tokens
// systematically trade above or below the TVL line get part of that
// deviation, shrunk toward zero by sample size), tilted a little by its
// seven-day growth, and the result is weighted by how often protocols of
// its age and TVL tier record a token at all (an age-band x TVL-tercile
// launch rate from the same snapshot, falling back to the age band when
// the cell is thin). The ranked number is the EXPECTED implied value:
// conditional value x launch probability.
//
//   conditional_usd = 10 ^ (A + B * log10(tvl_usd)
//                            + C * log1p(chain_count)
//                            + D_category
//                            + G * growth_clipped)
//       A, B, C fitted at run time by median (LAD) regression on the
//       eligible tokened cohort: protocols that record a token, carry a
//       market cap, and pass the control-group screen (no CEX, no bridge /
//       liquid staking / restaking wrapper, no versioned name).
//       D_category is the category's shrunk mean LAD residual,
//       (n / (n + 10)) * mean residual, fitted on the same cohort at run
//       time; categories with no priced comps get 0. Lending sits at
//       x0.54, Basis Trading at x1.56 — the offset is a measured
//       category multiple, not a hand-written list of names.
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
//                     in the protocol's age band AND TVL tercile that
//                     record a token (cell n >= 10, else the age-band
//                     rate); pooled to be non-decreasing in age (PAVA)
//                     at the band level.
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
// The launch rate is admitted the same way: a launch-rate variant is
// adopted only if its leave-one-out Brier score beats the age-band rate
// (0.2113) on the same dated cohort — and the win is checked against a
// shuffle null (see model-tests.md §3).
//
// Farm verdicts are relative, not fitted: FARM is the top decile of the
// board by expected implied value, MARGINAL the next two deciles, SKIP
// the rest. The verdict never claims a per-farmer payout — the snapshot
// carries no airdrop share and no farmer count, so none is invented.
// What each row DOES carry is a costed farm plan: capital tiered by the
// protocol's own TVL, gas priced per transaction by the chain it runs on
// (Ethereum $6, Bitcoin $4, other L1s $2, L2s $0.50, Solana $0.25,
// Tron $0.50 — a stated table, not a flat $2), one transaction per
// on-chain action (fund, act, one a week, claim, unwind), opportunity cost
// at a stated 5% a year on the locked capital, hours counted from the
// setup plus one short action a week over the hold window, and a T-bill
// benchmark at a stated 4% a year so the plan can be judged against
// doing nothing. The plan is ten steps: wallet, verify, act, the
// category's own risk check, the weekly action, the hold with its T-bill
// comparison, claim, unwind, log, and the verdict as an economic
// conclusion ($/hour against the T-bill) instead of a bare label.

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
    category_offset: number;
    tvl_tercile: number;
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
  model: {
    conditional_value_usd: number;
    growth_pct: number;
    growth_factor: number;
    age_band: string;
    category_offset: number;
    tvl_tercile: number;
  };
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
  /** Shrunk category offsets in log10 units (see CAT_SHRINK_K). */
  category_offsets: Record<string, number>;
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

/** One age-band x TVL-tercile cell of the launch-rate table. */
export interface LaunchCell {
  band: string;
  tercile: number;
  n: number;
  tokened: number;
  prob: number;
}

/** The launch-rate table and its control group. */
export interface LaunchTable {
  bands: LaunchBand[];
  cells: LaunchCell[];
  /** log10(TVL) tercile cutoffs from the dated control group. */
  tvl_terciles: [number, number];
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
  interval_calibration: IntervalCalibration;
  launch_brier_constant: number;
  launch_brier_band: number;
  launch_brier_tvl: number;
  launch_brier_band_tvl: number;
  launch_brier_n: number;
  launch_base_rate: number;
  /** Every other launch-rate variant tried, by name (see model-tests.md §3). */
  launch_brier_variants: Record<string, number>;
}

/**
 * Interval calibration of the adopted value model, computed from its
 * leave-one-out predictions on the tokened cohort (n = 93).
 *
 * The band is the P25–P75 / P10–P90 range of the LOO residuals
 * (log10 actual − log10 predicted): a prediction's interval is the
 * prediction shifted by those quantiles, i.e. a multiplicative band
 * of 10^P25 – 10^P75 (claims 50% coverage) and 10^P10 – 10^P90
 * (claims 80%). The actual coverage is the honest leave-one-out
 * estimate: for each protocol the band is re-derived from the other
 * 92 residuals and the protocol's own value is checked against it,
 * so the same residuals never both set the band and grade it.
 * The endpoints quoted are the full-sample quantiles (the band as
 * published); the coverage is the nested estimate. Method and
 * numbers are written up in model-tests.md §4.
 */
export interface IntervalCalibration {
  n: number;
  /** P25 of the LOO residuals, log10 units (lower end of the 50% band). */
  P25: number;
  /** P75 of the LOO residuals, log10 units (upper end of the 50% band). */
  P75: number;
  /** Claimed coverage of the P25–P75 band: 0.5. */
  claimed_50: number;
  /** Actual coverage of the P25–P75 band (nested leave-one-out). */
  actual_50: number;
  /** P10 of the LOO residuals, log10 units (lower end of the 80% band). */
  P10: number;
  /** P90 of the LOO residuals, log10 units (upper end of the 80% band). */
  P90: number;
  /** Claimed coverage of the P10–P90 band: 0.8. */
  claimed_80: number;
  /** Actual coverage of the P10–P90 band (nested leave-one-out). */
  actual_80: number;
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
      interval_calibration: IntervalCalibration;
      brier: {
        band: number;
        constant: number;
        tvl: number;
        base_rate: number;
        n: number;
        band_tvl: number;
        variants: Record<string, number>;
      };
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

export const MODEL_VERSION = 'radar-v3';
export const MODEL_NAME = 'comps-x-launch-rate v3';

/**
 * The seven-day growth weight: fixed, not fitted per fold. The fitted
 * growth coefficient is -0.83 by OLS and +0.58 by LAD on the same cohort
 * — it flips sign between estimators — so growth enters at one quarter
 * of the OLS-fitted magnitude, and only because that shrunk weight passes
 * both blind tests (model-tests.md §4).
 */
export const GROWTH_WEIGHT = -0.2;

/**
 * Category partial pooling: a category's offset is its mean LAD residual
 * shrunk by n / (n + CAT_SHRINK_K) toward zero. k = 10 is the middle of
 * the tested range (3–40 all pass both blind tests; k = 10 has the best
 * walk-forward of the three kept settings, see model-tests.md §4). The
 * offset is fitted on the training fold inside each blind-test fold, so
 * a held-out protocol never contributes to its own offset.
 */
export const CAT_SHRINK_K = 10;

/** A launch-rate cell is used only when it holds at least this many protocols. */
export const LAUNCH_CELL_MIN_N = 10;

/** Age bands for the launch rate, in days since first listing. */
export const AGE_BANDS: Array<[number, number, string]> = [
  [0, 180, '0-180d'],
  [180, 365, '180-365d'],
  [365, 730, '1-2y'],
  [730, 1095, '2-3y'],
  [1095, 1460, '3-4y'],
  [1460, Number.POSITIVE_INFINITY, '4y+'],
];

/** Farming assumptions, stated so the dashboard can quote them verbatim.
 * Gas is priced per transaction by chain family, not a flat rate: an
 * Ethereum mainnet transaction costs about $6, Bitcoin about $4, other
 * L1s about $2, L2s about $0.50, Solana about $0.25 and Tron about $0.50.
 * A plan pays for one transaction per on-chain action — fund, act, one a
 * week over the hold, claim, unwind — so 4 + weeks transactions in all.
 * Hours count every step's time: setup, verify, the risk check, one
 * short action a week, claim, unwind and the log. */
export const FARM_ASSUMPTIONS = {
  gas_usd_per_tx_by_chain: {
    ethereum: 6,
    bitcoin: 4,
    evm_l1: 2,
    evm_l2: 0.5,
    solana: 0.25,
    tron: 0.5,
    other: 2,
  },
  evm_l2_chains: [
    'Arbitrum', 'Base', 'BOB', 'Corn', 'Etherlink', 'Fluent', 'Fraxtal',
    'Hibachi', 'Ink', 'Katana', 'Linea', 'Lisk', 'Mantle', 'Manta',
    'MegaETH', 'Metis', 'Mode', 'Morph', 'Op_Bnb', 'Optimism',
    'Plume Mainnet', 'Polygon', 'Polygon zkEVM', 'RISE', 'Scroll',
    'Soneium', 'Stable', 'Starknet', 'Swellchain', 'Taiko', 'Tempo',
    'Unichain', 'World Chain', 'X Layer', 'ZIGChain', 'Zircuit',
    'zkSync Era',
  ],
  opportunity_apy: 0.05,
  tbill_apy: 0.04,
  setup_hours: 0.25,
  verify_hours: 0.17,
  risk_hours: 0.17,
  weekly_hours: 0.17,
  claim_hours: 0.17,
  unwind_hours: 0.17,
  log_hours: 0.08,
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
export function ladFit(design: number[][], y: number[], floor = 0.05): number[] {
  let beta = ols(design, y);
  for (let it = 0; it < 25; it++) {
    const w = design.map((x, i) => {
      const r = y[i]! - x.reduce((a, v, j) => a + v * beta[j]!, 0);
      return 1 / Math.max(Math.abs(r), floor);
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

/** Linear-interpolation quantile of a sorted-or-unsorted sample (numpy's default). */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Solve a small dense linear system by Gaussian elimination with partial pivoting. */
export function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const k = bIn.length;
  const m = aIn.map((row, i) => [...row, bIn[i]!]);
  for (let c = 0; c < k; c++) {
    let piv = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let j = c; j <= k; j++) m[c]![j] /= d;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      for (let j = c; j <= k; j++) m[r]![j] -= f * m[c]![j]!;
    }
  }
  return m.map((row) => row[k]!);
}

/**
 * Logistic regression by Newton-Raphson (fixed iteration cap, ridge 1e-4,
 * z clipped to +/-30). Deterministic: zero start, no randomness. Used for
 * the launch-rate logit variants and for the IPW selection model.
 */
export function logitFit(design: number[][], y: number[]): number[] {
  const k = design[0]!.length;
  let beta = Array<number>(k).fill(0);
  for (let it = 0; it < 100; it++) {
    const g = Array<number>(k).fill(0);
    const h: number[][] = Array.from({ length: k }, () => Array<number>(k).fill(0));
    for (let i = 0; i < design.length; i++) {
      const z = clamp(
        design[i]!.reduce((a, v, j) => a + v * beta[j]!, 0),
        -30,
        30,
      );
      const pr = 1 / (1 + Math.exp(-z));
      const w = pr * (1 - pr) + 1e-6;
      for (let r = 0; r < k; r++) {
        g[r] += design[i]![r]! * (y[i]! - pr) - 1e-4 * beta[r]!;
        for (let c = 0; c < k; c++) h[r]![c] += design[i]![r]! * design[i]![c]! * w;
      }
    }
    for (let r = 0; r < k; r++) h[r]![r] += 1e-4;
    const step = solveLinear(h, g);
    let moved = 0;
    for (let j = 0; j < k; j++) {
      beta[j] += step[j]!;
      moved = Math.max(moved, Math.abs(step[j]!));
    }
    if (moved < 1e-7) break;
  }
  return beta;
}

/**
 * Huber M-estimator by IRLS with a MAD scale (fixed per fit, from OLS
 * residuals). k = 1.345 is the standard 95%-efficiency constant.
 */
export function huberFit(design: number[][], y: number[], kHuber = 1.345): number[] {
  let beta = ols(design, y);
  const r0 = design.map((x, i) => y[i]! - x.reduce((a, v, j) => a + v * beta[j]!, 0));
  const med0 = median(r0);
  const s = 1.4826 * median(r0.map((r) => Math.abs(r - med0))) || 1;
  for (let it = 0; it < 50; it++) {
    const w = design.map((x, i) => {
      const r = y[i]! - x.reduce((a, v, j) => a + v * beta[j]!, 0);
      const u = r / (kHuber * s);
      return Math.abs(u) <= 1 ? 1 : 1 / Math.max(Math.abs(u), 1e-9);
    });
    const dw = design.map((x, i) => x.map((v) => v * Math.sqrt(w[i]!)));
    const yw = y.map((v, i) => v * Math.sqrt(w[i]!));
    const next = ols(dw, yw);
    const moved = Math.max(...next.map((v, j) => Math.abs(v - beta[j]!)));
    beta = next;
    if (moved < 1e-6) break;
  }
  return beta;
}

/**
 * Shrunk category offsets from LAD residuals: offset_c =
 * (n_c / (n_c + k)) * mean residual of category c. Computed from the
 * training rows only, so a held-out protocol never contributes to its
 * own offset; categories absent from training get 0.
 */
export function categoryOffsets(
  rows: SnapshotProtocol[],
  beta: number[],
  k: number,
): Record<string, number> {
  const byCat = new Map<string, number[]>();
  for (const p of rows) {
    const x = [1, Math.log10(p.tvl_usd), Math.log1p(p.chains.length)];
    const r = Math.log10(p.mcap_usd!) - x.reduce((a, v, j) => a + v * beta[j]!, 0);
    const arr = byCat.get(p.category ?? '');
    if (arr === undefined) byCat.set(p.category ?? '', [r]);
    else arr.push(r);
  }
  const out: Record<string, number> = {};
  for (const [c, rs] of byCat) {
    out[c] = round4((rs.length / (rs.length + k)) * mean(rs));
  }
  return out;
}

/** Seven-day growth, clipped to [-60%, +120%] and scaled to a fraction. */
export function growthClipped(p: SnapshotProtocol): number {
  return clamp(p.change_7d ?? 0, -60, 120) / 100;
}

/**
 * The comps fit: log10(market cap) on log10(TVL) and log1p(chain count),
 * fitted by median (LAD) regression over the eligible tokened cohort,
 * plus the shrunk category offsets from the same fit's residuals.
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
    category_offsets: categoryOffsets(priced, beta, CAT_SHRINK_K),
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

/** log10(TVL) tercile cutoffs of a set of protocols (nearest-rank, thirds). */
export function tvlTerciles(rows: SnapshotProtocol[]): [number, number] {
  const xs = rows.map((p) => Math.log10(p.tvl_usd)).sort((a, b) => a - b);
  return [xs[Math.floor(xs.length / 3)]!, xs[Math.floor((2 * xs.length) / 3)]!];
}

/** Which TVL tercile a log10(TVL) falls in, given the cutoffs. */
export function tercileOf(logTvl: number, cuts: [number, number]): number {
  return logTvl < cuts[0] ? 0 : logTvl < cuts[1] ? 1 : 2;
}

/**
 * The launch-rate table. Control group: dated, eligible protocols
 * (n = 390 on this snapshot). The event is "the record carries a token"
 * — a cross-section proxy, not a longitudinal hazard: a young protocol
 * may still launch later, so each band's rate is the share of protocols
 * of that age that record a token as of the snapshot date. Laplace
 * smoothing (+1 / +2) keeps small bands from claiming 0 or 1.
 * v3 adds the TVL tercile inside each age band: a protocol's launch
 * probability is its age-band x TVL-tercile cell rate when the cell
 * holds at least LAUNCH_CELL_MIN_N protocols, else the age-band rate.
 * The cell split beats the band-only rate on leave-one-out Brier
 * (0.2043 vs 0.2113, n = 390) and beats every TVL-shuffled null in
 * 100 shuffles; see model-tests.md §3.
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
  const cuts = tvlTerciles(dated);
  const cells: LaunchCell[] = [];
  for (let i = 0; i < AGE_BANDS.length; i++) {
    for (let t = 0; t < 3; t++) {
      const g = dated.filter(
        (p) =>
          ageDays(snapshot.as_of, p.listed_at)! >= AGE_BANDS[i]![0] &&
          ageDays(snapshot.as_of, p.listed_at)! < AGE_BANDS[i]![1] &&
          tercileOf(Math.log10(p.tvl_usd), cuts) === t,
      );
      const k = g.filter(hasToken).length;
      cells.push({
        band: AGE_BANDS[i]![2],
        tercile: t,
        n: g.length,
        tokened: k,
        prob: round4((k + 1) / (g.length + 2)),
      });
    }
  }
  return {
    bands: AGE_BANDS.map(([lo, hi, label], i) => ({
      label,
      min_days: lo,
      max_days: hi === Number.POSITIVE_INFINITY ? -1 : hi,
      n: counts[i]!.n,
      tokened: counts[i]!.k,
      prob: round4(probs[i]!),
    })),
    cells,
    tvl_terciles: [round4(cuts[0]), round4(cuts[1])],
    overall_prob: round4((tokened + 1) / (dated.length + 2)),
    n: dated.length,
    tokened,
  };
}

/**
 * A protocol's launch probability from its age band and TVL tercile;
 * unknown age gets the overall rate, a thin cell falls back to its band.
 */
export function launchProb(
  age: number | null,
  tvlUsd: number,
  table: LaunchTable,
): { prob: number; band: string; tercile: number } {
  if (age === null) return { prob: table.overall_prob, band: 'unknown age', tercile: -1 };
  for (let i = 0; i < AGE_BANDS.length; i++) {
    const [lo, hi, label] = AGE_BANDS[i]!;
    if (age >= lo && age < hi) {
      const t = tercileOf(Math.log10(tvlUsd), table.tvl_terciles);
      const cell = table.cells.find((c) => c.band === label && c.tercile === t);
      if (cell !== undefined && cell.n >= LAUNCH_CELL_MIN_N) {
        return { prob: cell.prob, band: label, tercile: t };
      }
      return { prob: table.bands[i]!.prob, band: label, tercile: -1 };
    }
  }
  return { prob: table.bands[table.bands.length - 1]!.prob, band: '4y+', tercile: -1 };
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
  young: (_p, age) => ((age ?? 9999) < 365 ? 1 : 0),
  namelen: (p) => p.name.length,
  symlen: (p) => (p.symbol ?? '').length,
  haseth: (p) => (p.chains.includes('Ethereum') ? 1 : 0),
  hassol: (p) => (p.chains.includes('Solana') ? 1 : 0),
  multichain: (p) => (p.chains.length > 1 ? 1 : 0),
  growth2: (p) => growthClipped(p) ** 2,
  growthsign: (p) => (growthClipped(p) > 0 ? 1 : 0),
  growthXtvl: (p) => growthClipped(p) * Math.log10(p.tvl_usd),
  logtvlXlogage: (p, age) => Math.log10(p.tvl_usd) * Math.log10((age ?? 365) + 30),
  gecko: (p) => (p.gecko_id !== null ? 1 : 0),
  sqrtTvl: (p) => Math.sqrt(p.tvl_usd) / 1e4,
  tvlRank: (p, _age, train) => {
    const xs = train.map((q) => Math.log10(q.tvl_usd)).sort((a, b) => a - b);
    return xs.filter((v) => v <= Math.log10(p.tvl_usd)).length / xs.length;
  },
  chainsRaw: (p) => p.chains.length,
  logtvlXchains: (p) => Math.log10(p.tvl_usd) * Math.log1p(p.chains.length),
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
 * model is that reference plus the shrunk category offset (k = 10) and
 * the fixed shrunk growth weight.
 * Launch Brier: leave-one-out Brier score of the launch-rate variants
 * against the constant overall rate, on dated eligible protocols
 * (n = 390). The constant uses the full-sample rate, as in v2.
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
  /** Base LAD fit on TVL + chains, returned with its category offsets. */
  const baseFit = (
    train: SnapshotProtocol[],
  ): { beta: number[]; offsets: Record<string, number> } => {
    const beta = ladFit(
      factorDesign(train, ['chains'], train, asOf),
      train.map(yOf),
    );
    return { beta, offsets: categoryOffsets(train, beta, CAT_SHRINK_K) };
  };
  const basePredict = (train: SnapshotProtocol[], p: SnapshotProtocol): number => {
    const { beta } = baseFit(train);
    const x = factorDesign([p], ['chains'], train, asOf)[0]!;
    return x.reduce((a, v, j) => a + v * beta[j]!, 0);
  };
  /** The adopted v3 model: LAD on TVL + chains, shrunk category offset, fixed growth tilt. */
  const adoptedPredict: Predictor = (train, p) => {
    const { beta, offsets } = baseFit(train);
    const x = factorDesign([p], ['chains'], train, asOf)[0]!;
    return (
      x.reduce((a, v, j) => a + v * beta[j]!, 0) +
      (offsets[p.category ?? ''] ?? 0) +
      GROWTH_WEIGHT * growthClipped(p)
    );
  };
  /** The v2 model: same but without the category offset, for comparison. */
  const v2Predict: Predictor = (train, p) =>
    basePredict(train, p) + GROWTH_WEIGHT * growthClipped(p);
  /** Category offset at shrink k, with a fixed growth weight. */
  const catGrowthPredict =
    (k: number, gw: number): Predictor =>
    (train, p) => {
      const beta = ladFit(
        factorDesign(train, ['chains'], train, asOf),
        train.map(yOf),
      );
      const offsets = categoryOffsets(train, beta, k);
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return (
        x.reduce((a, v, j) => a + v * beta[j]!, 0) +
        (offsets[p.category ?? ''] ?? 0) +
        gw * growthClipped(p)
      );
    };
  /** Category offset + young dummy + fixed growth weight (the stacking check). */
  const catYoungPredict: Predictor = (train, p) => {
    const beta = ladFit(
      factorDesign(train, ['chains', 'young'], train, asOf),
      train.map(yOf),
    );
    const X = factorDesign(train, ['chains', 'young'], train, asOf);
    const resid = train.map(
      (q, i) => yOf(q) - X[i]!.reduce((a, v, j) => a + v * beta[j]!, 0),
    );
    const byCat = new Map<string, number[]>();
    train.forEach((q, i) => {
      const arr = byCat.get(q.category ?? '');
      if (arr === undefined) byCat.set(q.category ?? '', [resid[i]!]);
      else arr.push(resid[i]!);
    });
    const offsets: Record<string, number> = {};
    for (const [c, rs] of byCat) offsets[c] = round4((rs.length / (rs.length + CAT_SHRINK_K)) * mean(rs));
    const x = factorDesign([p], ['chains', 'young'], train, asOf)[0]!;
    return (
      x.reduce((a, v, j) => a + v * beta[j]!, 0) +
      (offsets[p.category ?? ''] ?? 0) +
      GROWTH_WEIGHT * growthClipped(p)
    );
  };
  /** Adaptive growth shrinkage: shrink x the per-fold OLS growth coefficient. */
  const adaptiveGrowthPredict =
    (shrink: number): Predictor =>
    (train, p) => {
      const betaOls = ols(
        factorDesign(train, ['chains', 'growth'], train, asOf),
        train.map(yOf),
      );
      return basePredict(train, p) + shrink * betaOls[3]! * growthClipped(p);
    };
  /** Category offset only, no growth tilt. */
  const catOnlyPredict =
    (k: number): Predictor =>
    (train, p) => {
      const beta = ladFit(
        factorDesign(train, ['chains'], train, asOf),
        train.map(yOf),
      );
      const offsets = categoryOffsets(train, beta, k);
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0) + (offsets[p.category ?? ''] ?? 0);
    };
  /** The adopted model with a different fixed growth weight (the §4 scan). */
  const fixedGrowthPredict =
    (c: number): Predictor =>
    (train, p) =>
      basePredict(train, p) + c * growthClipped(p);
  /** Huber fit on the base columns. */
  const huberPredict =
    (kHuber: number): Predictor =>
    (train, p) => {
      const beta = huberFit(
        factorDesign(train, ['chains'], train, asOf),
        train.map(yOf),
        kHuber,
      );
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  /** Winsorize the training target at median +/- k*MAD, then LAD. */
  const madWinsorPredict =
    (k: number): Predictor =>
    (train, p) => {
      const ys = train.map(yOf);
      const med = median(ys);
      const mad = 1.4826 * median(ys.map((v) => Math.abs(v - med))) || 1;
      const beta = ladFit(
        factorDesign(train, ['chains'], train, asOf),
        ys.map((v) => clamp(v, med - k * mad, med + k * mad)),
      );
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  const winsorPredict =
    (qlo: number, qhi: number, fitFn: (d: number[][], y: number[]) => number[] = ladFit): Predictor =>
    (train, p) => {
      const ys = train.map(yOf);
      const lo = quantile(ys, qlo);
      const hi = quantile(ys, qhi);
      const beta = fitFn(
        factorDesign(train, ['chains'], train, asOf),
        ys.map((v) => clamp(v, lo, hi)),
      );
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  /** Two-stage residual winsorizing: fit LAD, clip y to pred +/- c*MAD, refit. */
  const residWinsorPredict =
    (c: number, rounds: number): Predictor =>
    (train, p) => {
      const X = factorDesign(train, ['chains'], train, asOf);
      const ys = train.map(yOf);
      let beta = ladFit(X, ys);
      for (let r = 0; r < rounds; r++) {
        const resid = ys.map((v, i) => v - X[i]!.reduce((a, vv, j) => a + vv * beta[j]!, 0));
        const medR = median(resid);
        const mad = 1.4826 * median(resid.map((e) => Math.abs(e - medR))) || 1;
        const yw = ys.map(
          (v, i) =>
            clamp(
              v,
              X[i]!.reduce((a, vv, j) => a + vv * beta[j]!, 0) - c * mad,
              X[i]!.reduce((a, vv, j) => a + vv * beta[j]!, 0) + c * mad,
            ),
        );
        beta = ladFit(X, yw);
      }
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  /** TVL-band dummies + band x logTVL interactions, shrunk by a factor toward 0. */
  const tvlBandInteractPredict =
    (shrink: number): Predictor =>
    (train, p) => {
      const bandOf = (q: SnapshotProtocol): number => {
        const x = Math.log10(q.tvl_usd);
        return x < 8 ? 0 : x < 9 ? 1 : 2;
      };
      const cols = (q: SnapshotProtocol): number[] => {
        const b = bandOf(q);
        const x = Math.log10(q.tvl_usd);
        return [
          1,
          x,
          Math.log1p(q.chains.length),
          b === 1 ? 1 : 0,
          b === 2 ? 1 : 0,
          b === 1 ? x : 0,
          b === 2 ? x : 0,
        ];
      };
      const beta = ladFit(
        train.map(cols),
        train.map(yOf),
      );
      const shrunk = beta.map((v, j) => (j >= 3 ? v * shrink : v));
      return cols(p).reduce((a, v, j) => a + v * shrunk[j]!, 0);
    };
  /** TVL-band intercept offsets, shrunk like the category offsets. */
  const tvlBandInterceptPredict =
    (k: number): Predictor =>
    (train, p) => {
      const bandOf = (q: SnapshotProtocol): number => {
        const x = Math.log10(q.tvl_usd);
        return x < 8 ? 0 : x < 9 ? 1 : 2;
      };
      const beta = ladFit(
        factorDesign(train, ['chains'], train, asOf),
        train.map(yOf),
      );
      const resid = train.map(
        (q, i) =>
          yOf(q) -
          factorDesign([q], ['chains'], train, asOf)[0]!.reduce((a, v, j) => a + v * beta[j]!, 0),
      );
      const groups = new Map<number, number[]>();
      train.forEach((q, i) => {
        const arr = groups.get(bandOf(q));
        if (arr === undefined) groups.set(bandOf(q), [resid[i]!]);
        else arr.push(resid[i]!);
      });
      const off = new Map<number, number>();
      for (const [b, rs] of groups) off.set(b, (rs.length / (rs.length + k)) * mean(rs));
      const x = factorDesign([p], ['chains'], train, asOf)[0]!;
      return x.reduce((a, v, j) => a + v * beta[j]!, 0) + (off.get(bandOf(p)) ?? 0);
    };
  /**
   * IPW-weighted LAD: the 153 tokened-but-unpriced protocols are never
   * given a made-up market cap. Instead they fit a selection model
   * P(priced | tokened) on logTVL / age / chains, and each priced row is
   * weighted by 1 / P(priced). The selection model's zero rows are the
   * eligible tokened-unpriced protocols listed no later than the latest
   * training row, so a walk-forward fold never sees the future.
   */
  const ipwPredict: Predictor = (train, p) => {
    const datedTrain = train.filter((q) => q.listed_at !== null);
    const maxListed =
      datedTrain.length > 0
        ? Math.max(...datedTrain.map((q) => Date.parse(`${q.listed_at}T00:00:00Z`)))
        : Number.POSITIVE_INFINITY;
    const zeros = snapshot.protocols.filter(
      (q) =>
        hasToken(q) &&
        (q.mcap_usd === null || q.mcap_usd <= 0) &&
        isEligible(q) &&
        (q.listed_at === null || Date.parse(`${q.listed_at}T00:00:00Z`) <= maxListed),
    );
    const feats = (q: SnapshotProtocol): number[] => [
      1,
      Math.log10(q.tvl_usd),
      Math.log1p(q.chains.length),
      Math.log10((ageDays(asOf, q.listed_at) ?? 365) + 30),
    ];
    const selRows = [
      ...train.map((q) => ({ q, y: 1 })),
      ...zeros.map((q) => ({ q, y: 0 })),
    ];
    const lb = logitFit(
      selRows.map((r) => feats(r.q)),
      selRows.map((r) => r.y),
    );
    const pPriced = (q: SnapshotProtocol): number => {
      const z = clamp(
        feats(q).reduce((a, v, j) => a + v * lb[j]!, 0),
        -30,
        30,
      );
      return 1 / (1 + Math.exp(-z));
    };
    const w = train.map((q) => 1 / Math.max(pPriced(q), 0.05));
    const wMean = mean(w);
    const sw = w.map((v) => Math.sqrt(v / wMean));
    const beta = ladFit(
      factorDesign(train, ['chains'], train, asOf).map((row, i) =>
        row.map((v) => v * sw[i]!),
      ),
      train.map((q, i) => yOf(q) * sw[i]!),
    );
    const x = factorDesign([p], ['chains'], train, asOf)[0]!;
    return x.reduce((a, v, j) => a + v * beta[j]!, 0);
  };
  /** One category dummy, fitted (no shrinkage) — the unshrunk contrast to cat-shrink. */
  const dummyPredict =
    (cat: string): Predictor =>
    (train, p) => {
      const cols = (q: SnapshotProtocol): number[] => [
        1,
        Math.log10(q.tvl_usd),
        Math.log1p(q.chains.length),
        q.category === cat ? 1 : 0,
      ];
      const beta = ladFit(
        train.map(cols),
        train.map(yOf),
      );
      return cols(p).reduce((a, v, j) => a + v * beta[j]!, 0);
    };
  /** A screen: fit the adopted v3 model on screened training rows only. */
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
    line('base (adopted v3): LAD + chains + category shrink k=10 + growth -0.20', adoptedPredict),
    line('reference: LAD + chains, no growth', designPredict(['chains'], ladFit)),
    line('v2 adopted: LAD + chains + growth -0.20, no category offset', v2Predict),
    line('category shrink k=10, no growth', catOnlyPredict(10)),
    line('category shrink k=3 + growth -0.20', catGrowthPredict(3, -0.2)),
    line('category shrink k=5 + growth -0.20', catGrowthPredict(5, -0.2)),
    line('category shrink k=20 + growth -0.20', catGrowthPredict(20, -0.2)),
    line('category shrink k=40 + growth -0.20', catGrowthPredict(40, -0.2)),
    line('category shrink k=10 + growth -0.30', catGrowthPredict(10, -0.3)),
    line('category shrink k=10 + growth -0.40', catGrowthPredict(10, -0.4)),
    line('category shrink k=10 + growth -0.50', catGrowthPredict(10, -0.5)),
    line('category shrink k=10 + young dummy + growth -0.20', catYoungPredict),
    line('adaptive growth 0.25 x per-fold OLS coef', adaptiveGrowthPredict(0.25)),
    line('adaptive growth 0.5 x per-fold OLS coef', adaptiveGrowthPredict(0.5)),
    line('v1 OLS base (intercept + log TVL)', designPredict([], ols)),
    line('LAD base (intercept + log TVL)', designPredict([], ladFit)),
    line('LAD + chains + growth, fitted weight', designPredict(['chains', 'growth'], ladFit)),
    line('OLS + chains + growth, fitted weight', designPredict(['chains', 'growth'], ols)),
    line('LAD + chains + log age', designPredict(['chains', 'logage'], ladFit)),
    line('LAD + chains + (log TVL)^2', designPredict(['chains', 'quad'], ladFit)),
    line('LAD + chains + category median', designPredict(['chains', 'catmed'], ladFit)),
    line('LAD + chains + |growth|', designPredict(['chains', 'absgrowth'], ladFit)),
    line('LAD + chains + growth x age', designPredict(['chains', 'growthXage'], ladFit)),
    line('LAD + chains + young dummy (<1y)', designPredict(['chains', 'young'], ladFit)),
    line('LAD + chains + name length', designPredict(['chains', 'namelen'], ladFit)),
    line('LAD + chains + symbol length', designPredict(['chains', 'symlen'], ladFit)),
    line('LAD + chains + has Ethereum', designPredict(['chains', 'haseth'], ladFit)),
    line('LAD + chains + has Solana', designPredict(['chains', 'hassol'], ladFit)),
    line('LAD + chains + multi-chain dummy', designPredict(['chains', 'multichain'], ladFit)),
    line('LAD + chains + growth^2', designPredict(['chains', 'growth2'], ladFit)),
    line('LAD + chains + growth sign', designPredict(['chains', 'growthsign'], ladFit)),
    line('LAD + chains + growth x logTVL', designPredict(['chains', 'growthXtvl'], ladFit)),
    line('LAD + chains + logTVL x logage', designPredict(['chains', 'logtvlXlogage'], ladFit)),
    line('LAD + chains + gecko_id present', designPredict(['chains', 'gecko'], ladFit)),
    line('LAD + chains + sqrt TVL', designPredict(['chains', 'sqrtTvl'], ladFit)),
    line('LAD + chains + TVL rank in train', designPredict(['chains', 'tvlRank'], ladFit)),
    line('LAD + chains + chains raw', designPredict(['chains', 'chainsRaw'], ladFit)),
    line('LAD + chains + logTVL x chains', designPredict(['chains', 'logtvlXchains'], ladFit)),
    line('LAD + chains + cat dummy Dexs', dummyPredict('Dexs')),
    line('LAD + chains + cat dummy Lending', dummyPredict('Lending')),
    line('LAD + chains + cat dummy Yield', dummyPredict('Yield')),
    line('LAD + chains + cat dummy Derivatives', dummyPredict('Derivatives')),
    line('LAD + chains + cat dummy RWA', dummyPredict('RWA')),
    line('Huber k=1.345 (base cols)', huberPredict(1.345)),
    line('Huber k=2.0 (base cols)', huberPredict(2.0)),
    line('Huber k=1.0 (base cols)', huberPredict(1.0)),
    line('winsorize y 5-95% + LAD', winsorPredict(0.05, 0.95)),
    line('winsorize y 2.5-97.5% + LAD', winsorPredict(0.025, 0.975)),
    line('winsorize y 10-90% + LAD', winsorPredict(0.1, 0.9)),
    line('winsorize y median +/- 2 MAD + LAD', madWinsorPredict(2)),
    line('winsorize y median +/- 3 MAD + LAD', madWinsorPredict(3)),
    line('resid-winsor c=2.5 x2 rounds', residWinsorPredict(2.5, 2)),
    line('resid-winsor c=2.0 x2 rounds', residWinsorPredict(2.0, 2)),
    line('LAD floor 0.10', designPredict(['chains'], (d, y) => ladFit(d, y, 0.1))),
    line('LAD floor 0.20', designPredict(['chains'], (d, y) => ladFit(d, y, 0.2))),
    line('TVL-band interact shrink 0.5', tvlBandInteractPredict(0.5)),
    line('TVL-band interact shrink 0.25', tvlBandInteractPredict(0.25)),
    line('TVL-band interact shrink 0.75', tvlBandInteractPredict(0.75)),
    line('TVL-band intercept shrink k=10', tvlBandInterceptPredict(10)),
    line('IPW-weighted LAD (selection on TVL/age/chains)', ipwPredict),
    line('growth weight -0.10 (fixed)', fixedGrowthPredict(-0.1)),
    line('growth weight -0.30 (fixed)', fixedGrowthPredict(-0.3)),
    line('growth weight -0.40 (fixed)', fixedGrowthPredict(-0.4)),
    line('growth weight -0.50 (fixed)', fixedGrowthPredict(-0.5)),
    line('growth weight -0.60 (fixed)', fixedGrowthPredict(-0.6)),
    line('growth weight -0.70 (fixed)', fixedGrowthPredict(-0.7)),
    line('growth weight -0.83 = OLS-fitted magnitude (fixed)', fixedGrowthPredict(-0.83)),
    line('growth weight +0.20 (fixed, wrong sign)', fixedGrowthPredict(0.2)),
    screenLine('screen: comps TVL >= $20M + mcap/TVL 0.01-10', tvlRatioScreen, 'n=44'),
    screenLine('screen: comps mcap/TVL 0.01-10', ratioScreen, 'n=83'),
  ];

  // ---- Interval calibration (P25–P75 / P10–P90), from the adopted
  // model's leave-one-out predictions. The residuals are the same
  // LOO errors the blind-test table above is built from (adopted
  // model, n = 93); the coverage is nested leave-one-out, so the
  // band for protocol i is set from the other 92 residuals only
  // (see the IntervalCalibration comment). ----
  const looResiduals: number[] = [];
  for (let i = 0; i < cohort.length; i++) {
    const train = cohort.filter((_, j) => j !== i);
    looResiduals.push(yOf(cohort[i]!) - adoptedPredict(train, cohort[i]!));
  }
  const nestedCoverage = (qlo: number, qhi: number): number => {
    let hits = 0;
    for (let i = 0; i < looResiduals.length; i++) {
      const others = looResiduals.filter((_, j) => j !== i);
      if (
        looResiduals[i]! >= quantile(others, qlo) &&
        looResiduals[i]! <= quantile(others, qhi)
      ) {
        hits++;
      }
    }
    return round4(hits / looResiduals.length);
  };
  const intervalCalibration: IntervalCalibration = {
    n: cohort.length,
    P25: round4(quantile(looResiduals, 0.25)),
    P75: round4(quantile(looResiduals, 0.75)),
    claimed_50: 0.5,
    actual_50: nestedCoverage(0.25, 0.75),
    P10: round4(quantile(looResiduals, 0.1)),
    P90: round4(quantile(looResiduals, 0.9)),
    claimed_80: 0.8,
    actual_80: nestedCoverage(0.1, 0.9),
  };

  // ---- Launch-prob Brier, leave-one-out (n = 390 dated eligible) ----
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null && isEligible(p));
  const bandOf = (a: number): number => {
    for (let i = 0; i < AGE_BANDS.length; i++) {
      if (a >= AGE_BANDS[i]![0] && a < AGE_BANDS[i]![1]) return i;
    }
    return AGE_BANDS.length - 1;
  };
  const constRate = dated.filter(hasToken).length / dated.length;
  type ProbFn = (train: SnapshotProtocol[], p: SnapshotProtocol) => number;
  const looBrier = (fn: ProbFn): number => {
    let tot = 0;
    for (let i = 0; i < dated.length; i++) {
      const train = dated.filter((_, j) => j !== i);
      const yi = hasToken(dated[i]!) ? 1 : 0;
      tot += (fn(train, dated[i]!) - yi) ** 2;
    }
    return round4(tot / dated.length);
  };
  const bandProb: ProbFn = (train, p) => {
    const a = ageDays(asOf, p.listed_at);
    if (a === null) return (train.filter(hasToken).length + 1) / (train.length + 2);
    const g = train.filter((q) => bandOf(ageDays(asOf, q.listed_at)!) === bandOf(a));
    return (g.filter(hasToken).length + 1) / (g.length + 2);
  };
  const bandTvlProb =
    (usePava: boolean): ProbFn =>
    (train, p) => {
      const a = ageDays(asOf, p.listed_at);
      if (a === null) return (train.filter(hasToken).length + 1) / (train.length + 2);
      const b = bandOf(a);
      const cuts = tvlTerciles(train);
      const t = tercileOf(Math.log10(p.tvl_usd), cuts);
      const cellCounts = [0, 1, 2].map((tt) => {
        const g = train.filter(
          (q) => bandOf(ageDays(asOf, q.listed_at)!) === b && tercileOf(Math.log10(q.tvl_usd), cuts) === tt,
        );
        return { n: g.length, k: g.filter(hasToken).length };
      });
      const cell = train.filter(
        (q) => bandOf(ageDays(asOf, q.listed_at)!) === b && tercileOf(Math.log10(q.tvl_usd), cuts) === t,
      );
      if (cell.length < LAUNCH_CELL_MIN_N) return bandProb(train, p);
      if (usePava) {
        const probs = pavaMonotone(cellCounts);
        return probs[t]!;
      }
      return (cell.filter(hasToken).length + 1) / (cell.length + 2);
    };
  const finerBandsProb: ProbFn = (train, p) => {
    const FB: Array<[number, number]> = [
      [0, 90], [90, 180], [180, 365], [365, 548],
      [548, 730], [730, 1095], [1095, 1460], [1460, Number.POSITIVE_INFINITY],
    ];
    const fb = (a: number): number => {
      for (let i = 0; i < FB.length; i++) if (a >= FB[i]![0] && a < FB[i]![1]) return i;
      return FB.length - 1;
    };
    const a = ageDays(asOf, p.listed_at);
    if (a === null) return (train.filter(hasToken).length + 1) / (train.length + 2);
    const g = train.filter((q) => fb(ageDays(asOf, q.listed_at)!) === fb(a));
    return (g.filter(hasToken).length + 1) / (g.length + 2);
  };
  const bandChainsProb: ProbFn = (train, p) => {
    const a = ageDays(asOf, p.listed_at);
    if (a === null) return (train.filter(hasToken).length + 1) / (train.length + 2);
    const b = bandOf(a);
    const m = p.chains.length > 1 ? 1 : 0;
    const cell = train.filter(
      (q) => bandOf(ageDays(asOf, q.listed_at)!) === b && (q.chains.length > 1 ? 1 : 0) === m,
    );
    if (cell.length < LAUNCH_CELL_MIN_N) return bandProb(train, p);
    return (cell.filter(hasToken).length + 1) / (cell.length + 2);
  };
  const tvlQuartileProb: ProbFn = (train, p) => {
    const tvls = train.map((q) => Math.log10(q.tvl_usd)).sort((a, b) => a - b);
    const qb = (x: number): number =>
      x < tvls[Math.floor(tvls.length / 4)]!
        ? 0
        : x < tvls[Math.floor(tvls.length / 2)]!
          ? 1
          : x < tvls[Math.floor((3 * tvls.length) / 4)]!
            ? 2
            : 3;
    const g = train.filter((q) => qb(Math.log10(q.tvl_usd)) === qb(Math.log10(p.tvl_usd)));
    return (g.filter(hasToken).length + 1) / (g.length + 2);
  };
  const logitProb =
    (feats: (p: SnapshotProtocol) => number[]): ProbFn =>
    (train, p) => {
      const beta = logitFit(
        train.map(feats),
        train.map((q) => (hasToken(q) ? 1 : 0)),
      );
      const z = clamp(
        feats(p).reduce((a, v, j) => a + v * beta[j]!, 0),
        -30,
        30,
      );
      return 1 / (1 + Math.exp(-z));
    };
  const ageFeats = (p: SnapshotProtocol): number[] => [
    1,
    Math.log10((ageDays(asOf, p.listed_at) ?? 365) + 30),
  ];
  const ageTvlFeats = (p: SnapshotProtocol): number[] => [
    ...ageFeats(p),
    Math.log10(p.tvl_usd),
  ];
  const ageTvlChainsFeats = (p: SnapshotProtocol): number[] => [
    ...ageTvlFeats(p),
    Math.log1p(p.chains.length),
  ];
  const ageTvlGrowthFeats = (p: SnapshotProtocol): number[] => [
    ...ageTvlFeats(p),
    growthClipped(p),
  ];
  const ageTvlCatsFeats = (p: SnapshotProtocol): number[] => [
    ...ageTvlFeats(p),
    ...['Dexs', 'Lending', 'Yield', 'Derivatives', 'RWA'].map((c) => (p.category === c ? 1 : 0)),
  ];
  // The constant uses the full-sample rate (v2 definition); every other
  // variant is leave-one-out, so the comparison is, if anything, generous
  // to the constant.
  const brierConst = round4(
    dated.reduce((s, p) => s + (constRate - (hasToken(p) ? 1 : 0)) ** 2, 0) / dated.length,
  );
  return {
    cohort_n: cohort.length,
    loo: lines,
    walk_forward: lines,
    interval_calibration: intervalCalibration,
    launch_brier_constant: brierConst,
    launch_brier_band: looBrier(bandProb),
    launch_brier_tvl: looBrier(tvlQuartileProb),
    launch_brier_band_tvl: looBrier(bandTvlProb(false)),
    launch_brier_n: dated.length,
    launch_base_rate: round4(constRate),
    launch_brier_variants: {
      'band x TVL tercile + PAVA within band': looBrier(bandTvlProb(true)),
      'finer 8 age bands': looBrier(finerBandsProb),
      'band x multi-chain': looBrier(bandChainsProb),
      'logit age only': looBrier(logitProb(ageFeats)),
      'logit age + logTVL': looBrier(logitProb(ageTvlFeats)),
      'logit age + logTVL + chains': looBrier(logitProb(ageTvlChainsFeats)),
      'logit age + logTVL + growth': looBrier(logitProb(ageTvlGrowthFeats)),
      'logit age + logTVL + top categories': looBrier(logitProb(ageTvlCatsFeats)),
    },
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
  categoryOffset: number;
  tvlTercile: number;
} {
  const age = ageDays(asOf, p.listed_at);
  const growthFactor = 10 ** (fit.growth_coef * growthClipped(p));
  const categoryOffset = fit.category_offsets[p.category ?? ''] ?? 0;
  const conditional =
    10 **
    (fit.intercept +
      fit.slope * Math.log10(p.tvl_usd) +
      fit.chains_coef * Math.log1p(p.chains.length) +
      categoryOffset +
      fit.growth_coef * growthClipped(p));
  const { prob, band, tercile } = launchProb(age, p.tvl_usd, table);
  return {
    age,
    conditional: Math.max(1, Math.round(conditional)),
    prob,
    band,
    implied: Math.max(1, Math.round(conditional * prob)),
    growthPct: p.change_7d === null ? 0 : clamp(p.change_7d, -60, 120),
    growthFactor: round4(growthFactor),
    categoryOffset,
    tvlTercile: tercile,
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

/** The costed economics of farming one protocol. Gas is one transaction
 * per on-chain action (fund, act, one a week, claim, unwind) priced by
 * the protocol's own chain, so two rows on different chains pay
 * visibly different totals; opportunity cost is the locked capital at
 * 5% a year over the hold. */
export function farmEconomics(
  p: SnapshotProtocol,
  age: number | null,
): {
  capital: number;
  hold_days: number;
  weeks: number;
  tx_count: number;
  gas_per_tx_usd: number;
  gas_usd: number;
  total_cost_usd: number;
  hours: number;
  cost_per_hour: number;
  tbill_usd: number;
} {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const gasPerTx = gasPerTxUsd(chainOf(p));
  const txCount = 4 + weeks;
  const gas = gasPerTx * txCount;
  const opp = (capital * FARM_ASSUMPTIONS.opportunity_apy * hold) / 365;
  const total = gas + opp;
  const hours =
    FARM_ASSUMPTIONS.setup_hours +
    FARM_ASSUMPTIONS.verify_hours +
    FARM_ASSUMPTIONS.risk_hours +
    FARM_ASSUMPTIONS.weekly_hours * weeks +
    FARM_ASSUMPTIONS.claim_hours +
    FARM_ASSUMPTIONS.unwind_hours +
    FARM_ASSUMPTIONS.log_hours;
  return {
    capital,
    hold_days: hold,
    weeks,
    tx_count: txCount,
    gas_per_tx_usd: gasPerTx,
    gas_usd: round4(gas),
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

/** What one transaction costs on this chain, from the stated gas table. */
export function gasPerTxUsd(chain: string): number {
  const table = FARM_ASSUMPTIONS.gas_usd_per_tx_by_chain;
  if (chain === 'Ethereum') return table.ethereum;
  if (chain === 'Bitcoin') return table.bitcoin;
  if (chain === 'Solana') return table.solana;
  if (chain === 'Tron') return table.tron;
  if ((FARM_ASSUMPTIONS.evm_l2_chains as readonly string[]).includes(chain)) return table.evm_l2;
  if (EVM_CHAINS.has(chain)) return table.evm_l1;
  return table.other;
}

/** A gas amount as "$6" or "$0.25" — no trailing ".00". */
function gasUsd(g: number): string {
  return Number.isInteger(g) ? `$${g}` : `$${g.toFixed(2)}`;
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

/** Step 2: verify the protocol's own pages before any funds move. */
function verifyStep(p: SnapshotProtocol, chain: string): string {
  return `Open ${p.name}'s own points or rewards page from its official site or official X account and check the contract address the page links to. Never trust a points link from a reply, a DM or an ad — a fake page on ${chain} costs the whole position.`;
}

/** Step 4: the category's own risk check, with the numbers that matter
 * for that kind of position. The thresholds are stated rules of thumb
 * for the check, not figures from the snapshot — the snapshot carries
 * no collateral ratio, price range or unlock date, so the step says
 * where to read them and what level to hold. */
function riskStep(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('collateral') || c.includes('uncollateralized'))
    return `Before you borrow on ${name} (${chain}), read the collateral factor and the liquidation threshold for the asset you supply. Keep your loan-to-value under 60% so a 25% price fall still leaves you clear of the liquidation line, and set a price alert at the level where your health factor would hit 1.2.`;
  if (c.includes('cdp'))
    return `Before you mint on ${name} (${chain}), read the minimum collateral ratio for the asset you lock. Keep your ratio above 200% as a rule of thumb — a 25% price fall then still leaves you above the liquidation line — and set a price alert at the level where the ratio would hit 175%.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Before you add liquidity on ${name} (${chain}), pick a price range no wider than ±20% around the current price and note the impermanent loss if the price leaves it: outside the range the position stops earning fees and exits one-sided. Check the range every week and move it only when the price has settled, not on a spike.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Before you stake on ${name} (${chain}), read the unlock period and the unstaking queue. Funds locked past the unlock date earn nothing extra, and unstaking early — where the protocol allows it at all — can forfeit the rewards for the period, so plan the exit around the unlock date, not around an airdrop rumour.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('interest rate'))
    return `Before you open the hedge on ${name} (${chain}), check the funding rate and the liquidation price. A negative funding rate pays you and a positive one charges you every few hours, so size the position so a 10% move against you still leaves the margin above liquidation — and check the rate again before you roll the hedge.`;
  if (c.includes('bridge'))
    return `Before you bridge with ${name} to ${chain}, check the bridge fee and the wait time for this route. Bridging back costs the same fee again, so do not bridge a size the round trip would eat — and use only the link on the protocol's own page, never a third-party bridge that promises a faster exit.`;
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('aggregator'))
    return `Before you deposit into the ${name} vault on ${chain}, read what the strategy actually holds and its withdrawal delay. If the strategy uses leverage or a lock-up, a sudden withdrawal queue can trap the position for days — check the delay and the queue before depositing, not after.`;
  if (c.includes('rwa'))
    return `Before you mint the ${name} asset on ${chain}, check the redemption window and the minimum redemption size. Tokenised real-world assets often redeem weekly or monthly rather than instantly, so plan the exit around the window — a position you cannot redeem for a month is a month-long lock, whatever the yield says.`;
  if (c.includes('insurance'))
    return `Before you buy cover from ${name} on ${chain}, read the cover terms and the exclusions. Cover pays only for the named event — a hack, a depeg — and only if the claim is filed inside the window, so note the expiry date, the claim window and what is explicitly not covered.`;
  if (c.includes('stable'))
    return `Before you mint or deposit the stable asset through ${name} on ${chain}, check the peg mechanism and the redemption route. If the asset trades below $1, redeeming through the protocol usually beats selling on a market — note the redemption fee and the minimum size before you need them.`;
  if (c.includes('prediction'))
    return `Before you take a position on ${name} (${chain}), read the market's resolution rule. A market that resolves "invalid" can wipe the stake outright, so never put more on one outcome than you are willing to lose in full — and never chase a market that is about to resolve.`;
  if (c.includes('payment') || c.includes('crypto card'))
    return `Before you route payments through ${name} on ${chain}, check the payment fees and the settlement delay. Volume counts only if it settles on-chain, so keep the receipts — off-chain spend may never be recorded — and check the fee on a small payment first.`;
  if (c.includes('chain'))
    return `Before you delegate through ${name} on ${chain}, check the unbonding period and the validator's commission. Switching validators restarts the unbonding clock, so pick the validator first and delegate once — an impatient switch can lock the stake for the full period twice over.`;
  return `Before you deposit into ${name} on ${chain}, check the lock-up and the withdrawal delay for this kind of position. If it cannot be exited for days, size it so a sudden drop cannot trap more than you can afford to leave locked — and read the exit terms before the entry, not after.`;
}

/** Step 8: how this kind of position unwinds, in the reverse order it was entered. */
function unwindStep(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Repay the borrow on ${name} (${chain}) first, then withdraw the collateral. Withdrawing first can push the position under the liquidation line — leave a little gas in the wallet for the last transaction.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Remove the liquidity on ${name} (${chain}) only while the price is inside your range. Outside the range the position is one-sided and removing it locks in the impermanent loss — if it drifted out, wait for it to come back or accept the single-asset exit.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Unstake on ${name} (${chain}) only after the unlock date. Unstaking early forfeits the rewards for the period, so wait for the window, claim the rewards in the same transaction where the page allows it, and move the funds out in one go.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('interest rate'))
    return `Close the hedge on ${name} (${chain}) before withdrawing the margin. Withdrawing margin first can liquidate the open position — check the funding rate one last time so the close does not land on a funding payment.`;
  if (c.includes('bridge'))
    return `Bridge the funds back from ${chain} along the same route you came in on, and allow the full wait time. Do not pay a third-party "fast exit" fee — the protocol's own route is the one that is priced in the plan.`;
  if (c.includes('yield') || c.includes('vault') || c.includes('curator') || c.includes('allocator') || c.includes('aggregator'))
    return `Withdraw the vault shares on ${name} (${chain}) through the protocol's own page and allow the withdrawal delay. If there is a queue, join it early — the delay is counted from the request, not from the deposit.`;
  return `Withdraw from ${name} on ${chain} in the reverse order you entered: claim first, then unwind the position, then move the funds back. Do it through the protocol's own page, and leave a little gas in the wallet for the last transaction.`;
}

/** Step 10: the verdict as an economic conclusion, not a bare label —
 * what this plan costs at this size, what doing nothing would earn,
 * and what would have to change for the call to change. */
function verdictStep(
  verdict: 'FARM' | 'MARGINAL' | 'SKIP',
  econ: ReturnType<typeof farmEconomics>,
  rank: number,
  boardSize: number,
  implied: number,
): string {
  const cost = econ.total_cost_usd.toFixed(2);
  const perHour = econ.cost_per_hour.toFixed(2);
  const tbill = econ.tbill_usd.toFixed(2);
  const head = `The call, in numbers: at $${econ.capital} for ${econ.hold_days} days this plan costs $${cost} in gas and opportunity cost — $${perHour} an hour over ${econ.hours}h — while the same $${econ.capital} in a T-bill at 4% would earn $${tbill}.`;
  if (verdict === 'FARM')
    return `${head} The board ranks this protocol #${rank} of ${boardSize} by expected implied value ($${implied.toLocaleString('en-US')}), so the size above is the most this row justifies — farm it, and do not scale it up.`;
  if (verdict === 'MARGINAL')
    return `${head} It is worth doing only if you already use this protocol: at rank #${rank} of ${boardSize} the expected value barely covers the cost, so keep the size at $${econ.capital} and skip a weekly action if that week's gas would cost more than the position earns.`;
  return `${head} Do not farm this one at this size: at rank #${rank} of ${boardSize} — below the FARM cut — the expected value does not cover the cost. Revisit only if the protocol announces a token or its TVL grows enough to move it into the top 10%.`;
}

/** Step 9: what to write down, including the risk numbers checked. */
function logStep(p: SnapshotProtocol, capital: number, chain: string): string {
  return `Write the wallet, the $${capital} size, the ${chain} chain, the dates and every transaction for ${p.name} in a farm log, along with the risk numbers you checked — the collateral ratio, the price range or the unlock date — so you can repeat the position or unwind it.`;
}

/** One step as a single string: action, then its cost and time. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position and re-check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: ten steps, each an action with a cost and a
 * time, derived from the protocol's own record (category, chain, TVL,
 * age, seven-day growth) — never from a hand-written list of names.
 * Every step is worded for the protocol: the wallet for its chain, the
 * verification before funds move, the action for its category, the
 * category's own risk check (collateral ratio and liquidation line for
 * lending, price range and impermanent loss for LP, unlock period for
 * staking, funding and liquidation for perps, bridge fee and wait time
 * for bridges), the weekly action for what it counts, the hold for its
 * age band with a T-bill benchmark at the stated 4% a year, the claim
 * for what it pays out, the unwind in reverse order, the log, and the
 * verdict as an economic conclusion. Gas is priced by chain and counted
 * per on-chain action, so the total cost actually separates rows.
 * Growth changes the wording, not just the value: a fast-rising TVL
 * dilutes late positions, a falling one argues for a smaller first size.
 */
export function farmSteps(
  p: SnapshotProtocol,
  age: number | null,
  ctx?: { rank: number; boardSize: number; implied: number },
): FarmStep[] {
  const chain = chainOf(p);
  const econ = farmEconomics(p, age);
  const capital = econ.capital;
  const hold = econ.hold_days;
  const weeks = econ.weeks;
  const gas = gasUsd(econ.gas_per_tx_usd);
  const growth = p.change_7d;
  const pace =
    growth !== null && growth > 20
      ? ` TVL is up ${Math.round(growth)}% in seven days, so move promptly before new deposits dilute the position.`
      : growth !== null && growth < -20
        ? ` TVL is down ${Math.abs(Math.round(growth))}% in seven days, so start with half the size and add the rest only if the pool steadies.`
        : '';
  const verdict =
    ctx === undefined ? farmVerdict(1, 1) : farmVerdict(ctx.rank, ctx.boardSize);
  const rank = ctx === undefined ? 1 : ctx.rank;
  const boardSize = ctx === undefined ? 1 : ctx.boardSize;
  const implied = ctx === undefined ? 0 : ctx.implied;
  return [
    {
      text: `${walletStep(chain)} Fund it with only the $${capital} you plan to farm plus a little gas.`,
      cost: `about ${gas} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: verifyStep(p, chain),
      cost: 'no gas, and never pay for a link',
      time: '10 minutes',
    },
    {
      text: `${actionFor(p, capital, chain)}${pace}`,
      cost: `$${capital} of capital plus about ${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: riskStep(p, chain),
      cost: 'nothing but the check',
      time: '10 minutes',
    },
    {
      text: weeklyStep(p, hold),
      cost: `about ${gas} of gas a week, ${gasUsd(econ.gas_per_tx_usd * weeks)} over ${weeks} weeks`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. The same $${capital} parked in a T-bill at 4% a year would earn $${econ.tbill_usd.toFixed(2)} over ${hold} days, so after $${econ.gas_usd.toFixed(2)} of gas across ${econ.tx_count} transactions the farm has to clear $${econ.tbill_usd.toFixed(2)} to beat doing nothing.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: claimStep(p, chain),
      cost: `about ${gas} of gas to claim`,
      time: '10 minutes',
    },
    {
      text: unwindStep(p, chain),
      cost: `about ${gas} of gas to unwind`,
      time: '10 minutes',
    },
    {
      text: logStep(p, capital, chain),
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    {
      text: verdictStep(verdict, econ, rank, boardSize, implied),
      cost: 'nothing but the decision',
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
    const steps = farmSteps(s.p, s.age, { rank, boardSize: scored.length, implied: s.implied });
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
        category_offset: s.categoryOffset,
        tvl_tercile: s.tvlTercile,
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
    model: row.model,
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
        category_offsets: fit.category_offsets,
        category_shrink_k: CAT_SHRINK_K,
        launch_bands: table.bands.map((b) => ({ label: b.label, n: b.n, tokened: b.tokened, prob: b.prob })),
        launch_cells: table.cells.map((c) => ({ band: c.band, tercile: c.tercile, n: c.n, tokened: c.tokened, prob: c.prob })),
        launch_tvl_terciles: table.tvl_terciles,
        launch_cell_min_n: LAUNCH_CELL_MIN_N,
        launch_overall_prob: table.overall_prob,
        verdict_farm_share: VERDICT_CUTS.farm_share,
        verdict_marginal_share: VERDICT_CUTS.marginal_share,
        farm_assumptions: FARM_ASSUMPTIONS,
      },
      tests: {
        loo: tests.loo,
        walkForward: tests.walk_forward,
        interval_calibration: tests.interval_calibration,
        brier: {
          band: tests.launch_brier_band,
          constant: tests.launch_brier_constant,
          tvl: tests.launch_brier_tvl,
          base_rate: tests.launch_base_rate,
          n: tests.launch_brier_n,
          band_tvl: tests.launch_brier_band_tvl,
          variants: tests.launch_brier_variants,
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
