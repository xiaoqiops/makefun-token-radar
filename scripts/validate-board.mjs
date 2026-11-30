// validate-board.mjs — gate check for board.json against the sealed snapshot.
// Node standard library only. Usage:
//   node scripts/validate-board.mjs [--snapshot <path>] [--board <path>]
// Defaults: the kit snapshot and out-sample/board.json (the model's sample
// output; main.ts writes the real board to out/board.json — point --board
// at it when the frontend group has run main.ts).
// Exit 0 when every check passes, 1 otherwise. Prints one PASS/FAIL line
// per check plus a short summary.

import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const kit = '/home/hatch/workspace/makefun/token-radar-01-kit/token-radar-01-kit';

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const snapshotPath = arg('--snapshot', path.join(kit, 'input', 'snapshot.json'));
const boardPath = arg('--board', path.join(root, 'out-sample', 'board.json'));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

let snapshot;
let boardDoc;
let boardBytes = 0;
try {
  snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
} catch (e) {
  console.log(`FAIL  read snapshot — ${e.message}`);
  process.exit(1);
}
try {
  boardBytes = statSync(boardPath).size;
  boardDoc = JSON.parse(readFileSync(boardPath, 'utf8'));
} catch (e) {
  console.log(`FAIL  read board — ${e.message}`);
  process.exit(1);
}

const rows = Array.isArray(boardDoc) ? boardDoc : boardDoc.rows;
const slugsInSnapshot = new Set(snapshot.protocols.map((p) => p.slug));

// 1. Shape and size.
check('board is an object with a rows array (or a bare array)', Array.isArray(rows), `${rows?.length ?? 0} rows`);
check('board has 100-4000 rows', Array.isArray(rows) && rows.length >= 100 && rows.length <= 4000, `${rows?.length ?? 0} rows`);
check('board file is at most 8 MiB', boardBytes <= 8 * 1024 * 1024, `${boardBytes} bytes`);

// 2. Watchlist coverage (the floor, 100% required).
const rowSlugs = new Set((rows ?? []).map((r) => r.slug));
const missing = snapshot.watchlist.filter((s) => !rowSlugs.has(s));
check('watchlist fully covered', missing.length === 0, `${snapshot.watchlist.length - missing.length}/${snapshot.watchlist.length} covered${missing.length ? `; missing: ${missing.slice(0, 5).join(', ')}` : ''}`);

// 3. Every row names a real snapshot protocol, once each.
const unknown = (rows ?? []).filter((r) => !slugsInSnapshot.has(r.slug));
check('every slug is a snapshot protocol', unknown.length === 0, unknown.length ? `unknown: ${unknown.slice(0, 5).map((r) => r.slug).join(', ')}` : '');
check('no slug repeats', rowSlugs.size === (rows ?? []).length, `${(rows ?? []).length - rowSlugs.size} duplicates`);

// 4. Ranks are exactly 1..N, once each.
const ranks = (rows ?? []).map((r) => r.rank).sort((a, b) => a - b);
const ranksOk = ranks.length > 0 && ranks.every((r, i) => r === i + 1);
check('ranks are exactly 1..N', ranksOk, ranksOk ? '' : `first bad rank at position ${ranks.findIndex((r, i) => r !== i + 1) + 1}`);

// 5. Implied values: positive whole numbers, non-increasing with rank, not all equal.
const byRank = [...(rows ?? [])].sort((a, b) => a.rank - b.rank);
const valuesOk = byRank.every((r) => Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0 && r.implied_value_usd <= 1e14);
check('implied_value_usd is a positive whole number', valuesOk);
let sortedOk = true;
for (let i = 1; i < byRank.length; i++) {
  if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) { sortedOk = false; break; }
}
check('implied value does not rise as rank ascends', sortedOk);
const allSame = byRank.length >= 2 && byRank.every((r) => r.implied_value_usd === byRank[0].implied_value_usd);
check('implied values are not all identical', !allSame, byRank.length ? `range $${byRank[byRank.length - 1].implied_value_usd} - $${byRank[0].implied_value_usd}` : '');

// 6. Names are non-empty strings.
const namesOk = (rows ?? []).every((r) => typeof r.name === 'string' && r.name.length > 0);
check('every row has a non-empty name', namesOk);

// 7. Farm steps: 3-12 strings, each 20-600 characters once trimmed.
let stepsOk = true;
let stepsDetail = '';
for (const r of rows ?? []) {
  const steps = r.farm_steps;
  if (!Array.isArray(steps) || steps.length < 3 || steps.length > 12) {
    stepsOk = false;
    stepsDetail = `${r.slug} has ${Array.isArray(steps) ? steps.length : 'no'} farm steps`;
    break;
  }
  for (const s of steps) {
    const n = typeof s === 'string' ? s.trim().length : -1;
    if (n < 20 || n > 600) {
      stepsOk = false;
      stepsDetail = `${r.slug} has a farm step of ${n} characters`;
      break;
    }
  }
  if (!stepsOk) break;
}
check('farm_steps: 3-12 strings, each 20-600 chars', stepsOk, stepsDetail || `${rows.length} rows x ${(rows[0]?.farm_steps ?? []).length} steps`);

// 8. Model fields the dashboard needs are present on every row.
const modelOk = (rows ?? []).every(
  (r) =>
    typeof r.launch_prob === 'number' &&
    ['FARM', 'MARGINAL', 'SKIP'].includes(r.farm_verdict) &&
    typeof r.farm_cost_usd_per_hour === 'number' &&
    typeof r.tvl_usd === 'number',
);
check('every row carries launch_prob, farm_verdict and farm_cost_usd_per_hour', modelOk);

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed.`);
if (passed !== results.length) process.exit(1);
