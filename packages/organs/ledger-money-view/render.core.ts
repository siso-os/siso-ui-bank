// ledger-money-view HTML: summary strip, period rollup, status pills, entries with sealed-receipt badges and
// the reconciliation delta. Every amount carries its exact minor units in data-minor, so a host never re-parses formatted text.
import { formatMinor, minorDigits, titleCase } from "../../contract/index.ts";
import type { MinorUnits } from "../../contract/index.ts";
import { actionBar, actionStates, attrs, esc, show } from "../shared.core.ts";
import type { OrganInput } from "../shared.core.ts";
import { amountOf, createLedger, currencyOf, isSealed, reconcile, rollup, statusCounts, totals, visibleEntries } from "./ledger.core.ts";
import type { LedgerBinding, LedgerState } from "./ledger.core.ts";

export function ledgerBinding(input: OrganInput): LedgerBinding {
  const amount = input.bind["amount"], status = input.bind["status"], date = input.bind["date"];
  if (amount === undefined || status === undefined || date === undefined) throw new TypeError("ledger needs amount, status and date bindings");
  return { amount, status, date, txn: input.bind["txn"] ?? null, receipt: input.bind["receipt"] ?? null };
}

const tone = (m: bigint): string => (m > 0n ? "positive" : m < 0n ? "negative" : "muted");

export function renderLedger(input: OrganInput): string {
  const id = input.screenId;
  const s: LedgerState = createLedger(ledgerBinding(input), input.rows);
  const cur = currencyOf(s);
  const money = (m: MinorUnits, extra = ""): string => `<span class="ui-num ${extra}" data-minor="${m.toString()}">${esc(formatMinor(m, cur))}</span>`;
  const t = totals(s);
  const rec = reconcile(s);
  const strip = `<dl class="ui-ledger-strip" data-strip>
<div><dt>Inflow</dt><dd data-total="inflow">${money(t.inflow, "ui-tone-positive")}</dd></div>
<div><dt>Outflow</dt><dd data-total="outflow">${money(t.outflow, "ui-tone-negative")}</dd></div>
<div><dt>Net</dt><dd data-total="net">${money(t.net, `ui-tone-${tone(t.net)}`)}</dd></div>
<div><dt>Entries</dt><dd data-total="count"><span class="ui-num">${t.count}</span></dd></div>
</dl>`;
  const pills = statusCounts(s).map(({ status, count }) => `<button type="button" class="ui-pill" ${attrs({ "aria-pressed": "false", "data-status-pill": status, "data-testid": `${id}-status-${status}` })}>${esc(titleCase(status))} <span class="ui-num">${count}</span></button>`).join("");
  const periods = (["day", "month", "year"] as const).map((p) => `<button type="button" class="ui-pill" ${attrs({ "aria-pressed": p === s.period ? "true" : "false", "data-period": p })}>${titleCase(p)}</button>`).join("");
  const rollRows = rollup(s).map((r) => `<tr><th scope="row">${esc(r.period)}</th><td>${money(r.inflow)}</td><td>${money(r.outflow)}</td><td>${money(r.net, `ui-tone-${tone(r.net)}`)}</td><td class="ui-num">${r.count}</td></tr>`).join("");
  const cols = input.columns;
  const entries = visibleEntries(s).map((r) => {
    const a = amountOf(s, r);
    const sealed = isSealed(s, r);
    const receiptKey = s.bind.receipt?.key ?? "";
    const cells = cols.map((f) => {
      if (f.key === s.bind.amount.key) return `<td data-label="${esc(f.label)}" class="ui-cell-num">${money(a, `ui-tone-${tone(a)}`)}</td>`;
      if (f.key === s.bind.status.key) return `<td data-label="${esc(f.label)}"><span class="ui-badge ui-tone-muted">${show(f, r)}</span></td>`;
      if (f.key === receiptKey) return `<td data-label="${esc(f.label)}">${sealed ? `<span class="ui-badge ui-tone-positive" data-testid="${esc(id)}-sealed-${esc(r.id)}" title="Immutable receipt"><span aria-hidden="true">🔒</span> ${show(f, r)}</span>` : `<span class="ui-tone-muted">Unsealed</span>`}</td>`;
      return `<td data-label="${esc(f.label)}">${show(f, r)}</td>`;
    }).join("");
    return `<tr ${attrs({ "data-row-id": r.id, "data-status": String(r.values[s.bind.status.key] ?? ""), "data-date": String(r.values[s.bind.date.key] ?? ""), "data-minor": a.toString(), "data-sealed": sealed ? "true" : null, "data-testid": `${id}-entry-${r.id}` })}>${cells}</tr>`;
  }).join("");
  const recon = s.bind.txn === null
    ? ""
    : `<div class="ui-recon ${rec.balanced ? "ui-tone-positive" : "ui-tone-negative"}" role="status" data-recon data-balanced="${rec.balanced ? "true" : "false"}" data-testid="${esc(id)}-recon">
<strong>${rec.balanced ? "Balanced" : "Out of balance"}</strong> · delta ${money(rec.delta)}${rec.unbalanced.length > 0 ? ` · ${rec.unbalanced.map((u) => `${esc(u.txn)} ${esc(formatMinor(u.delta, cur))}`).join(", ")}` : ""}
</div>`;
  return `<section class="ui-card ui-ledger" ${attrs({ "data-organ": "ledger-money-view", "data-testid": "organ-ledger-money-view", "data-currency": cur, "data-digits": minorDigits(cur), "aria-labelledby": `${id}-title` })}>
<div class="ui-toolbar"><h2 id="${esc(id)}-title">${esc(input.entityLabel)}</h2><div class="ui-row" role="group" aria-label="Rollup period">${periods}</div></div>
${strip}
${recon}
<div class="ui-row" role="group" aria-label="Filter by status">${pills}<button type="button" class="ui-pill" data-status-clear>All</button></div>
${actionBar(actionStates(input.actions, input.grants), id)}
<div class="ui-ledger-grid">
<div class="ui-table-wrap"><table class="ui-table ui-rollup" data-rollup><caption class="ui-eyebrow">Rollup</caption><thead><tr><th scope="col">Period</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Net</th><th scope="col">#</th></tr></thead><tbody>${rollRows}</tbody></table></div>
<div class="ui-table-wrap"><table class="ui-table ui-entries" data-entries><caption class="ui-eyebrow">Entries</caption><thead><tr>${cols.map((f) => `<th scope="col">${esc(f.label)}</th>`).join("")}</tr></thead><tbody>${entries}</tbody></table></div>
</div>
<div class="ui-live" role="status" aria-live="polite" data-live></div>
</section>`;
}

