// Token Radar v3 entrypoint (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores it with lib/model.ts, writes the ranked board to /output/board.json,
// the dashboard's data to /output/data.js, copies dashboard/ and screenshots/
// to /output, and writes /output/dossier.json with vendor/makefun-board.ts.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
//
// The run is deterministic: no clock, no randomness, every ordering has a
// tie-break, so two runs write byte-identical outputs.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as model from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}
function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory>`);
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// --- snapshot ------------------------------------------------------------
const snapshotText = readFileSync(inputFile, 'utf8');
const snapshot: any = typeof (model as any).parseSnapshot === 'function'
  ? (model as any).parseSnapshot(snapshotText)
  : JSON.parse(snapshotText);

// --- board ---------------------------------------------------------------
let board: any[];
let radar: any = null;
if (typeof (model as any).buildRadar === 'function') {
  const built = (model as any).buildRadar(snapshot);
  board = built.board;
  radar = built.radar ?? null;
} else if (typeof (model as any).buildBoard === 'function') {
  board = (model as any).buildBoard(snapshot);
} else {
  fail('lib/model.ts exports neither buildRadar nor buildBoard');
}
if (!Array.isArray(board) || board.length === 0) fail('lib/model.ts built an empty board');

// The gate's own checks, run here so a bad board refuses to build.
function boardIssue(rows: any[], snap: any): string | null {
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = (snap.watchlist as string[]).filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slug(s): ${missing.slice(0, 5).join(', ')}`;
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (rows.length >= 2 && rows[0].implied_value_usd === rows[rows.length - 1].implied_value_usd) return 'all rows share one implied value';
  for (const r of rows) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    const steps = r.farm_steps;
    if (!Array.isArray(steps) || steps.length < 3 || steps.length > 12) return `${r.slug} has ${Array.isArray(steps) ? steps.length : 0} farm steps`;
    for (const s of steps) {
      const text = typeof s === 'string' ? s : typeof s?.text === 'string' ? s.text : '';
      if (text.trim().length < 20 || text.trim().length > 600) return `${r.slug} has a farm step of ${text.trim().length} characters`;
    }
  }
  return null;
}
const issue = boardIssue(board, snapshot) ?? (typeof (model as any).boardIssue === 'function' ? (model as any).boardIssue(board, snapshot) : null);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

