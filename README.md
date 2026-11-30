# Token Radar — 226 pre-token protocols · LOO ×6.98 / WF ×6.73 · Brier 0.2113 · 40/40 watchlist covered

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
| Top 1 | Symbiotic — **$13,761,577** implied value (TVL $253.9M, 886 days, launch prob. 60%) |
| Implied value, total / median / last | $874,392,672 / $3,421,186 / $1,079,315 |
| Farm verdicts | **FARM 23 / MARGINAL 45 / SKIP 158** |
| Farm steps | 6 per row, every step 134–293 characters, each with a cost and a time; step 1 has 78 distinct texts across the board, step 3 has 46, step 5 has 185, steps 2 and 6 are distinct per row |
| Farm cost | $/hour in 19 distinct tiers; every row shows total cost and total hours in its detail view, with a T-bill benchmark |
| Dossier | 498,557 bytes (cap 1.5 MiB); dashboard source 44,149 bytes (cap 64 KiB) |
| Reproducibility | `main.ts` run twice writes byte-identical output |

## Model formula

The ranked number is an **expected** implied value: what the token would be
worth if it launched, times how often protocols of that age have launched at
all. Both halves are fitted from the same snapshot — nothing is hardcoded by
name, and live-token protocols are never ranked as pre-token (24 of them are
shown apart, at their market values).

```
conditional_usd = 10 ^ (4.5581 + 0.3444 * log10(tvl_usd) - 0.1707 * log1p(chains) - 0.20 * growth_clipped)
launch_prob     = age-band launch rate (table below, Laplace-smoothed, PAVA-monotone)
implied_usd     = round(conditional_usd * launch_prob)
growth_clipped  = clamp(change_7d, -60%, +120%) / 100
```

- **Value fit (comps).** Median (LAD) regression on `log10(mcap) ~ 1 + log10(TVL) + log1p(chain count)` over the
  tokened protocols that carry a market cap and pass the control-group screen
  (no CEX, no bridge / liquid staking / restaking wrapper, no versioned name):
  **n = 93**, intercept 4.5581, slope 0.3444, chains coefficient −0.1707, median mcap/TVL 0.236. A further
  153 tokened protocols carry no market cap and are excluded, not imputed.
- **Launch probability.** Share of dated, screened protocols in each age band
  that record a token: 0–180d 0.2647 (n=66), 180–365d 0.3774 (n=51),
  1–2y 0.3858 (n=125), 2–3y 0.6029 (n=66), 3–4y 0.8261 (n=44), 4y+ 0.8500
  (n=38); unknown age 0.4974. Total n = 390. This is a cross-section share,
  not a longitudinal hazard — young protocols are systematically underrated,
  because they simply have not had time to launch yet.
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
| **base (adopted): LAD + chains + growth −0.20** | **0.8441 (×6.98)** | **×3.11** | **0.8279 (×6.73)** | **×2.31** | **yes** |
| reference: LAD + chains, no growth | 0.8451 (×7.00) | ×3.29 | 0.8324 (×6.80) | ×2.22 | yes (reference) |
| v1 OLS base (intercept + log TVL) | 0.8544 (×7.15) | ×3.44 | 0.8761 (×7.52) | ×2.02 | no |
| LAD base (intercept + log TVL) | 0.8493 (×7.07) | ×3.93 | 0.8609 (×7.26) | ×2.04 | no |
| LAD + chains + growth, fitted weight | 0.8613 (×7.27) | ×3.12 | 0.9273 (×8.46) | ×2.87 | no |
| LAD + chains + log age | 0.8552 (×7.16) | ×3.29 | 1.0561 (×11.38) | ×4.39 | no |
| LAD + chains + (log TVL)² | 0.8497 (×7.07) | ×3.37 | 0.8380 (×6.89) | ×2.07 | no |
| LAD + chains + category median | 0.8972 (×7.89) | ×3.94 | 0.9116 (×8.16) | ×2.38 | no |
| growth weight −0.10 / −0.30 / −0.50 (fixed) | 0.8445 / 0.8438 / 0.8438 (×6.99 / ×6.98 / ×6.98) | ×3.13 / ×3.17 / ×3.09 | 0.8301 / 0.8259 / 0.8223 (×6.76 / ×6.70 / ×6.64) | ×2.25 / ×2.34 / ×2.40 | yes (plateau) |
| growth weight −0.83 = OLS-fitted magnitude | 0.8452 (×7.00) | ×2.97 | 0.8177 (×6.57) | ×2.49 | no (LOO worse) |
| growth weight +0.20 (wrong sign) | 0.8468 (×7.03) | ×3.20 | 0.8375 (×6.88) | ×2.18 | no |
| screen: comps TVL ≥ $20M + mcap/TVL 0.01–10 † | 0.8535 (×7.14) | ×4.09 | 0.8591 (×7.23) | ×2.53 | no |

