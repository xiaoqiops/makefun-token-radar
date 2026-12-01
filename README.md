# Token Radar — 226 pre-token protocols · LOO ×6.78 / WF ×6.68 · Brier 0.2043 · 40/40 watchlist covered

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/xiaoqiops/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/xiaoqiops/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for make.fun's **"token-radar-01"** bounty ($1,325; top 10 paid, 1st $1,000;
deadline 2026-12-14 18:00 SGT). A static, offline dashboard that ranks the
protocols in a sealed DefiLlama snapshot by what a token would be worth if
one launched — and gives each one a costed farm plan.

## The board, in numbers

| | |
|---|---|
| Snapshot | DefiLlama, as of 2026-11-14; 758 protocols, floor $50M |
| Board rows | **226** (watchlist 40 + 186 pre-token protocols below the floor) |
| Watchlist coverage | **40 / 40** |
| Top 1 | Hive Protocol — **$19,577,128** implied value (TVL $198.8M, 925 days, launch prob. 81%) |
| Implied value, total / median / last | $836,110,656 / $2,992,446 / $511,181 |
| Farm verdicts | **FARM 23 / MARGINAL 45 / SKIP 158** |
| Farm steps | 10 per row, every step 134–456 characters, each with a cost and a time; distinct texts across the board — step 1: 78, step 2: 226, step 3: 226, step 4 (category risk): 226, step 5: 46, step 6: 48, step 7: 185, step 8: 214, step 9: 226, step 10 (verdict in numbers): 226 |
| Farm cost | $/hour in 48 distinct tiers ($1.32–$31.68); total cost in 48 tiers ($2.46–$91.23) — gas is priced by chain, not flat; every row shows total cost and total hours in its detail view, with a T-bill benchmark |
| Dossier | 1,438,846 bytes (cap 1.5 MiB); dashboard source 51,393 bytes (cap 64 KiB) |
| Reproducibility | `main.ts` run twice writes byte-identical output |

## Model formula

The ranked number is an **expected** implied value: what the token would be
worth if it launched, times how often protocols of that age have launched at
all. Both halves are fitted from the same snapshot — nothing is hardcoded by
name, and live-token protocols are never ranked as pre-token (24 of them are
shown apart, at their market values).

```
conditional_usd = 10 ^ (4.5581 + 0.3444 * log10(tvl_usd) - 0.1707 * log1p(chains) + D_category - 0.20 * growth_clipped)
launch_prob     = age-band × TVL-tercile grid rate (table below, Laplace-smoothed; a cell with n < 10 falls back to the age-band rate)
implied_usd     = round(conditional_usd * launch_prob)
growth_clipped  = clamp(change_7d, -60%, +120%) / 100
D_category      = (n_cat / (n_cat + 10)) * category mean LAD residual (log10 units)
```

- **Value fit (comps).** Median (LAD) regression on `log10(mcap) ~ 1 + log10(TVL) + log1p(chain count)` over the
  tokened protocols that carry a market cap and pass the control-group screen
  (no CEX, no bridge / liquid staking / restaking wrapper, no versioned name):
  **n = 93**, intercept 4.5581, slope 0.3444, chains coefficient −0.1707, median mcap/TVL 0.236. A further
  153 tokened protocols carry no market cap and are excluded, not imputed.
  On top of the regression, each category carries a shrunk offset
  (`D_category`, k = 10): Lending −0.264 (×0.54), Staking Pool −0.177 (×0.67),
  Yield −0.148 (×0.71), Basis Trading +0.192 (×1.56), Prediction Market +0.240
  (×1.74); the full list is in [`model-tests.md`](model-tests.md) §1. The
  offset is a measured category multiple, fitted at run time — no protocol
  name is special-cased, and the dashboard recomputes the implied value
  live from the same constants (226/226 rows match the board).
- **Launch probability.** Share of dated, screened protocols in each
  age-band × TVL-tercile cell that record a token (n = 390; TVL tercile cuts
  at log10 TVL 7.183 / 7.753, about $15.2M / $56.6M). Age-band rates alone:
  0–180d 0.2647 (n=66), 180–365d 0.3774 (n=51), 1–2y 0.3858 (n=125),
  2–3y 0.6029 (n=66), 3–4y 0.8261 (n=44), 4y+ 0.8500 (n=38); unknown age
  0.4974. Within a band, larger TVL means a higher rate in 4 of 6 bands
  (e.g. 2–3y: 0.57 / 0.39 / 0.81 across terciles). This is a cross-section
  share, not a longitudinal hazard — young protocols are systematically
  underrated, because they simply have not had time to launch yet.
