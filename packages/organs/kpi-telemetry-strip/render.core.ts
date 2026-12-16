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
    const svg = `<svg class="ui-spark" viewBox="0 0 ${sp.width} ${sp.height}" width="${sp.width}" height="${sp.height}" role="img" aria-label="${esc(`${k.label} trend over ${k.series.length} periods`)}" focusable="false">${sp.floorY === null ? "" : `<line x1="0" x2="${sp.width}" y1="${sp.floorY}" y2="${sp.floorY}" class="ui-spark-floor"/>`}<path d="${sp.path}" class="ui-spark-line"/>${sp.last === null ? "" : `<circle cx="${sp.last.x}" cy="${sp.last.y}" r="2.5" class="ui-spark-dot"/>`}</svg>`;
    return `<li class="ui-kpi" ${attrs({ "data-kpi": k.key, "data-anomaly": k.anomaly ? "true" : "false", "data-floor-status": k.floorStatus, "data-testid": `${id}-kpi-${k.key}` })}>
<p class="ui-eyebrow">${esc(k.label)}</p>
<p class="ui-kpi-value ui-num" data-measured="${k.measured === null ? "" : k.measured.toString()}">${k.measured === null ? "—" : fmt(k.field, k.measured)}</p>
<p class="ui-row"><span class="ui-badge ui-tone-${tone}" data-delta-bp="${k.deltaBp === null ? "" : k.deltaBp.toString()}"><span aria-hidden="true">${k.trend === "improving" ? "▲" : k.trend === "worsening" ? "▼" : "■"}</span> ${esc(deltaText)}</span>${k.floor === null ? "" : `<span class="ui-hint">floor ${fmt(k.field, k.floor)}</span>`}</p>
${svg}
${k.anomaly ? `<p class="ui-kpi-alert ui-tone-negative" data-alert><strong>Anomaly:</strong> ${k.floorStatus === "breach" ? "past floor" : "unusual swing"}</p>` : ""}
</li>`;
  }).join("");
  return `<section class="ui-card ui-kpis" ${attrs({ "data-organ": "kpi-telemetry-strip", "data-testid": "organ-kpi-telemetry-strip", "aria-labelledby": `${id}-title` })}>
<div class="ui-toolbar"><h2 id="${esc(id)}-title">${esc(input.entityLabel)}</h2>${anomalies > 0 ? `<p class="ui-badge ui-tone-negative" role="alert" data-testid="${esc(id)}-anomalies">${anomalies} anomal${anomalies === 1 ? "y" : "ies"}</p>` : `<p class="ui-badge ui-tone-positive">All within range</p>`}</div>
<ul class="ui-kpi-grid" role="list">${tiles}</ul>
</section>`;
}

export const KPI_CSS = `.ui-kpi-grid { list-style: none; margin: var(--ui-space-3) 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: var(--ui-space-3); }
.ui-kpi { background: var(--ui-raised); border: var(--ui-card-border); border-radius: var(--ui-radius-inner); padding: var(--ui-space-3); display: grid; gap: var(--ui-space-1); }
.ui-kpi[data-anomaly="true"] { box-shadow: inset 0 3px 0 var(--ui-negative); }
.ui-kpi-value { font-size: var(--ui-step-3); font-weight: 800; font-family: var(--ui-font-display); letter-spacing: var(--ui-tracking); }
.ui-spark { width: 100%; height: auto; max-height: 40px; overflow: visible; }
.ui-spark-line { fill: none; stroke: var(--ui-accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ui-spark-floor { stroke: var(--ui-muted); stroke-width: 1; stroke-dasharray: 3 3; }
.ui-spark-dot { fill: var(--ui-accent); }
.ui-kpi-alert { font-size: var(--ui-step-n1); }
`;
