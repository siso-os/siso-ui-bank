// kpi-telemetry-strip core: series, floor-vs-measured, deltas in basis points, anomaly flags and integer SVG
// sparkline geometry. All arithmetic is bigint; the same rows always give the same strip.
import { deltaBasisPoints, toMinor } from "../../contract/index.ts";
import type { FieldDef, Row } from "../../contract/index.ts";
import type { MetricInput } from "../shared.core.ts";

export interface Kpi {
  readonly key: string;
  readonly label: string;
  readonly field: FieldDef;
  readonly series: readonly bigint[];
  readonly measured: bigint | null;
  readonly previous: bigint | null;
  readonly delta: bigint | null;
  readonly deltaBp: bigint | null;
  readonly floor: bigint | null;
  /** "meets" / "below" (the wrong side of the floor for this metric's direction) / "none". */
  readonly better: MetricInput["better"];
  readonly floorStatus: "meets" | "breach" | "none";
  readonly trend: "improving" | "worsening" | "flat";
  readonly anomaly: boolean;
}

const valueOf = (f: FieldDef, row: Row): bigint | null => {
  const v = row.values[f.key];
  if (v === null || v === undefined) return null;
  if (f.kind === "money_minor") return toMinor(v);
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  throw new TypeError(`${f.key}: KPI metrics must be int or money_minor`);
};

const abs = (n: bigint): bigint => (n < 0n ? -n : n);

/** Computes each metric over rows ordered by `dateKey` (oldest first). */
export function computeKpis(rows: readonly Row[], metrics: readonly MetricInput[], dateKey: string): Kpi[] {
  const ordered = rows.map((row, i) => ({ row, i })).sort((a, b) => {
    const da = String(a.row.values[dateKey] ?? ""), db = String(b.row.values[dateKey] ?? "");
    return da === db ? a.i - b.i : da < db ? -1 : 1;
  }).map((x) => x.row);
  return metrics.map((m) => {
    const series = ordered.map((r) => valueOf(m.field, r)).filter((v): v is bigint => v !== null);
    const measured = series.at(-1) ?? null;
    const previous = series.length >= 2 ? (series.at(-2) ?? null) : null;
    const delta = measured !== null && previous !== null ? measured - previous : null;
    const deltaBp = measured !== null && previous !== null ? deltaBasisPoints(previous, measured) : null;
    const floorStatus = m.floor === null || measured === null ? "none" : (m.better === "higher" ? measured >= m.floor : measured <= m.floor) ? "meets" : "breach";
    const good = delta === null || delta === 0n ? null : (delta > 0n) === (m.better === "higher");
    const trend = good === null ? "flat" : good ? "improving" : "worsening";
    const anomaly = floorStatus === "breach" || (deltaBp !== null && m.alertBp > 0n && abs(deltaBp) >= m.alertBp);
    return { key: m.field.key, label: m.label, field: m.field, series, measured, previous, delta, deltaBp, better: m.better, floor: m.floor, floorStatus, trend, anomaly };
  });
}

export interface Spark {
  readonly width: number;
  readonly height: number;
  readonly path: string;
  readonly last: { readonly x: number; readonly y: number } | null;
  readonly floorY: number | null;
}

/** Integer-coordinate polyline for an inline SVG sparkline. A flat or single-point series draws mid-height. */
export function sparkline(series: readonly bigint[], floor: bigint | null, width = 120, height = 32, pad = 3): Spark {
  if (series.length === 0) return { width, height, path: "", last: null, floorY: null };
  let lo = series[0] ?? 0n, hi = lo;
  for (const v of series) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (floor !== null) { if (floor < lo) lo = floor; if (floor > hi) hi = floor; }
  const spanX = BigInt(width - pad * 2), spanY = BigInt(height - pad * 2), range = hi - lo;
  const y = (v: bigint): number => (range === 0n ? Math.round(height / 2) : pad + Number(spanY - ((v - lo) * spanY + range / 2n) / range));
  const n = BigInt(Math.max(1, series.length - 1));
  const pts = series.map((v, i) => ({ x: series.length === 1 ? Math.round(width / 2) : pad + Number((BigInt(i) * spanX + n / 2n) / n), y: y(v) }));
  const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
  return { width, height, path, last: pts.at(-1) ?? null, floorY: floor === null ? null : y(floor) };
}
