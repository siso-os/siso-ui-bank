// Builds examples/siso-bench/data.json (the digital twin) from a SISO Bench open snapshot (`public/data/models.json`).
// Usage: node bin/bench-twin.ts <models.json> [limit=60]
// Keeps the leaderboard's own rules: summary price = the cheapest paired input+output offer, scores = the highest
// reported variant, context = the largest reported. Decimals become integers: USD/M and ECI as `_micros`, fractions
// as basis points. Rows are ordered by Epoch ECI (desc), exactly like the live board's default sort.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isList, isRecord, parseJson } from "../packages/contract/index.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
type Rec = Readonly<Record<string, unknown>>;
const rec = (v: unknown): Rec => (isRecord(v) ? v : {});
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Upstream stringified non-values ("NaN", "undefined", "null") are missing data, not names. */
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" && !["NaN", "undefined", "null"].includes(v) ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
const micros = (v: number | null): number | null => (v === null ? null : Math.round(v * 1_000_000));
const bp = (v: number | null): number | null => (v === null ? null : Math.round(v * 10_000));
const clip = (v: string | null, max: number): string | null => (v === null ? null : v.slice(0, max));

function best(m: Rec, benchmark: string): number | null {
  const values = (isList(m["benchmarks"]) ? m["benchmarks"] : []).map(rec).filter((s) => s["benchmark"] === benchmark).map((s) => num(s["value"])).filter((v): v is number => v !== null);
  return values.length === 0 ? null : Math.max(...values);
}

export function twinRows(snapshot: unknown, limit: number): Rec[] {
  const list = rec(snapshot)["rows"];
  const rows = isList(list) ? list.map(rec) : [];
  return rows
    .filter((m) => best(m, "Epoch ECI") !== null)
    .sort((a, b) => (best(b, "Epoch ECI") ?? 0) - (best(a, "Epoch ECI") ?? 0) || String(a["name"]).localeCompare(String(b["name"])))
    .slice(0, limit)
    .map((m) => {
      const price = rec(m["price"]);
      const offers = (isList(m["offers"]) ? m["offers"] : []).map(rec);
      return {
        id: String(m["id"]),
        name: clip(str(m["name"]), 120) ?? String(m["id"]),
        creator: clip(str(m["creator"]), 80),
        provider: clip(str(price["provider"]) ?? str(m["creator"]), 80),
        providers: new Set(offers.map((o) => o["provider"])).size,
        context_tokens: num(rec(m["context"])["value"]),
        input_usd_micros: micros(num(price["input"])),
        output_usd_micros: micros(num(price["output"])),
        eci_micros: micros(best(m, "Epoch ECI")),
        gpqa_bp: bp(best(m, "GPQA diamond")),
        arc_agi_2_bp: bp(best(m, "ARC-AGI-2")),
        open_weights: bool(m["openWeights"]),
        reasoning: bool(m["reasoning"]),
        tool_call: bool(m["toolCall"]),
      };
    });
}

if (import.meta.main === true) {
  const [path, limit = "60"] = process.argv.slice(2);
  if (path === undefined) { process.stderr.write("usage: node bin/bench-twin.ts <models.json> [limit]\n"); process.exit(2); }
  const rows = twinRows(parseJson(readFileSync(path, "utf8"), path), Number(limit));
  const out = join(ROOT, "examples", "siso-bench", "data.json");
  writeFileSync(out, `{\n  "model": [\n${rows.map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]\n}\n`);
  process.stdout.write(`bench-twin: ${rows.length} models -> ${out}\n`);
}
