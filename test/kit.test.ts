// The @siso/ui kit target: a spec compiles to a sealed React module built from @siso/ui atoms + tokens, organs without
// a kit mapping fail closed, and the small spec/contract additions it needed (labels, `_micros`, pageSize) hold.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineField, formatCell, formatMicros, parseJson } from "../packages/contract/index.ts";
import { compileScreenToHtml, compileScreenToKit, compileScreenToReact, KIT_CSS, KitTargetError, parseEdg, ScreenSpecError } from "../packages/compiler/index.ts";
import { preset } from "../packages/dna/index.ts";
import { readModuleSeal } from "../packages/shared/index.ts";
import { twinRows } from "../bin/bench-twin.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (p: string): unknown => parseJson(readFileSync(join(ROOT, p), "utf8"), p);
const edgRaw = read("examples/siso-bench/edg.json");
const edg = parseEdg(edgRaw);
const spec = read("examples/siso-bench/screens/leaderboard.spec.json");
const withSpec = (patch: Readonly<Record<string, unknown>>): unknown => ({ ...(typeof spec === "object" && spec !== null ? spec : {}), ...patch });
const issueCodes = (fn: () => unknown): string[] => {
  try { fn(); } catch (err) { if (err instanceof ScreenSpecError) return err.issues.map((i) => i.code); throw err; }
  return [];
};

describe("kit target: compileScreenToKit", () => {
  const tsx = compileScreenToKit(spec, edg);
  it("is sealed on line 1 as record-table output and byte-stable", () => {
    assert.deepEqual(readModuleSeal(tsx), { state: "valid", organ: "record-table" });
    assert.equal(compileScreenToKit(spec, edg), tsx);
    assert.equal(readModuleSeal(tsx.replace("Export CSV", "Export csv")).state, "broken");
  });
  it("imports only react, @siso/ui atoms and the bank's contract/organ cores", () => {
    const from = [...tsx.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    assert.deepEqual([...new Set(from)].sort(), ["@siso/ui-bank/contract", "@siso/ui-bank/organs", "@siso/ui/atoms", "react"]);
    for (const atom of ["Badge", "Button", "Card", "CardHeader", "CardTitle", "SearchField", "Select", "ToggleButton", "Input"]) assert.match(tsx, new RegExp(`<${atom}[ >]`), atom);
  });
  it("renders none of the bank's own ui-* markup and no forbidden constructs", () => {
    assert.doesNotMatch(tsx, /className="ui-/);
    assert.doesNotMatch(tsx, /\bany\b|useEffect|dangerouslySetInnerHTML|@ts-/);
    assert.doesNotMatch(tsx, /[\w)\]]!(?=[.)\];,[])/);
  });
  it("carries the spec: labels, boolean flag filters, EDG pageSize pagination, slots", () => {
    for (const label of ["Input $/M", "Epoch ECI", "GPQA diamond", "ARC-AGI-2", "Price provider"]) assert.ok(tsx.includes(`label: ${JSON.stringify(label)}`), label);
    assert.match(tsx, /export const PAGE_SIZE = 50;/);
    assert.match(tsx, /const FLAGS: readonly FieldDef\[\] = COLUMNS\.filter\(\(f\) => f\.kind === "boolean"\)/);
    assert.match(tsx, /readonly bestStrip\?: ReactNode;/);
    assert.match(tsx, /\{slots\?\.bestStrip\}/);
  });
  it("styles only through --siso-* tokens (every colour is a token with a fallback)", () => {
    for (const m of KIT_CSS.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
      const before = KIT_CSS.slice(Math.max(0, (m.index ?? 0) - 40), m.index);
      assert.match(before, /var\(--siso-[a-z-]+,(var\(--siso-[a-z-]+,)?$/, `raw colour ${m[0]}`);
    }
  });
  it("fails closed for organs without a kit mapping", () => {
    const agency = parseEdg(read("examples/agency-ops/edg.json"));
    assert.throws(() => compileScreenToKit(read("examples/agency-ops/screens/ledger.spec.json"), agency), KitTargetError);
  });
});

describe("spec labels, `_micros` ints and EDG pageSize", () => {
  it("labels override column labels in every emitter, and only for real fields", () => {
    const html = compileScreenToHtml(spec, edg, preset("obsidian-studio"));
    assert.ok(html.includes(">Input $/M<"));
    assert.ok(compileScreenToReact(spec, edg, preset("obsidian-studio")).includes(`{ ...F["input_usd_micros"], label: "Input $/M" }`));
    assert.deepEqual(issueCodes(() => compileScreenToKit(withSpec({ labels: { nope: "X" } }), edg)), ["unknown-field"]);
    assert.deepEqual(issueCodes(() => compileScreenToKit(withSpec({ labels: { name: "<b>x</b>" } }), edg)), ["unsafe-text"]);
    assert.deepEqual(issueCodes(() => compileScreenToKit(withSpec({ labels: { name: "" } }), edg)), ["bad-shape"]);
  });
  it("formats integer micros as exact fixed-point text", () => {
    assert.equal(formatMicros(75_000), "0.075");
    assert.equal(formatMicros(4_000_000), "4");
    assert.equal(formatMicros(166_820_000), "166.82");
    assert.equal(formatMicros(-1_500_000), "-1.5");
    assert.equal(formatMicros(1_234_567_890_000), "1,234,567.89");
    assert.equal(formatCell(defineField("x_micros", "int", { unit: "micros" }), 30_000), "0.03");
  });
  it("reads `_micros` names as the micros unit and surfaces pageSize (default 50)", () => {
    const model = edg.entities["model"];
    assert.equal(model?.fields.find((f) => f.key === "input_usd_micros")?.unit, "micros");
    assert.equal(model?.fields.find((f) => f.key === "gpqa_bp")?.unit, "bp");
    assert.equal(edg.pageSize, 50);
    const raw = typeof edgRaw === "object" && edgRaw !== null ? edgRaw : {};
    assert.equal(parseEdg({ ...raw, pageSize: 25 }).pageSize, 25);
    const { pageSize: _drop, ...noPage } = { pageSize: 0, ...raw };
    assert.equal(parseEdg(noPage).pageSize, 50);
  });
});

describe("bench twin adapter", () => {
  it("keeps the board's rules: ECI order, paired price, best variant, integer units", () => {
    const snap = { rows: [
      { id: "b", name: "Beta", creator: "x", offers: [{ provider: "P1" }, { provider: "P2" }], price: { provider: "P1", input: 0.075, output: 0.30000000000000004 }, context: { value: 128000 }, benchmarks: [{ benchmark: "Epoch ECI", value: 140.5 }, { benchmark: "GPQA diamond", value: 0.5 }, { benchmark: "GPQA diamond", value: 0.81234 }], openWeights: true, reasoning: null, toolCall: false },
      { id: "a", name: "Alpha", creator: "y", offers: [], price: null, benchmarks: [{ benchmark: "Epoch ECI", value: 150 }] },
      { id: "c", name: "Unscored", offers: [], benchmarks: [] },
    ] };
    const rows = twinRows(snap, 10);
    assert.deepEqual(rows.map((r) => r["id"]), ["a", "b"]);
    assert.deepEqual(rows[1], { id: "b", name: "Beta", creator: "x", provider: "P1", providers: 2, context_tokens: 128000, input_usd_micros: 75000, output_usd_micros: 300000, eci_micros: 140500000, gpqa_bp: 8123, arc_agi_2_bp: null, open_weights: true, reasoning: null, tool_call: false });
    assert.equal(rows[0]?.["provider"], "y");
  });
});
