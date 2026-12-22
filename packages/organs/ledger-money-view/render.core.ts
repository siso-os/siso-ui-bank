// ledger-money-view HTML: summary strip, period rollup, status pills, entries with sealed-receipt badges and
// the reconciliation delta. Every amount carries its exact minor units in data-minor, so a host never re-parses formatted text.
import { formatMinor, formatPeriod, minorDigits, titleCase } from "../../contract/index.ts";
import type { MinorUnits } from "../../contract/index.ts";
import { actionBar, actionStates, attrs, cell, esc, show } from "../shared.core.ts";
import type { OrganInput } from "../shared.core.ts";
import { amountOf, createLedger, currencyOf, isSealed, reconcile, rollup, statusCounts, totals, visibleEntries } from "./ledger.core.ts";
import type { LedgerBinding, LedgerState } from "./ledger.core.ts";

const LOCK = `<svg class="ui-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;

export function ledgerBinding(input: OrganInput): LedgerBinding {
  const amount = input.bind["amount"], status = input.bind["status"], date = input.bind["date"];
  if (amount === undefined || status === undefined || date === undefined) throw new TypeError("ledger needs amount, status and date bindings");
  return { amount, status, date, txn: input.bind["txn"] ?? null, receipt: input.bind["receipt"] ?? null };
}

/** Money in is marked; money out is ordinary, so it stays in ink. */
const entryTone = (m: bigint): string => (m > 0n ? "ui-tone-positive" : "");
const tone = (m: bigint): string => (m > 0n ? "positive" : m < 0n ? "negative" : "muted");

export function renderLedger(input: OrganInput): string {
  const id = input.screenId;
  const s: LedgerState = createLedger(ledgerBinding(input), input.rows);
  const cur = currencyOf(s);
  const money = (m: MinorUnits, extra = ""): string => `<span class="ui-num ${extra}" data-minor="${m.toString()}">${esc(formatMinor(m, cur))}</span>`;
  const t = totals(s);
  const rec = reconcile(s);
  const strip = `<dl class="ui-ledger-strip" data-strip>
<div><dt>Inflow</dt><dd data-total="inflow">${money(t.inflow)}</dd></div>
<div><dt>Outflow</dt><dd data-total="outflow">${money(t.outflow)}</dd></div>
<div><dt>Net</dt><dd data-total="net">${money(t.net, `ui-tone-${tone(t.net)}`)}</dd></div>
<div><dt>Entries</dt><dd data-total="count"><span class="ui-num">${t.count}</span></dd></div>
</dl>`;
  const pills = statusCounts(s).map(({ status, count }) => `<button type="button" class="ui-pill" ${attrs({ "aria-pressed": "false", "data-status-pill": status, "data-testid": `${id}-status-${status}` })}>${esc(titleCase(status))} <span class="ui-num">${count}</span></button>`).join("");
  const periods = (["day", "month", "year"] as const).map((p) => `<button type="button" class="ui-pill" ${attrs({ "aria-pressed": p === s.period ? "true" : "false", "data-period": p })}>${titleCase(p)}</button>`).join("");
  const rollRows = rollup(s).map((r) => `<tr><th scope="row">${esc(formatPeriod(r.period))}</th><td>${money(r.inflow)}</td><td>${money(r.outflow)}</td><td>${money(r.net, `ui-tone-${tone(r.net)}`)}</td><td class="ui-num">${r.count}</td></tr>`).join("");
  const cols = input.columns;
  const entries = visibleEntries(s).map((r) => {
    const a = amountOf(s, r);
    const sealed = isSealed(s, r);
    const receiptKey = s.bind.receipt?.key ?? "";
    const cells = cols.map((f) => {
      if (f.key === s.bind.amount.key) return `<td data-label="${esc(f.label)}" class="ui-cell-num">${money(a, entryTone(a))}</td>`;
      if (f.key === s.bind.status.key) return `<td data-label="${esc(f.label)}">${cell(f, r)}</td>`;
      if (f.key === receiptKey) return `<td data-label="${esc(f.label)}">${sealed ? `<span class="ui-sealed" data-testid="${esc(id)}-sealed-${esc(r.id)}" title="Sealed: this receipt cannot be changed">${LOCK}${show(f, r)}</span>` : `<span class="ui-tone-muted">Not sealed</span>`}</td>`;
      return `<td data-label="${esc(f.label)}">${show(f, r)}</td>`;
    }).join("");
    return `<tr ${attrs({ "data-row-id": r.id, "data-status": String(r.values[s.bind.status.key] ?? ""), "data-date": String(r.values[s.bind.date.key] ?? ""), "data-minor": a.toString(), "data-sealed": sealed ? "true" : null, "data-testid": `${id}-entry-${r.id}` })}>${cells}</tr>`;
  }).join("");
  const recon = s.bind.txn === null
    ? ""
    : `<div class="ui-recon ui-recon--${rec.balanced ? "positive" : "negative"}" role="status" data-recon data-balanced="${rec.balanced ? "true" : "false"}" data-testid="${esc(id)}-recon">
