// Kit emitter: the same validated screen as emit-react, but the organ renders with SISO's real UI kit (`@siso/ui`)
// instead of the Bank's own `ui-*` markup. Atoms (Card, Badge, Button, ToggleButton, SearchField, Select, Input, Text)
// come from `@siso/ui/atoms`; colour, radius and type come from `@siso/ui/tokens` CSS variables (`--siso-*`); the
// organ's behaviour is still its pure core from `@siso/ui-bank/organs`. Output is byte-stable, sealed on line 1, and
// has no `any`, no `!` and no effects. Organs without a kit mapping fail closed with KitTargetError (log a gap).
import type { FieldDef } from "../contract/index.ts";
import { stampModule } from "../shared/index.ts";
import type { Edg } from "./schema.core.ts";
import { validateScreen } from "./validate.core.ts";
import type { ResolvedScreen } from "./validate.core.ts";
import { pascal } from "./emit-react.core.ts";

/** Organs the kit target can render today. Everything else is a gap (ui_bank_log_gap), never a silent fallback. */
export const KIT_ORGANS = ["record-table"] as const;

export class KitTargetError extends Error {
  override readonly name = "KitTargetError";
}

const lit = (v: string): string => JSON.stringify(v);
const camel = (id: string): string => { const p = pascal(id); return p.charAt(0).toLowerCase() + p.slice(1); };

function fieldLiteral(f: FieldDef): string {
  const o: string[] = [`label: ${lit(f.label)}`];
  if (f.required) o.push("required: true");
  if (f.currency !== null) o.push(`currency: parseCurrency(${lit(f.currency)})`);
  if (f.values.length > 0) o.push(`values: ${JSON.stringify(f.values)}`);
  if (f.ref !== null) o.push(`ref: ${lit(f.ref)}`);
  if (f.unit !== "count") o.push(`unit: ${lit(f.unit)}`);
  if (f.format !== "text") o.push(`format: ${lit(f.format)}`);
  if (f.min !== null) o.push(`min: ${f.min.toString()}n`);
  if (f.max !== null) o.push(`max: ${f.max.toString()}n`);
  if (f.maxLength !== null) o.push(`maxLength: ${f.maxLength}`);
  return `defineField(${lit(f.key)}, ${lit(f.kind)}, { ${o.join(", ")} })`;
}

function tsType(f: FieldDef): string {
  const base = f.kind === "int" ? "number" : f.kind === "money_minor" ? "bigint" : f.kind === "boolean" ? "boolean" : f.kind === "enum" ? f.values.map(lit).join(" | ") : "string";
  return f.required ? base : `${base} | null`;
}

function columnRef(s: ResolvedScreen, f: FieldDef): string {
  const base = s.entity.fields.find((e) => e.key === f.key);
  return base === undefined || base.label === f.label ? `F[${lit(f.key)}]` : `{ ...F[${lit(f.key)}], label: ${lit(f.label)} }`;
}

/** Layout the atoms do not ship (a data grid): every colour, radius and font is a `--siso-*` token with a fallback. */
export const KIT_CSS = [
  ".uib-kit{display:grid;gap:0;min-width:0}",
  ".uib-kit-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}",
  ".uib-kit-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:0}",
  ".uib-kit-tools>.siso-a-input[type=search]{flex:1 1 220px;width:auto}",
  ".uib-kit-tools>select.siso-a-input{width:auto;flex:0 1 180px}",
  ".uib-kit-scroll{overflow-x:auto;border-top:1px solid var(--siso-border,#34343c)}",
  ".uib-kit-table{width:100%;border-collapse:separate;border-spacing:0;font-size:.875rem;font-variant-numeric:tabular-nums}",
  ".uib-kit-table th{position:sticky;top:0;background:var(--siso-surface,#202027);text-align:left;border-bottom:1px solid var(--siso-border,#34343c);padding:4px 8px;white-space:nowrap}",
  ".uib-kit-table th .siso-a-button{font-size:.75rem;letter-spacing:.04em;text-transform:uppercase;color:var(--siso-muted,#aaaab6);padding-inline:6px}",
  ".uib-kit-table th[aria-sort=ascending] .siso-a-button::after{content:\" \\25B2\"}.uib-kit-table th[aria-sort=descending] .siso-a-button::after{content:\" \\25BC\"}",
  ".uib-kit-table td{padding:10px 14px;border-bottom:1px solid var(--siso-border,#34343c);white-space:nowrap}",
  ".uib-kit-table td.uib-kit-num{text-align:right}",
  ".uib-kit-table tbody tr:hover td{background:var(--siso-surface-raised,#2a2a31)}",
  ".uib-kit-table td:focus{outline:2px solid var(--siso-focus,var(--siso-accent,#ffa726));outline-offset:-2px}",
  ".uib-kit-foot{justify-content:flex-end}.uib-kit-foot>.siso-a-text{margin-inline-end:auto}",
  ".uib-kit-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}",
  ".uib-kit-sort{display:none;flex-wrap:wrap;gap:6px;padding:0 16px 12px}",
  "@media (max-width:640px){.uib-kit-table thead{display:none}.uib-kit-table,.uib-kit-table tbody,.uib-kit-table tr,.uib-kit-table td{display:block;width:100%}",
  ".uib-kit-table tr{border-bottom:1px solid var(--siso-border,#34343c);padding:6px 0}.uib-kit-table td{display:flex;justify-content:space-between;gap:12px;border:0;padding:4px 16px;white-space:normal}",
  ".uib-kit-table td::before{content:attr(data-label);color:var(--siso-muted,#aaaab6);font-size:.75rem;text-transform:uppercase;letter-spacing:.04em}.uib-kit-sort{display:flex}}",
].join("\n");