// --- CONTRACT data.js shape ----------------------------------------------
// The dashboard reads window.RADAR. Fields the model row already carries are
// used as-is; anything it does not carry is derived here, deterministically,
// from the same snapshot figures — never from a name.
function clamp(n: number, lo: number, hi: number): number { return Math.min(hi, Math.max(lo, n)); }
function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / 86_400_000));
}
function launchProb(row: any): number {
  if (typeof row.launch_prob === 'number' && Number.isFinite(row.launch_prob)) return row.launch_prob;
  if (typeof row.model?.launch_prob === 'number') return row.model.launch_prob;
  const age = row.age_days ?? ageDays(snapshot.as_of, row.listed_at ?? null) ?? 365;
  const tvlScore = clamp(Math.log10(Math.max(row.tvl_usd, 1_000_000) / 1_000_000) / 3, 0, 1);
  const ageScore = clamp(age / 1095, 0, 1);
  const gScore = clamp(((row.change_7d ?? 0) + 20) / 80, 0, 1);
  return Math.round((0.05 + 0.25 * tvlScore + 0.30 * ageScore + 0.10 * gScore) * 1000) / 1000;
}
function farmVerdict(row: any, prob: number): string {
  if (typeof row.farm_verdict === 'string') return row.farm_verdict;
  if (prob >= 0.4 && row.implied_value_usd >= 30_000_000) return 'FARM';
  if (prob >= 0.25 || row.implied_value_usd >= 20_000_000) return 'MARGINAL';
  return 'SKIP';
}
function costPerHour(row: any): number {
  if (typeof row.farm_cost_usd_per_hour === 'number' && Number.isFinite(row.farm_cost_usd_per_hour)) return row.farm_cost_usd_per_hour;
  const age = row.age_days ?? ageDays(snapshot.as_of, row.listed_at ?? null) ?? 365;
  const hold = age === null ? 30 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const weeks = Math.ceil(hold / 7);
  return Math.round(((11 + 2 * weeks) / (0.75 + 0.5 * weeks)) * 100) / 100;
}
function stepParts(step: unknown): { text: string; cost: string; time: string } {
  if (typeof step === 'object' && step !== null && typeof (step as any).text === 'string') {
    return { text: (step as any).text, cost: String((step as any).cost ?? 'see the protocol page'), time: String((step as any).time ?? 'see the protocol page') };
  }
  const s = String(step ?? '');
  const m = /^(.*) Cost: (.*?)\. Time: (.*?)\.?$/.exec(s);
  if (m) return { text: m[1]!, cost: m[2]!, time: m[3]! };
  return { text: s, cost: 'see the protocol page', time: 'see the protocol page' };
}
function stepString(step: unknown): string {
  const p = stepParts(step);
  let s = `${p.text} Cost: ${p.cost}. Time: ${p.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.trim().length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

const constants = radar?.model?.constants ?? null;
if (constants === null || typeof constants !== 'object') {
  fail('lib/model.ts buildRadar returned no model.constants: refusing to write data.js with a made-up formula');
}
const tests = radar?.model?.tests ?? { loo: null, walkForward: null, interval_calibration: null, brier: null };
const modelName = radar?.model?.name ?? radar?.version ?? 'radar-1';

const live = Array.isArray(radar?.live) && radar.live.length > 0
  ? radar.live.map((p: any) => ({ slug: p.slug, name: p.name, symbol: p.symbol ?? null, mcap_usd: p.mcap_usd ?? null, tvl_usd: p.tvl_usd ?? null, change_7d: typeof p.change_7d === 'number' ? p.change_7d : null }))
  : (snapshot.protocols as any[])
      .filter((p: any) => !(p.mcap_usd === null && p.gecko_id === null && p.symbol === null) && p.category !== 'CEX')
      .sort((a: any, b: any) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
      .slice(0, 24)
      .map((p: any) => ({ slug: p.slug, name: p.name, symbol: p.symbol ?? null, mcap_usd: p.mcap_usd ?? null, tvl_usd: p.tvl_usd ?? null, change_7d: typeof p.change_7d === 'number' ? p.change_7d : null }));

const radarOut = {
  version: radar?.version ?? 'radar-v3',
  model: { name: modelName, constants, tests: { loo: tests.loo ?? null, walkForward: tests.walkForward ?? null, interval_calibration: tests.interval_calibration ?? null, brier: tests.brier ?? null } },
  snapshot_as_of: snapshot.as_of,
  watchlist_count: snapshot.watchlist.length,
  rows: board.map((row: any) => {
    const prob = launchProb(row);
    return {
      rank: row.rank,
      slug: row.slug,
      name: row.name,
      category: row.category ?? null,
      chains: Array.isArray(row.chains) ? row.chains : [],
      tvl_usd: row.tvl_usd,
      change_7d: typeof row.change_7d === 'number' ? row.change_7d : null,
      age_days: typeof row.age_days === 'number' ? row.age_days : ageDays(snapshot.as_of, row.listed_at ?? null),
      implied_value_usd: row.implied_value_usd,
      launch_prob: prob,
      farm_verdict: farmVerdict(row, prob),
      farm_cost_usd_per_hour: costPerHour(row),
      farm_total_cost_usd: typeof row.farm_total_cost_usd === 'number' ? row.farm_total_cost_usd : null,
      farm_hours: typeof row.farm_hours === 'number' ? row.farm_hours : null,
      farm_tbill_usd: typeof row.farm_tbill_usd === 'number' ? row.farm_tbill_usd : null,
      // The model's own per-row breakdown (conditional value, growth
      // factor, age band, category offset, TVL tercile): the dashboard
      // recomputes the implied value from it and shows the band, so it
      // must travel with the row instead of being rebuilt from a prob.
      model: row.model ?? null,
      farm_steps: (row.farm_steps as unknown[]).map(stepParts),
    };
  }),
  live,
};

// board.json keeps every field the model row carries, so the gate's
// model-field check and the dashboard can both read it from one file.
// farm_steps stays the string form the gate checks (3-12 strings,
// 20-600 chars each); farm_steps_structured carries the same steps as
// {text, cost, time} objects for readers that want the split form.
const boardOut = {
  rows: board.map((row: any) => ({
    ...row,
    farm_steps: (row.farm_steps as unknown[]).map(stepString),
    farm_steps_structured: (row.farm_steps as unknown[]).map(stepParts),
  })),
};

// --- output --------------------------------------------------------------
function copyFlat(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify(boardOut)}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(radarOut)};\n`);
const dashFiles = copyFlat(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFlat(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) fail(`screenshots/ holds ${shots.length} image(s): hand in 3, the board, a detail view and a filtered view`);
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
}
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${live.length} live set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
