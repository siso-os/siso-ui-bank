// record-table HTML: a real <table> grid with sortable headers, roving focus, edit affordances and a 390px card stack
// (headers become visible, wrapping sort chips at 390px so sorting stays reachable and focus stays visible).
import { plainCell } from "../../contract/index.ts";
import { actionBar, actionStates, attrs, cellOf, esc, fieldDataAttrs, show } from "../shared.core.ts";
import type { OrganInput } from "../shared.core.ts";

export function renderRecordTable(input: OrganInput): string {
  const id = input.screenId;
  const editWrites = input.actions.filter((a) => a.kind === "write");
  const canEdit = actionStates(editWrites, input.grants).some((s) => s.enabled);
  const editable = canEdit ? input.editable : [];
  const head = input.columns.map((f) => `<th scope="col" ${attrs({ "aria-sort": "none", "data-key": f.key, "data-kind": f.kind })}><button type="button" class="ui-th-btn" ${attrs({ "data-sort": f.key, "data-testid": `${id}-sort-${f.key}` })}>${esc(f.label)}<span class="ui-sort-ind" aria-hidden="true"></span></button></th>`).join("");
  const body = input.rows.map((row, r) => {
    const cells = input.columns.map((f, c) => {
      const v = cellOf(row, f.key);
      const sortValue = v === null ? "" : typeof v === "bigint" ? v.toString() : String(v);
      const num = f.kind === "money_minor" || f.kind === "int";
      return `<td ${attrs({
        ...fieldDataAttrs(f),
        "data-col": c,
        "data-sort-value": sortValue,
        "data-plain": plainCell(f, v),
        "data-editable": editable.includes(f.key) ? "true" : null,
        class: num ? "ui-num ui-cell-num" : null,
        tabindex: r === 0 && c === 0 ? 0 : -1,
      })}>${show(f, row)}</td>`;
    }).join("");
    return `<tr ${attrs({ "data-row-id": row.id, "data-testid": `${id}-row-${row.id}` })}>${cells}</tr>`;
  }).join("");
  const filterable = input.columns.filter((f) => f.kind === "enum");
  const filters = filterable.map((f) => `<label class="ui-label ui-filter">${esc(f.label)}<select class="ui-select" ${attrs({ "data-filter": f.key, "data-testid": `${id}-filter-${f.key}` })}><option value="">All</option>${f.values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("")}</select></label>`).join("");
  return `<section class="ui-card ui-table-organ" ${attrs({ "data-organ": "record-table", "data-testid": `organ-record-table`, "aria-labelledby": `${id}-title` })}>
<div class="ui-toolbar">
<h2 id="${esc(id)}-title">${esc(input.entityLabel)}</h2>
<div class="ui-row">
<label class="ui-label ui-search"><span class="ui-sr">Search ${esc(input.entityLabel)}</span><input type="search" class="ui-input" placeholder="Search" ${attrs({ "data-search": "true", "data-testid": `${id}-search`, "aria-controls": `${id}-grid` })}></label>
${filters}
<button type="button" class="ui-btn" ${attrs({ "data-export": "csv", "data-filename": `${id}.csv`, "data-testid": `${id}-export` })}>Export CSV</button>
</div>
</div>
${actionBar(actionStates(input.actions.filter((a) => a.kind === "read"), input.grants), id)}
<div class="ui-table-wrap">
<table class="ui-table" role="grid" ${attrs({ id: `${id}-grid`, "aria-labelledby": `${id}-title`, "aria-rowcount": input.rows.length, "data-entity": input.entityLabel })}>
<thead><tr>${head}</tr></thead>
<tbody>${body}</tbody>
</table>
<p class="ui-state" data-empty hidden>No ${esc(input.entityLabel.toLowerCase())} match this search.</p>
</div>
<p class="ui-hint">Arrow keys move between cells. ${editable.length > 0 ? "Enter edits a highlighted cell; Enter saves, Escape cancels. " : ""}Shift-click a header to sort by more than one column.</p>
<div class="ui-live" role="status" aria-live="polite" data-live data-testid="${esc(id)}-live"></div>
<ol class="ui-outbox" data-outbox aria-label="Pending saves"></ol>
</section>`;
}

export const RECORD_TABLE_CSS = `.ui-table-wrap { overflow-x: auto; margin-top: var(--ui-space-3); }
.ui-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--ui-step-0); }
.ui-table th { position: sticky; top: 0; background: var(--ui-raised); text-align: left; border-bottom: 1px solid var(--ui-line-strong); padding: 0; white-space: normal; overflow-wrap: normal; vertical-align: bottom; }
.ui-th-btn { all: unset; box-sizing: border-box; display: flex; gap: var(--ui-space-1); align-items: center; width: 100%; min-height: var(--ui-row); padding: 0 var(--ui-space-2); cursor: pointer; font-weight: 700; font-size: var(--ui-step-n1); text-transform: var(--ui-label-case); letter-spacing: 0.05em; }
.ui-th-btn:focus-visible { outline: 3px solid var(--ui-focus); outline-offset: -3px; }
th[aria-sort="ascending"] .ui-sort-ind::after { content: "▲"; } th[aria-sort="descending"] .ui-sort-ind::after { content: "▼"; }
.ui-sort-ind { color: var(--ui-accent); font-size: 0.7em; }
.ui-table td { height: var(--ui-row); padding: 0 var(--ui-space-2); border-bottom: 1px solid var(--ui-line); }
.ui-table td.ui-cell-num { text-align: right; }
.ui-table td:focus { outline: 3px solid var(--ui-focus); outline-offset: -3px; background: var(--ui-accent-soft); }
.ui-table td[data-editable="true"] { cursor: text; text-decoration: underline dotted var(--ui-line-strong); text-underline-offset: 4px; }
.ui-table td .ui-input { min-height: calc(var(--ui-row) - 8px); }
.ui-table tbody tr:hover td { background: var(--ui-raised); }
.ui-table tr.ui-saved td { box-shadow: inset 3px 0 0 var(--ui-positive); }
.ui-outbox { margin: 0; padding-left: var(--ui-space-4); color: var(--ui-muted); font-size: var(--ui-step-n1); font-family: var(--ui-font-mono); }
@media (max-width: 820px) {
  .ui-table, .ui-table thead, .ui-table tbody, .ui-table tbody tr, .ui-table td { display: block; width: 100%; }
  .ui-table thead tr { display: flex; flex-wrap: wrap; gap: var(--ui-space-1); margin-bottom: var(--ui-space-3); }
  .ui-table th { position: static; display: block; border: 1px solid var(--ui-line-strong); border-radius: var(--ui-radius-chip); white-space: normal; }
  .ui-th-btn { width: auto; min-height: var(--ui-control); padding: 0 var(--ui-space-3); }
  .ui-table tbody tr { margin-bottom: var(--ui-space-3); border: var(--ui-card-border); border-radius: var(--ui-radius-card); background: var(--ui-raised); padding: var(--ui-space-2) 0; }
  .ui-table td { display: flex; justify-content: space-between; gap: var(--ui-space-3); height: auto; min-height: var(--ui-control); align-items: center; border-bottom: 0; padding: 0 var(--ui-space-3); }
  .ui-table td.ui-cell-num { text-align: right; }
  .ui-table td::before { content: attr(data-label); font-size: var(--ui-step-n1); color: var(--ui-muted); font-weight: 700; text-transform: var(--ui-label-case); font-family: var(--ui-font-body); }
  .ui-search, .ui-filter { width: 100%; }
}
`;
