import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { defineField } from "../../packages/contract/index.ts";
import { computeKpis, renderKpiStrip, sparkline } from "../../packages/organs/index.ts";
import type { MetricInput } from "../../packages/organs/index.ts";
import { USD, organInput, row } from "../../test-support/fixtures.ts";

const day = defineField("day", "date");
const revenue = defineField("revenue", "money_minor", { currency: USD });
const wait = defineField("wait", "int", { unit: "minutes" });
const noShow = defineField("noShow", "int", { unit: "bp" });
const ROWS = [
  row("r3", { day: "2026-12-03", revenue: 500000n, wait: 12, noShow: 600 }),
  row("r1", { day: "2026-12-01", revenue: 400000n, wait: 10, noShow: 500 }),
  row("r2", { day: "2026-12-02", revenue: 450000n, wait: 11, noShow: 550 }),
  row("r4", { day: "2026-12-04", revenue: 300000n, wait: 25, noShow: null }),
];
const METRICS: readonly MetricInput[] = [
  { field: revenue, label: "Revenue", floor: 350000n, better: "higher", alertBp: 3000n },
  { field: wait, label: "Wait", floor: 15n, better: "lower", alertBp: 0n },
  { field: noShow, label: "No-show", floor: null, better: "lower", alertBp: 0n },
];

describe("kpi-telemetry-strip: core", () => {
  const [rev, w, ns] = computeKpis(ROWS, METRICS, "day");
  it("orders by date and measures last vs previous with integer deltas", () => {
    assert.ok(rev !== undefined && w !== undefined && ns !== undefined);
    assert.deepEqual(rev.series, [400000n, 450000n, 500000n, 300000n]);
    assert.equal(rev.measured, 300000n);
    assert.equal(rev.delta, -200000n);
    assert.equal(rev.deltaBp, -4000n);
    assert.equal(rev.trend, "worsening");
  });
  it("floor-vs-measured respects direction; anomalies fire on breach or swing", () => {
    assert.ok(rev !== undefined && w !== undefined && ns !== undefined);
    assert.equal(rev.floorStatus, "breach");
    assert.equal(rev.anomaly, true);
    assert.equal(w.floorStatus, "breach", "lower is better: 25 > 15");
    assert.equal(w.trend, "worsening");
    assert.equal(ns.floorStatus, "none");
    assert.deepEqual(ns.series, [500n, 550n, 600n], "nulls are skipped");
    assert.equal(ns.trend, "worsening");
    assert.equal(ns.anomaly, false);
  });
  it("a healthy metric is not anomalous", () => {
    const [k] = computeKpis(ROWS.slice(0, 3), [{ field: revenue, label: "Revenue", floor: 100000n, better: "higher", alertBp: 5000n }], "day");
    assert.equal(k?.anomaly, false);
    assert.equal(k?.trend, "improving");
    assert.equal(k?.floorStatus, "meets");
  });
  it("rejects non-integer metric values", () => {
    assert.throws(() => computeKpis([row("x", { day: "2026-01-01", wait: 1.5 })], [{ field: wait, label: "w", floor: null, better: "lower", alertBp: 0n }], "day"), TypeError);
  });
});

describe("kpi-telemetry-strip: sparkline geometry", () => {
  it("uses integer coordinates spanning the box, floor included in the range", () => {
    const sp = sparkline([0n, 10n, 5n], null, 100, 20, 0);
    assert.equal(sp.path, "M0 20 L50 0 L100 10");
    assert.deepEqual(sp.last, { x: 100, y: 10 });
    const withFloor = sparkline([10n, 10n], 0n, 100, 20, 0);
    assert.equal(withFloor.floorY, 20);
    assert.match(withFloor.path, /^M0 0 L100 0$/);
  });
  it("handles flat, single and empty series", () => {
    assert.equal(sparkline([7n, 7n, 7n], null, 60, 20, 0).path, "M0 10 L30 10 L60 10");
    assert.equal(sparkline([7n], null, 60, 20, 0).path, "M30 10");
    assert.equal(sparkline([], null).path, "");
  });
  it("stays exact for values far beyond 2^53", () => {
    const big = 10n ** 30n;
    assert.equal(sparkline([big, big + 1n], null, 10, 10, 0).path, "M0 10 L10 0");
  });
});

describe("kpi-telemetry-strip: HTML", () => {
  it("renders tiles with SVG sparklines, delta badges and anomaly alerts", () => {
    const html = renderKpiStrip(organInput({ rows: ROWS, metrics: METRICS, bind: { date: day } }));
    assert.match(html, /data-organ="kpi-telemetry-strip"/);
    assert.match(html, /<svg class="ui-spark"[^>]*role="img"/);
    assert.match(html, /data-kpi="revenue" data-anomaly="true" data-floor-status="breach"/);
    assert.match(html, /\$3,000\.00/);
    assert.match(html, /-40\.00%/);
    assert.match(html, /25 min/);
    assert.match(html, /6\.00%/);
    assert.match(html, /role="alert"[^>]*>2 to look at</);
    assert.match(html, /grid-template-columns: repeat\(auto-fit|ui-kpi-grid/);
  });
});