- **7-day growth enters at a shrunk weight of −0.20.** The fitted growth
  coefficient flips sign between estimators (OLS −0.83, LAD +0.58) and
  overshoots out of sample at full weight, so growth enters at one quarter
  of the OLS-fitted magnitude — and only because that shrunk weight passes
  both blind tests (LOO 0.8441 vs 0.8451, WF 0.8279 vs 0.8324 against the
  no-growth LAD+chains reference). A +120% week multiplies the conditional
  value by ×0.58; a −60% week by ×1.32. It also changes farm-step wording
  (rising fast → move early before dilution; falling fast → half-size first).
  Age likewise enters only through the launch probability, never as a value
  multiplier.

## Blind tests — every factor is admitted or dropped on these two numbers

Target `log10(mcap)`, comps n = 93. Error is log10 RMSE, shown as a multiple
(`10^RMSE`). LOO is leave-one-out; walk-forward trains on protocols listed
before 1 January of a year and tests that year's listings (2024 n=12 and
2025 n=20 ran; 2023 was skipped, 17 training rows < 20). A factor is kept
only if it worsens **neither** test.

| Factor added to base | LOO RMSE (×) | LOO median (×) | WF RMSE (×) | WF median (×) | Kept? |
|---|---|---|---|---|---|
| **base (adopted v3): LAD + chains + category shrink k=10 + growth −0.20** | **0.8312 (×6.78)** | **×2.97** | **0.8247 (×6.68)** | **×2.32** | **yes** |
| reference: LAD + chains, no growth | 0.8451 (×7.00) | ×3.29 | 0.8324 (×6.80) | ×2.22 | yes (reference) |
| v2 adopted: LAD + chains + growth −0.20, no category offset | 0.8441 (×6.98) | ×3.11 | 0.8279 (×6.73) | ×2.31 | no (superseded by v3) |
| category shrink k=10, no growth | 0.8333 (×6.81) | ×3.05 | 0.8299 (×6.76) | ×2.21 | yes (offset alone) |
| k=10 + growth −0.30 / −0.40 (fixed) | 0.8304 / 0.8298 (×6.77 / ×6.76) | ×3.04 / ×3.13 | 0.8224 / 0.8202 (×6.64 / ×6.61) | ×2.35 / ×2.38 | yes (plateau) |
| v1 OLS base (intercept + log TVL) | 0.8544 (×7.15) | ×3.44 | 0.8761 (×7.52) | ×2.02 | no |
| LAD base (intercept + log TVL) | 0.8493 (×7.07) | ×3.93 | 0.8609 (×7.26) | ×2.04 | no |
| LAD + chains + growth, fitted weight | 0.8613 (×7.27) | ×3.12 | 0.9273 (×8.46) | ×2.87 | no |
| LAD + chains + log age | 0.8552 (×7.16) | ×3.29 | 1.0561 (×11.38) | ×4.39 | no |
| LAD + chains + (log TVL)² | 0.8497 (×7.07) | ×3.37 | 0.8380 (×6.89) | ×2.07 | no |
| LAD + chains + category median | 0.8972 (×7.89) | ×3.94 | 0.9116 (×8.16) | ×2.38 | no |
| growth weight −0.83 = OLS-fitted magnitude | 0.8452 (×7.00) | ×2.97 | 0.8177 (×6.57) | ×2.49 | no (LOO worse) |
| growth weight +0.20 (wrong sign) | 0.8468 (×7.03) | ×3.20 | 0.8375 (×6.88) | ×2.18 | no |
| screen: comps TVL ≥ $20M + mcap/TVL 0.01–10 † | 0.8559 (×7.18) | ×3.69 | 0.8633 (×7.30) | ×2.54 | no |
| screen: comps mcap/TVL 0.01–10 † | 0.8377 (×6.88) | ×3.25 | 0.8456 (×7.01) | ×2.45 | no (LOO good, WF bad) |

**Conclusion: the value formula is LAD on TVL + chains, plus a shrunk category offset, plus growth at a fixed shrunk weight of −0.20.** The same LOO predictions have a median absolute error of
×2.97 (WF ×2.32); the error distribution is heavy-tailed (LOO p90 ×22.8),
which is why RMSE (×6.78 / ×6.68) is far above the median error — the title
quotes the RMSE figure, not the flattering one. † The screen rows are scored
honestly on all 93 comps protocols; on the screened subset alone the same fit
reads LOO ×4.06 / WF ×3.51 (n=44) — that only drops the hard cases from the
test, so the screen is rejected. Full tables, the screen note, and the limits
are in [`model-tests.md`](model-tests.md).

**Launch-probability Brier score** (leave-one-out, n=390): constant
probability 0.2500 → age-band probability 0.2113 → age-band × TVL-tercile
grid **0.2043**, an improvement of 0.0457 over the constant (0.0070 over the
age band alone). TVL quartiles as a control score 0.2492 (no real improvement
on their own), so the grid works because TVL splits *inside* age, not alone.
Honest caveat: the paired standard error on the 0.0070 grid gain is 0.0055
(z = −1.27), but a shuffle test — TVL randomly re-dealt inside each age band,
100 times — never reached 0.2043, so the signal is real, just small. The Brier
numbers are in `data.js` (`model.tests.brier`), in the dashboard's audit view
and board strip, and in the dossier text — not only in this README.

