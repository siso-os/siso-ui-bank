// kpi-telemetry-strip HTML: an auto-fit band of metric tiles with floor-vs-measured, delta badge,
// inline pure-SVG sparkline and an anomaly alert (role="alert" only when a tile is anomalous).
import { formatBasisPoints, formatCell } from "../../contract/index.ts";
import type { FieldDef } from "../../contract/index.ts";
import { attrs, esc } from "../shared.core.ts";
import type { OrganInput } from "../shared.core.ts";
import { computeKpis, sparkline } from "./kpi.core.ts";

const fmt = (f: FieldDef, v: bigint): string => esc(formatCell(f, f.kind === "money_minor" ? v : Number(v)));

export function renderKpiStrip(input: OrganInput): string {
  const id = input.screenId;
  const date = input.bind["date"];
  if (date === undefined) throw new TypeError("kpi-telemetry-strip needs a date binding");
  const kpis = computeKpis(input.rows, input.metrics, date.key);
  const anomalies = kpis.filter((k) => k.anomaly).length;
  const tiles = kpis.map((k) => {
    const sp = sparkline(k.series, k.floor);
    const deltaText = k.deltaBp === null ? "—" : formatBasisPoints(k.deltaBp, true);
    const tone = k.trend === "improving" ? "positive" : k.trend === "worsening" ? "negative" : "muted";
    const svg = `<svg class="ui-spark" viewBox="0 0 ${sp.width} ${sp.height}" width="${sp.width}" height="${sp.height}" preserveAspectRatio="none" role="img" aria-label="${esc(`${k.label} trend over ${k.series.length} periods`)}" focusable="false">${sp.floorY === null ? "" : `<line x1="0" x2="${sp.width}" y1="${sp.floorY}" y2="${sp.floorY}" class="ui-spark-floor"/>`}${sp.last === null ? "" : `<path d="${sp.path} L${sp.last.x} ${sp.height} L${/^M\s*([\d.]+)/.exec(sp.path)?.[1] ?? "0"} ${sp.height} Z" class="ui-spark-area"/>`}<path d="${sp.path}" class="ui-spark-line"/></svg>`;
    return `<li class="ui-kpi" ${attrs({ "data-kpi": k.key, "data-anomaly": k.anomaly ? "true" : "false", "data-floor-status": k.floorStatus, "data-testid": `${id}-kpi-${k.key}` })}>
<p class="ui-kpi-label">${esc(k.label)}</p>
<p class="ui-kpi-value ui-num" data-measured="${k.measured === null ? "" : k.measured.toString()}">${k.measured === null ? "—" : fmt(k.field, k.measured)}</p>
<p class="ui-row"><span class="ui-chip ui-chip--${tone} ui-chip--plain" data-delta-bp="${k.deltaBp === null ? "" : k.deltaBp.toString()}"><span aria-hidden="true">${k.trend === "improving" ? "▲" : k.trend === "worsening" ? "▼" : "■"}</span> ${esc(deltaText)}</span>${k.floor === null ? "" : `<span class="ui-hint">${k.better === "higher" ? "aim for" : "keep under"} ${fmt(k.field, k.floor)}</span>`}</p>
${svg}
${k.anomaly ? `<p class="ui-kpi-alert ui-tone-negative" data-alert>${k.floorStatus === "breach" ? (k.better === "higher" ? "Below the floor" : "Over the limit") : "An unusual swing"}</p>` : ""}
</li>`;
  }).join("");
  return `<section class="ui-card ui-kpis" ${attrs({ "data-organ": "kpi-telemetry-strip", "data-testid": "organ-kpi-telemetry-strip", "aria-labelledby": `${id}-title` })}>
<div class="ui-toolbar"><h2 id="${esc(id)}-title">${esc(input.entityLabel)}</h2>${anomalies > 0 ? `<p class="ui-chip ui-chip--negative" role="alert" data-testid="${esc(id)}-anomalies">${anomalies} to look at</p>` : `<p class="ui-chip ui-chip--positive">All within range</p>`}</div>
<ul class="ui-kpi-grid" role="list">${tiles}</ul>
</section>`;
}

export const KPI_CSS = `.ui-kpi-grid { list-style: none; margin: var(--ui-space-3) 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--ui-space-3); }
/* Four figures sit two by two until all four fit on one line. */
@media (max-width: 1320px) { .ui-kpi-grid:has(> :nth-child(4):last-child) { grid-template-columns: repeat(auto-fit, minmax(max(240px, 36%), 1fr)); } }
.ui-kpi { background: var(--ui-surface); border: 1px solid var(--ui-line); border-radius: var(--ui-radius-card); padding: var(--ui-space-4); display: grid; gap: var(--ui-space-1); align-content: start; overflow: hidden; }
.ui-kpi-label { color: var(--ui-muted); }
.ui-kpi-value { font-size: var(--ui-step-3); font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; }
.ui-spark { width: calc(100% + 2 * var(--ui-space-4)); height: 64px; margin: var(--ui-space-2) calc(-1 * var(--ui-space-4)) 0; overflow: visible; }
.ui-spark-line { fill: none; stroke: var(--ui-accent); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.ui-spark-area { fill: var(--ui-accent); opacity: 0.1; }
.ui-spark-floor { stroke: var(--ui-line-strong); stroke-width: 1; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
.ui-kpi-alert { font-size: var(--ui-step-n1); font-weight: 500; }
`;