**Conclusion: the value formula is LAD on TVL + chains, plus growth at a fixed shrunk weight of −0.20.** The same LOO predictions have a median absolute error of
×3.11 (WF ×2.31); the error distribution is heavy-tailed (LOO p90 ×29.47),
which is why RMSE (×6.98 / ×6.73) is far above the median error — the title
quotes the RMSE figure, not the flattering one. † The screen rows are scored
honestly on all 93 comps protocols; on the screened subset alone the same fit
reads LOO ×4.07 / WF ×3.51 (n=44) — that only drops the hard cases from the
test, so the screen is rejected. Full tables, the screen note, and the limits
are in [`model-tests.md`](model-tests.md).

**Launch-probability Brier score** (leave-one-out, n=390): constant
probability 0.2500 → age-band probability **0.2113**, an improvement of
0.0387. TVL quartiles as a control score 0.2492 (no real improvement), so the launch
rate is split by age only, never by TVL. The Brier numbers are in `data.js`
(`model.tests.brier`), in the dashboard's audit view and board strip, and in
the dossier text — not only in this README.

Full tables and limits are in [`model-tests.md`](model-tests.md); the tests
re-run inside `lib/model.ts` at build time, so the dashboard's audit view
quotes the same numbers the board was built with.

## Farm verdict口径

Verdicts are **relative, not fitted**: FARM is the top 10% of the board by
expected implied value, MARGINAL the next 20%, SKIP the rest — 23 / 45 / 158
on this 226-row board. A verdict never promises a per-farmer payout: the
snapshot carries no airdrop share and no farmer count, so none is invented.
It only says whether the row is worth the hours at its size.

Every row carries a costed plan (6 steps), built from stated assumptions in
`FARM_ASSUMPTIONS`: $2 of gas per transaction × 6 transactions ($12), plus
opportunity cost at 5% a year on the locked capital, over a hold window set
by age band (<180 days → 75 days; <365 days → 60 days; 1–2y → 45 days;
2–3y → 35 days; 3–4y → 30 days; 4y+ → 21 days; unknown → 30 days).
Capital tier is set by the protocol's own TVL in 7 tiers (≥$5B → $250;
≥$2B → $200; ≥$1B → $150; ≥$500M → $120; ≥$100M → $100; ≥$50M → $75;
otherwise $50), so $/hour comes in 19 distinct tiers. Hours are 0.25h setup + 0.17h a week over the
hold + 0.17h to claim; $/hour is total cost divided by hours. Each step
states its action, its cost and its time in plain words — no slogans — and
each step is worded for the protocol: the wallet for its chain, the action
for its category, the weekly action for what it counts, the hold with a
T-bill benchmark (the same capital at 4% a year over the hold), the claim
for what it pays out, and the log for how its kind of position unwinds.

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
in [`screenshots/`](screenshots/) (board / protocol detail / FARM-filtered,
1280×800 each).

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