function recordTable(s: ResolvedScreen, edg: Edg): string {
  const name = pascal(s.spec.id);
  const id = s.spec.id;
  const hasSlots = s.spec.escapeSlots.length > 0;
  const slot = (region: "header" | "aside" | "footer"): string => s.spec.escapeSlots.filter((x) => x.region === region).map((x) => `{slots?.${camel(x.id)}}`).join("");
  const slotProps = s.spec.escapeSlots.map((x) => `    /** ${x.note === "" ? x.component : x.note.replace(/\*\//g, "* /")} (${x.region}) */\n    readonly ${camel(x.id)}?: ReactNode;`).join("\n");
  const actions = s.actions.map((a) => `  { id: ${lit(a.id)}, label: ${lit(a.label)}, kind: ${lit(a.kind)}, capability: parseCapability(${lit(a.capability)}), idempotent: ${a.idempotent ? "true" : "false"}, reversibility: ${lit(a.reversibility)} },`).join("\n");
  const contract = ["defineField", "formatCell", "parseCapability", ...(s.entity.fields.some((f) => f.currency !== null) ? ["parseCurrency"] : [])].sort();
  const noun = s.entity.label.toLowerCase().replace(/([^s])$/, "$1s");
  return `// Generated by siso-ui-bank (target: @siso/ui kit) from screen ${lit(id)} (organ ${s.organ.id}, entity ${s.entity.id}, tenant ${edg.tenant}).
// Do not edit by hand: change the screen spec and recompile. Reads with use(), writes via \`send\` with an Idempotency-Key.
import { use, useState } from "react";
import type { ${hasSlots ? "ReactElement, ReactNode" : "ReactElement"} } from "react";
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle, Input, SearchField, Select, Text, ToggleButton } from "@siso/ui/atoms";
import { ${contract.join(", ")} } from "@siso/ui-bank/contract";
import type { Capability, CellValue, FieldDef, Row } from "@siso/ui-bank/contract";
import { actionStates, createTable, editRequest, exportCsv, reduceTable, visibleRows } from "@siso/ui-bank/organs";
import type { NavKey, OrganAction, TableEvent, TableState } from "@siso/ui-bank/organs";

export interface OrganRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

/** The typed record this screen reads (the entity "${s.entity.id}" contract). */
export interface ${pascal(s.entity.id)}Record {
${s.entity.fields.map((f) => `  readonly ${f.key}: ${tsType(f)};`).join("\n")}
}

export const F = {
${s.entity.fields.map((f) => `  ${lit(f.key)}: ${fieldLiteral(f)},`).join("\n")}
} as const satisfies Readonly<Record<string, FieldDef>>;

export const ${name.toUpperCase()}_CAPABILITY: Capability = parseCapability(${lit(s.capability)});
export const ENTITY = ${lit(s.entity.id)};
export const PAGE_SIZE = ${edg.pageSize};
export const ACTIONS: readonly OrganAction[] = [
${actions}
];
export const KIT_CSS = ${lit(KIT_CSS)};

${hasSlots ? `export interface ${name}Slots {\n${slotProps}\n}\n\n` : ""}export interface ${name}Props {
  /** A cached promise from the route loader or server component (React 19 use()). */
  readonly rows: Promise<readonly Row[]>;
  readonly grants: ReadonlySet<Capability>;
  readonly send: (request: OrganRequest) => Promise<void>;
  readonly onExport?: (csv: string) => void;
${hasSlots ? `  readonly slots?: ${name}Slots;\n` : ""}}

const COLUMNS: readonly FieldDef[] = [${s.columns.map((f) => columnRef(s, f)).join(", ")}];
const EDITABLE: readonly string[] = ${JSON.stringify(s.editable)};
const FLAGS: readonly FieldDef[] = COLUMNS.filter((f) => f.kind === "boolean");
const CHOICES: readonly FieldDef[] = COLUMNS.filter((f) => f.kind === "enum");
const NAV_KEYS: readonly NavKey[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", "Escape"];
const asNavKey = (key: string): NavKey | null => NAV_KEYS.find((k) => k === key) ?? null;
const numeric = (f: FieldDef): boolean => f.kind === "int" || f.kind === "money_minor";
const ariaSort = (s: TableState, key: string): "ascending" | "descending" | "none" => {
  const first = s.sort[0];
  return first === undefined || first.key !== key ? "none" : first.dir === "asc" ? "ascending" : "descending";
};
const cell = (f: FieldDef, v: CellValue): ReactElement | string => (f.kind === "boolean" && typeof v === "boolean" ? <Badge tone={v ? "success" : "neutral"}>{v ? "Yes" : "No"}</Badge> : formatCell(f, v));

export function ${name}({ rows, grants, send, onExport${hasSlots ? ", slots" : ""} }: ${name}Props): ReactElement {
  const initial = use(rows);
  const canWrite = actionStates(ACTIONS.filter((a) => a.kind === "write"), grants).some((a) => a.enabled);
  const [state, setState] = useState<TableState>(() => createTable(COLUMNS, initial, canWrite ? EDITABLE : []));
  const [page, setPage] = useState(0);
  const act = (e: TableEvent): void => {
    const next = reduceTable(state, e);
    setState(next);
    if (e.type === "search" || e.type === "filter" || e.type === "sort") setPage(0);
    if (e.type === "key") setPage(Math.floor(next.cursor.row / PAGE_SIZE));
    for (const cmd of next.outbox) {
      if (state.outbox.some((c) => c.idempotencyKey === cmd.idempotencyKey)) continue;
      void send(editRequest(cmd, ENTITY)).then(() => setState((s) => reduceTable(s, { type: "ack", idempotencyKey: cmd.idempotencyKey })));
    }
  };
  const shown = visibleRows(state);
  const last = Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1);
  const current = Math.min(page, last);
  const base = current * PAGE_SIZE;
  const slice = shown.slice(base, base + PAGE_SIZE);
  return (
    <Card className="uib-kit" data-organ="record-table" data-target="siso-ui" data-testid="organ-record-table" aria-labelledby=${lit(`${id}-title`)}>
      <style href="siso-ui-bank-kit" precedence="default">{KIT_CSS}</style>
      ${slot("header")}
      <CardHeader className="uib-kit-head">
        <CardTitle id=${lit(`${id}-title`)}>{${lit(s.spec.title)}}</CardTitle>
        <Badge tone="info">{shown.length.toLocaleString("en-US")} {${lit(noun)}}</Badge>
      </CardHeader>
      <CardContent className="uib-kit-tools">
        <SearchField aria-label={${lit(`Search ${s.spec.title}`)}} placeholder="Search" value={state.query} onChange={(e) => act({ type: "search", query: e.currentTarget.value })} />
        {FLAGS.map((f) => (
          <ToggleButton key={f.key} variant="outline" size="sm" pressed={(state.filters[f.key] ?? []).includes("true")} onPressedChange={(on) => act({ type: "filter", key: f.key, values: on ? ["true"] : [] })}>{f.label}</ToggleButton>
        ))}
        {CHOICES.map((f) => (
          <Select key={f.key} aria-label={f.label} value={(state.filters[f.key] ?? [])[0] ?? ""} onChange={(e) => act({ type: "filter", key: f.key, values: e.currentTarget.value === "" ? [] : [e.currentTarget.value] })}
            options={[{ value: "", label: "All " + f.label.toLowerCase() }, ...f.values.map((v) => ({ value: v, label: formatCell(f, v) }))]} />
        ))}
        <Button variant="outline" size="sm" onClick={() => onExport?.(exportCsv(state))}>Export CSV</Button>
        {actionStates(ACTIONS, grants).map(({ action, enabled, reason }) => (
          <Button key={action.id} variant={action.kind === "write" ? "primary" : "outline"} size="sm" aria-disabled={enabled ? undefined : true} title={enabled ? undefined : reason} data-action={action.id}>{action.label}</Button>
        ))}
      </CardContent>
      <div className="uib-kit-sort" role="group" aria-label="Sort by">{COLUMNS.map((f) => (
        <Button key={f.key} variant="outline" size="sm" aria-pressed={ariaSort(state, f.key) !== "none"} onClick={() => act({ type: "sort", key: f.key, additive: false })}>{f.label}</Button>
      ))}</div>
      <div className="uib-kit-scroll">
        <table className="uib-kit-table" role="grid" aria-labelledby=${lit(`${id}-title`)} aria-rowcount={shown.length} onKeyDown={(e) => { const key = asNavKey(e.key); if (key !== null && !(state.editing !== null && key.startsWith("Arrow"))) { if (state.editing === null) e.preventDefault(); act({ type: "key", key }); } }}>
          <thead>
            <tr>{COLUMNS.map((f) => (
              <th key={f.key} scope="col" aria-sort={ariaSort(state, f.key)} className={numeric(f) ? "uib-kit-num" : undefined}>
                <Button variant="ghost" size="sm" onClick={(e) => act({ type: "sort", key: f.key, additive: e.shiftKey })}>{f.label}</Button>
              </th>
            ))}</tr>
          </thead>
          <tbody>{slice.map((row, i) => (
            <tr key={row.id} data-row-id={row.id}>{COLUMNS.map((f, c) => {
              const r = base + i;
              const active = state.cursor.row === r && state.cursor.col === c;
              const editing = state.editing !== null && state.editing.rowId === row.id && state.editing.field === f.key;
              return (
                <td key={f.key} data-label={f.label} className={numeric(f) ? "uib-kit-num" : undefined} tabIndex={active ? 0 : -1} aria-selected={active} onFocus={() => act({ type: "focus", row: r, col: c })}>
                  {editing && state.editing !== null
                    ? <Input autoFocus aria-label={"Edit " + f.label} aria-invalid={state.editing.error !== null} value={state.editing.draft} onChange={(e) => act({ type: "edit-input", draft: e.currentTarget.value })} />
                    : cell(f, row.values[f.key] ?? null)}
                </td>
              );
            })}</tr>
          ))}</tbody>
        </table>
      </div>
      {shown.length === 0 ? <CardContent><Text muted>No ${noun} match this search.</Text></CardContent> : null}
      <CardFooter className="uib-kit-foot">
        <Text muted>{shown.length === 0 ? "0 results" : (base + 1) + "–" + (base + slice.length) + " of " + shown.length.toLocaleString("en-US")}</Text>
        <Button variant="outline" size="sm" disabled={current === 0} aria-label="Previous page" onClick={() => setPage(current - 1)}>‹</Button>
        <Button variant="outline" size="sm" disabled={current >= last} aria-label="Next page" onClick={() => setPage(current + 1)}>›</Button>
      </CardFooter>
      <p className="uib-kit-live" role="status" aria-live="polite">{state.editing?.error ?? (state.outbox.length > 0 ? state.outbox.length + " change(s) saving" : "")}</p>
      ${slot("aside")}${slot("footer")}
    </Card>
  );
}
`;
}

/** Compiles a raw screen spec into a React 19 module built from `@siso/ui` parts. Line 1 is the module seal. */
export function compileScreenToKit(rawSpec: unknown, edg: Edg): string {
  const s = validateScreen(rawSpec, edg);
  switch (s.organ.id) {
    case "record-table": return stampModule(s.organ.id, recordTable(s, edg));
    default: throw new KitTargetError(`organ "${s.organ.id}" has no @siso/ui kit mapping yet (kit organs: ${KIT_ORGANS.join(", ")}); log a gap with ui_bank_log_gap`);
  }
}