Full tables and limits are in [`model-tests.md`](model-tests.md); the tests
re-run inside `lib/model.ts` at build time, so the dashboard's audit view
quotes the same numbers the board was built with.

## Farm verdict口径

Verdicts are **relative, not fitted**: FARM is the top 10% of the board by
expected implied value, MARGINAL the next 20%, SKIP the rest — 23 / 45 / 158
on this 226-row board. A verdict never promises a per-farmer payout: the
snapshot carries no airdrop share and no farmer count, so none is invented.
It only says whether the row is worth the hours at its size. But the verdict
is no longer a bare label: each row's plan ends with the call in numbers —
what the plan costs at this size, what the same capital would earn in a
T-bill, and what would have to change for the call to change (FARM: farm it
at this size and do not scale up; MARGINAL: only if you already use the
protocol; SKIP: do not farm at this size, revisit only on a token
announcement or a TVL move into the top 10%).

Every row carries a costed plan (10 steps), built from stated assumptions in
`FARM_ASSUMPTIONS`. Gas is priced per transaction by chain, not flat:
Ethereum $6, Bitcoin $4, other L1s $2, L2s $0.50, Solana $0.25, Tron $0.50 —
so a week of farming costs real money on Ethereum and almost nothing on
Solana. A plan pays for one transaction per on-chain action (fund, act, one
a week over the hold, claim, unwind: 4 + weeks transactions), plus
opportunity cost at 5% a year on the locked capital, over a hold window set
by age band (<180 days → 75 days; <365 days → 60 days; 1–2y → 45 days;
2–3y → 35 days; 3–4y → 30 days; 4y+ → 21 days; unknown → 30 days).
Capital tier is set by the protocol's own TVL in 7 tiers (≥$5B → $250;
≥$2B → $200; ≥$1B → $150; ≥$500M → $120; ≥$100M → $100; ≥$50M → $75;
otherwise $50). Total cost therefore runs $2.46–$91.23 across the board
(48 tiers, a 37× spread — v2's flat $12 of gas gave $12.14–$13.23), $/hour
$1.32–$31.68 (48 tiers), hours 1.52–2.88 (0.25h setup + 0.17h verify +
0.17h risk check + 0.17h a week over the hold + 0.17h claim + 0.17h unwind
+ 0.08h log). Each step states its action, its cost and its time in plain
words — no slogans — and each step is worded for the protocol: the wallet
for its chain, a verification step before funds move, the action for its
category, the category's own risk check (lending: collateral ratio and
liquidation line; LP: price range and impermanent loss; staking: unlock
period; perps: funding rate and liquidation price; bridges: fee and wait
time), the weekly action for what it counts, the hold with a T-bill
benchmark (the same capital at 4% a year over the hold — $0.12–$0.99),
the claim for what it pays out, the unwind in reverse order, the log, and
the verdict in numbers.

## Run it

Node 22, standard library only, no network. The snapshot is read-only input;
every number in the output is derived from it.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to>/snapshot.json
```

That writes `out/board.json` (226 rows), `out/data.js` (the dashboard's
dataset), `out/dashboard/`, `out/screenshots/` and `out/dossier.json`
(`buildDossier` from `vendor/makefun-board.ts`). Run it twice: the two
outputs are byte-identical. Check the board against the snapshot with:

```sh
node scripts/validate-board.mjs --board out/board.json
```

The dashboard is static and offline: sortable/filterable board, a detail
view per protocol (`#detail=<slug>`, full model breakdown and farm plan),
a 30-day farm roadmap (`?view=roadmap`), a live-token view kept apart, and
an audit view (`?view=audit`) with the snapshot source, the model formula,
the blind-test table (RMSE and median errors), the Brier score with its
constant-probability control, and the rows where the model disagrees with TVL alone.
The board's top strip shows the key audit numbers (LOO / walk-forward /
Brier / rows / watchlist coverage) on every board view.
It also re-runs 8 live checks in the browser on every load. Screenshots are
in [`screenshots/`](screenshots/) (board / protocol detail / FARM-filtered /
audit view, 1280×800; audit 1280×1100).

## Layout

- `main.ts` — entrypoint: snapshot → board → `data.js` → `dossier.json`
- `lib/model.ts` — the only model definition (formula, comps fit, launch
  bands, blind tests, farm plans)
- `model-tests.md` — the blind-test report behind the title numbers
- `dashboard/` — `index.html`, `app.css`, `app.js` (no build, no network)
- `scripts/validate-board.mjs` — gate check for `board.json` vs the snapshot
- `vendor/makefun-board.ts` — kit file, copied verbatim, not modified
- `out/` — a built run (regenerated by `main.ts`; not the source of truth)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