export const LEDGER_CSS = `.ui-ledger-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--ui-space-3); margin: var(--ui-space-4) 0; }
.ui-ledger-strip > div { background: var(--ui-raised); border-radius: var(--ui-radius-card); padding: var(--ui-space-3); }
.ui-ledger-strip dt { font-size: var(--ui-step-n1); color: var(--ui-muted); text-transform: var(--ui-label-case); letter-spacing: 0.06em; }
.ui-ledger-strip dd { font-size: var(--ui-step-2); font-weight: 700; }
.ui-recon { padding: var(--ui-space-2) var(--ui-space-3); border: 1px solid currentColor; border-radius: var(--ui-radius-control); margin-bottom: var(--ui-space-3); }
.ui-ledger-grid { display: grid; grid-template-columns: minmax(240px, 1fr) 3fr; gap: var(--ui-space-4); margin-top: var(--ui-space-3); align-items: start; }
.ui-ledger-grid > * { min-width: 0; }
.ui-ledger .ui-table-wrap { overflow-x: auto; margin-top: 0; }
.ui-ledger .ui-table caption { text-align: left; padding-bottom: var(--ui-space-2); }
.ui-ledger .ui-table th { padding: var(--ui-space-2) var(--ui-space-3); font-size: var(--ui-step-n1); }
.ui-ledger .ui-table td { text-align: left; }
.ui-ledger .ui-rollup td, .ui-ledger td.ui-cell-num { text-align: right; }
@media (max-width: 900px) { .ui-ledger-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) {
  .ui-entries thead { display: block; position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .ui-entries, .ui-entries tbody, .ui-entries tr, .ui-entries td { display: block; width: 100%; }
  .ui-entries tr { border: var(--ui-card-border); border-radius: var(--ui-radius-card); background: var(--ui-raised); margin-bottom: var(--ui-space-3); padding: var(--ui-space-2) 0; }
  .ui-entries td { display: flex; justify-content: space-between; gap: var(--ui-space-3); height: auto; border: 0; padding: var(--ui-space-1) var(--ui-space-3); }
  .ui-entries td::before { content: attr(data-label); color: var(--ui-muted); font-size: var(--ui-step-n1); font-weight: 700; }
}
`;
