# siso-bench: one real SISO Labs screen, spec vs hand-written

**Question.** Does a screen spec compile into a screen built from SISO's kit (`@siso/ui`) for far fewer tokens than
writing it by hand?
**Screen.** The SISO Bench leaderboard (`/`, https://bench.sisolabs.space), `apps/bench/site/src/main.tsx` at monorepo
commit `6295c8f5d1`. It is the most data-heavy Labs screen: 1,630 models, 12 columns, filters, chart views and
leader cards.
**Verdict.** Not yet. The spec covers only about 28% of the screen (by code weight), so the 85–98% claim does not hold
on a real Labs screen. Don't wire the MCP into agents until the gaps below are closed and `ui_bank_query` reports
coverage. It currently answers `conf: high` for a 28% fit.

## How it was measured

Tokens are **estimated from code size**, not replayed from a build: bytes / 3.5 (a typical ratio for dense TS/TSX/JSON).
Both sides count only authored output artefacts, with the same ratio. Neither side counts reads, retries or review.
Hand-written LOC is normalised as bytes / 40, because `main.tsx` packs a whole component onto one line (108 physical
lines for 35.8 KB).

### Hand-written leaderboard (excluding the shared app shell and the other 5 routes)

| part | bytes |
| --- | ---: |
| `Leaderboard` (state, filter/sort pipeline, JSX) | 7,830 |
| `BestStrip` | 2,528 |
| helpers it uses: `Source`, `ScoreChip`, `Caps`, `Head`, `ChartCard`, `ScatterPlot` | 3,713 |
| `Pagination` | 561 |
| imports | 981 |
| `data.ts` (types + formatters) | 2,683 |
| CSS rules it uses (of `index.css`) | ~7,237 |
| **total** | **~25,530 B ≈ 7,300 tokens (≈ 638 normalised LOC)** |

Excluded on purpose: `App` routing/fetch (1,806 B) and `AppShell` + `SideNav` (10,164 B). Both versions would reuse
the kit shell for these.

### Spec route

| artefact | bytes | tokens |
| --- | ---: | ---: |
| `screens/leaderboard.spec.json` (17 lines) | 949 | 270 |
| `edg.json` (Bedrock EDG v2, 1 entity, 14 fields) | 1,226 | 350 |
| `brand.json` + `modules.json` | 292 | 85 |
| `bin/bench-twin.ts`: snapshot → flat EDG rows (needed because the EDG is flat and has no decimals) | 3,705 | 1,060 |
| **per-screen authored** | **6,172** | **≈ 1,765** |
| one-time compiler fix-ups this screen forced (spec `labels`, `_micros` ints, EDG `pageSize`, label-aware React refs) | ~4,000 | ~1,150 |
| one-time kit target (`emit-kit.core.ts`) + harness (`bin/kit.ts`) | 34,862 | platform |

### Result

| scenario | spec route | hand-written | saving |
| --- | ---: | ---: | ---: |
| As compiled (ships ~28% of the screen by code weight, ~40% by feature count) | ≈ 1,765 tok | ≈ 7,300 tok | **76% fewer, for a degraded screen** |
| Parity (spec + adapter + hand-written escape slots + hand-written gaps, ~10 KB code + ~2.5 KB CSS) | ≈ 5,200 tok | ≈ 7,300 tok | **≈ 29% fewer** |

## Coverage (what the compiled screen renders)

Byte-weighted coverage of the hand-written screen code (14,632 B, imports excluded): covered 3,150 B, partial
1,876 B (half credit), escape slots 5,915 B, gaps 3,602 B → **(3,150 + 938) / 14,632 ≈ 28%**. By feature count:
7 covered, 3 partial, 11 missing out of 21 → **40%**.

| feature | status |
| --- | --- |
| search, multi-sort headers, boolean filters (open weights / reasoning / tool call), row count, empty state, pagination, 12 data columns | covered |
| page head (title only; no eyebrow or lede), composite cells (no avatar, creator subline or row link), capability icons (rendered as Yes/No badges) | partial |
| best-for-X leader cards; bar and scatter views + view toggle | escape slots (`BestStrip`, `ChartViews`) → genome class **hybrid** (23.19% > 15% ceiling) |
| modality tabs, price-cap filter, provider facet, grouped header row + rank, per-number source links, toned score chips, epoch notice, methodology note | gaps, logged as receipts |

Gap receipts (`ui_bank_log_gap`, 11): `gap-bench-best-strip`, `gap-bench-chart-views`, `gap-bench-modality-tabs`,
`gap-bench-threshold-filter`, `gap-bench-freetext-facet`, `gap-bench-composite-cells`, `gap-bench-provenance-links`,
`gap-bench-tone-chips`, `gap-bench-header-groups`, `gap-bench-page-chrome`, `gap-kit-organs`. `ui_bank_stats` shows
9 of the 11 on `record-table`.

## Findings along the way

- **The kit target works.** `compileScreenToKit` emits a sealed React 19 module that uses only `@siso/ui/atoms`
  (Card, Badge, Button, ToggleButton, SearchField, Select, Input, Text), `--siso-*` tokens and the Bank's pure
  `record-table` core. It typechecks against the live `@siso/ui` sources: pass A (the kit's own flags, strict) has
  0 errors; pass B (this repo's flags) has 0 errors in generated code.
- **The `@siso/ui/atoms` door is not self-contained.** It re-exports `sourceAtoms`/`hubPrimitives`, which pull
  next/link, next/image, motion, lucide and cmdk. Consumers outside the Hub's Vite toolchain can't resolve it, so the
  harness re-exports the four leaf modules (`actions`, `display`, `fields`, `selection`).
- **`siso-tokens/fonts.css` is broken.** Its `url("../assets/fonts/…")` paths resolve to `packages/assets/`, but the
  fonts live in `siso-tokens/assets/fonts/`.
- **The live kit fails stricter flags.** `@siso/tokens` fails `noUncheckedIndexedAccess` (8 errors) and
  `siso-atoms/fields.tsx` fails `exactOptionalPropertyTypes`.
- **Live Bench data bug.** 2 of the top-60 models show **"NaN"** as their price provider (GLM 5.3 Flash, Qwen3.6 35B
  A3B). The Bank's "no NaN in output" guard caught it; the twin adapter treats stringified non-values as missing.
- **The EDG can't express this screen's numbers directly.** Prices are sub-cent decimals (USD per 1M tokens) and
  scores are fractions or indices. Fixed by `_micros` ints (exact fixed-point) and `_bp`; no floats anywhere.
- **`ui_bank_query` over-reports confidence.** It returns `record-table`, `conf: high` for this intent, with no hint
  that leader cards, charts and the filter set are out of reach.

## What would change the verdict

1. Make `ui_bank_query` return a coverage estimate plus the known gaps for the matched organ.
2. Add record-table features: composite cells (title + subline + link), per-cell link binding, tone rules,
   threshold and array-membership filters, column groups and a rank column. Together these are ~3.6 KB of the
   missing weight.
3. Add a leader-cards organ and a chart organ mapped to `@siso/charts` (`SisoBars`, scatter). Together these are
   the 5.9 KB of escape slots.
4. Re-measure on a second Labs screen (e.g. the Atlas, a record-table + donut) to get a marginal per-screen number.

## Reproduce

```
node bin/bench-twin.ts <bench>/public/data/models.json          # examples/siso-bench/data.json (top 60 by ECI)
npm run kit:sandbox                                              # react, radix-ui, esbuild into .out/kit-sandbox
SISO_UI_SRC=<monorepo>/packages/ui/packages npm run kit -- siso-bench --before https://bench.sisolabs.space/
```