<strong>${rec.balanced ? "Balanced" : "Out of balance"}</strong>${rec.balanced ? "" : ` by ${money(rec.delta)}`}${rec.unbalanced.length > 0 ? `<span class="ui-recon-from">From ${rec.unbalanced.map((u) => `${esc(u.txn)} (${esc(formatMinor(u.delta, cur))})`).join(", ")}</span>` : ""}
</div>`;
  return `<section class="ui-card ui-ledger" ${attrs({ "data-organ": "ledger-money-view", "data-testid": "organ-ledger-money-view", "data-currency": cur, "data-digits": minorDigits(cur), "aria-labelledby": `${id}-title` })}>
<h2 id="${esc(id)}-title">${esc(input.entityLabel)}</h2>
${strip}
${recon}
<div class="ui-ledger-grid">
<div><div class="ui-band"><h3>By period</h3><div class="ui-seg" role="group" aria-label="Rollup period">${periods}</div></div>
<div class="ui-table-wrap"><table class="ui-table ui-rollup" data-rollup><caption class="ui-sr">By period</caption><thead><tr><th scope="col">Period</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Net</th><th scope="col">Entries</th></tr></thead><tbody>${rollRows}</tbody></table></div></div>
<div><div class="ui-band"><h3>Entries</h3><div class="ui-row"><div class="ui-row" role="group" aria-label="Filter by status">${pills}<button type="button" class="ui-pill" data-status-clear>All</button></div>${actionBar(actionStates(input.actions, input.grants), id)}</div></div>
<div class="ui-table-wrap"><table class="ui-table ui-entries" data-entries><caption class="ui-sr">Entries</caption><thead><tr>${cols.map((f) => `<th scope="col"${f.key === s.bind.amount.key ? ` class="ui-cell-num"` : ""}>${esc(f.label)}</th>`).join("")}</tr></thead><tbody>${entries}</tbody></table></div></div>
</div>
<div class="ui-live" role="status" aria-live="polite" data-live></div>
</section>`;
}

export const LEDGER_CSS = `.ui-ledger-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: var(--ui-space-4) 0; border: 1px solid var(--ui-line); border-radius: var(--ui-radius-card); overflow: hidden; }
.ui-ledger-strip > div { padding: var(--ui-space-3) var(--ui-space-4); border-left: 1px solid var(--ui-line); margin-left: -1px; }
.ui-ledger-strip dt { font-size: var(--ui-step-n1); color: var(--ui-muted); }
.ui-ledger-strip dd { font-size: var(--ui-step-2); font-weight: 600; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.ui-ledger-strip dd .ui-num { white-space: normal; }
.ui-recon { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--ui-space-1); padding: var(--ui-space-2) var(--ui-space-3); border-radius: min(var(--ui-radius-control), 12px); margin-bottom: var(--ui-space-4); }
.ui-recon--positive { background: var(--ui-positive-soft); color: var(--ui-positive); }
.ui-recon--negative { background: var(--ui-negative-soft); color: var(--ui-negative); }
.ui-recon-from { margin-left: auto; }
.ui-ledger-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ui-space-6); margin-top: var(--ui-space-5); }
.ui-ledger-grid > * { min-width: 0; }
.ui-ledger .ui-table-wrap { margin-top: 0; }
.ui-ledger .ui-table tbody th { color: var(--ui-ink); font-size: var(--ui-step-0); position: static; }
.ui-ledger .ui-rollup thead th + th, .ui-ledger .ui-rollup td, .ui-ledger .ui-table th.ui-cell-num, .ui-ledger td.ui-cell-num { text-align: right; }
.ui-sealed { display: inline-flex; align-items: center; gap: var(--ui-space-1); color: var(--ui-muted); white-space: nowrap; }
@media (max-width: 640px) {
  .ui-ledger-strip { grid-template-columns: 1fr 1fr; }
  .ui-ledger-strip > div { margin-top: -1px; border-top: 1px solid var(--ui-line); padding: var(--ui-space-3); }
  .ui-ledger-strip dd { font-size: var(--ui-step-1); }
  .ui-recon-from { margin-left: 0; flex-basis: 100%; }
  .ui-rollup th, .ui-rollup td { padding: 0 var(--ui-space-2); }
  .ui-rollup th:first-child { padding-left: 0; }
  .ui-rollup th:last-child, .ui-rollup td:last-child { display: none; }
  .ui-entries thead { display: block; position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .ui-entries, .ui-entries tbody, .ui-entries tr, .ui-entries td { display: block; width: 100%; }
  .ui-entries tr { border-top: 1px solid var(--ui-line); padding: var(--ui-space-2) 0; }
  .ui-entries td { display: flex; max-width: none; justify-content: space-between; gap: var(--ui-space-3); height: auto; border: 0; padding: var(--ui-space-1) 0; }
  .ui-entries td::before { content: attr(data-label); color: var(--ui-muted); font-size: var(--ui-step-n1); }
}
`;
