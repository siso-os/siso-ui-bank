// The SISO App Genome verifier. Model-free and pure: file texts in, a verdict out.
// A genome is the whole declarative app: edg.json + brand.json + screens/*.spec.json + modules.json
// (+ data.json, the digital twin) sealed by genome.lock. "The Demo IS Genome v0": mode "twin" serves
// the same screens from data.json at zero cost; flipping to "live" only swaps each module's source.
//
// Checks, all reported together (fail closed):
//  1. Shape: required files present, JSON parses, modules.json is strictly typed.
//  2. Compile: the real compiler (compileApp) accepts the EDG, brand DNA, every screen and the twin data.
//  3. Modules: every screen belongs to exactly one module; twin needs data.json, live needs a source per module.
//  4. 85/15 escape-hatch ceiling: a screen may claim "bank-screen" only if escapeSlotLoc / (estimatedRawLoc || 1)
//     <= 15%. Over it, the claim is rejected and the screen is honestly classified "hybrid".
//  5. genome.lock: SHA-256 of every genome file, plus a digest over all of them; any edit, extra or missing
//     file is reported.
import { isList, isRecord, isSlug, parseJson, sha256Hex } from "../contract/index.ts";
import { ScreenSpecError, compileApp } from "../compiler/index.ts";
import { ContrastViolationError, DnaError } from "../dna/index.ts";

export const MODULES_SCHEMA = "siso.modules/1";
export const LOCK_SCHEMA = "siso.genome-lock/1";
/** The escape-hatch ceiling in basis points: 1500 bp = 15%. */
export const ESCAPE_CEILING_BP = 1500;
export const MODES = ["twin", "live"] as const;
export type Mode = (typeof MODES)[number];
export type ScreenClass = "bank-screen" | "hybrid";

export type GenomeIssueCode = "missing-file" | "bad-json" | "bad-modules" | "compile" | "unassigned-screen" | "unknown-screen" | "twin-needs-data" | "live-needs-source" | "escape-ceiling" | "escape-mismatch" | "lock-missing" | "lock-mismatch";
export interface GenomeIssue {
  readonly code: GenomeIssueCode;
  readonly path: string;
  readonly message: string;
}

export interface ScreenVerdict {
  readonly id: string;
  readonly organ: string;
  readonly module: string;
  readonly claim: ScreenClass;
  readonly class: ScreenClass;
  readonly escapeSlotLoc: number;
  readonly estimatedRawLoc: number;
  /** escapeSlotLoc / (estimatedRawLoc || 1) in whole basis points (floor). */
  readonly escapeBp: number;
}

export interface GenomeReport {
  readonly ok: boolean;
  readonly mode: Mode | null;
  readonly dna: string | null;
  readonly screens: readonly ScreenVerdict[];
  readonly issues: readonly GenomeIssue[];
  /** SHA-256 over the canonical file-digest table; equal genomes have equal digests. */
  readonly digest: string;
}

/** Path -> text for one genome directory (paths relative, `/`-separated). */
export type GenomeFiles = Readonly<Record<string, string>>;

interface ModuleDecl {
  readonly id: string;
  readonly screens: readonly string[];
  readonly source: string | null;
}
interface Claim {
  readonly claim: ScreenClass;
  readonly escapeSlotLoc: number;
  readonly estimatedRawLoc: number;
}

const SPEC_FILE = /^screens\/[a-z0-9][a-z0-9-]*\.spec\.json$/;
const SOURCE = /^\/[A-Za-z0-9/_.-]{0,200}$/;
const LOC_MAX = 1_000_000;

/** The files the lock covers: everything in the genome except the lock itself, sorted. */
export function genomeFileNames(files: GenomeFiles): string[] {
  return Object.keys(files).filter((p) => p !== "genome.lock" && p.endsWith(".json")).sort();
}

/** The genome.lock text for these files (what `genome lock` writes). */
export function lockGenome(files: GenomeFiles): string {
  const table: Record<string, string> = {};
  for (const p of genomeFileNames(files)) table[p] = sha256Hex(files[p] ?? "");
  return `${JSON.stringify({ $schema: LOCK_SCHEMA, genome: digestOf(table), files: table }, null, 2)}\n`;
}

const digestOf = (table: Readonly<Record<string, string>>): string => sha256Hex(Object.keys(table).sort().map((k) => `${k}\n${table[k] ?? ""}\n`).join(""));

const isLoc = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= LOC_MAX;

function readModules(raw: unknown, add: (code: GenomeIssueCode, path: string, message: string) => void): { mode: Mode | null; modules: ModuleDecl[]; claims: Map<string, Claim> } {
  const modules: ModuleDecl[] = [];
  const claims = new Map<string, Claim>();
  if (!isRecord(raw)) { add("bad-modules", "modules", "expected an object"); return { mode: null, modules, claims }; }
  for (const k of Object.keys(raw)) if (!["$schema", "mode", "modules", "screens"].includes(k)) add("bad-modules", `modules.${k}`, `unknown key "${k}"`);
  if (raw["$schema"] !== MODULES_SCHEMA) add("bad-modules", "modules.$schema", `must be "${MODULES_SCHEMA}"`);
  const mode = MODES.find((m) => m === raw["mode"]) ?? null;
  if (mode === null) add("bad-modules", "modules.mode", `mode must be ${MODES.join("|")}`);
  const list = raw["modules"];
  if (!isList(list) || list.length === 0) add("bad-modules", "modules.modules", "expected a non-empty array of modules");
  else for (const [i, m] of list.entries()) {
    const p = `modules.modules[${i}]`;
    if (!isRecord(m)) { add("bad-modules", p, "expected { id, screens, source? }"); continue; }
    for (const k of Object.keys(m)) if (!["id", "label", "screens", "source"].includes(k)) add("bad-modules", `${p}.${k}`, `unknown key "${k}"`);
    const id = m["id"], screens = m["screens"], source = m["source"];
    if (!isSlug(id)) add("bad-modules", `${p}.id`, "module id must be a slug");
    if (!isList(screens) || screens.length === 0 || !screens.every(isSlug)) add("bad-modules", `${p}.screens`, "expected a non-empty array of screen ids");
    if (source !== undefined && (typeof source !== "string" || !SOURCE.test(source))) add("bad-modules", `${p}.source`, "source must be a same-origin path starting with /");
    if (isSlug(id) && modules.some((x) => x.id === id)) add("bad-modules", `${p}.id`, `duplicate module "${id}"`);
    modules.push({ id: isSlug(id) ? id : "invalid", screens: isList(screens) ? screens.filter(isSlug) : [], source: typeof source === "string" ? source : null });
  }
  const screens = raw["screens"];
  if (!isRecord(screens)) add("bad-modules", "modules.screens", "expected { <screenId>: { claim, escapeSlotLoc, estimatedRawLoc } }");
  else for (const [id, c] of Object.entries(screens)) {
    const p = `modules.screens.${id}`;
    if (!isRecord(c)) { add("bad-modules", p, "expected a claim object"); continue; }
    for (const k of Object.keys(c)) if (!["claim", "escapeSlotLoc", "estimatedRawLoc"].includes(k)) add("bad-modules", `${p}.${k}`, `unknown key "${k}"`);
    const claim = c["claim"] === "bank-screen" || c["claim"] === "hybrid" ? c["claim"] : null;
    if (claim === null) add("bad-modules", `${p}.claim`, "claim must be bank-screen|hybrid");
    if (!isLoc(c["escapeSlotLoc"]) || !isLoc(c["estimatedRawLoc"])) add("bad-modules", p, `escapeSlotLoc and estimatedRawLoc must be integers 0..${LOC_MAX}`);
    claims.set(id, { claim: claim ?? "hybrid", escapeSlotLoc: isLoc(c["escapeSlotLoc"]) ? c["escapeSlotLoc"] : 0, estimatedRawLoc: isLoc(c["estimatedRawLoc"]) ? c["estimatedRawLoc"] : 0 });
  }
  return { mode, modules, claims };
}

/** Classifies one screen under the 85/15 ceiling. Integer maths only: escape * 10000 vs ceiling * raw. */
export function classify(escapeSlotLoc: number, estimatedRawLoc: number): { class: ScreenClass; escapeBp: number } {
  const raw = estimatedRawLoc === 0 ? 1 : estimatedRawLoc;
  return { class: escapeSlotLoc * 10_000 > ESCAPE_CEILING_BP * raw ? "hybrid" : "bank-screen", escapeBp: Math.floor((escapeSlotLoc * 10_000) / raw) };
}

/** Verifies a whole genome. Never throws for bad input; every problem is an issue with a path. */
export function checkGenome(files: GenomeFiles): GenomeReport {
  const issues: GenomeIssue[] = [];
  const add = (code: GenomeIssueCode, path: string, message: string): void => { issues.push({ code, path, message }); };
  const json = (name: string): unknown => {
    const text = files[name];
    if (text === undefined) return undefined;
    try { return parseJson(text, name); } catch (err) { add("bad-json", name, err instanceof Error ? err.message : "invalid JSON"); return undefined; }
  };
  for (const req of ["edg.json", "brand.json", "modules.json", "genome.lock"]) if (files[req] === undefined) add(req === "genome.lock" ? "lock-missing" : "missing-file", req, `${req} is required`);
  const specNames = Object.keys(files).filter((p) => SPEC_FILE.test(p)).sort();
  if (specNames.length === 0) add("missing-file", "screens/", "at least one screens/<id>.spec.json is required");
  for (const p of Object.keys(files)) if (p.startsWith("screens/") && !SPEC_FILE.test(p)) add("missing-file", p, "screen files must be screens/<slug>.spec.json");

  const edg = json("edg.json"), brand = json("brand.json"), data = json("data.json"), mods = json("modules.json");
  const specs = specNames.map((p) => json(p));
  const { mode, modules, claims } = files["modules.json"] === undefined || mods === undefined ? { mode: null, modules: [], claims: new Map<string, Claim>() } : readModules(mods, add);

  let dna: string | null = null;
  const organs = new Map<string, string>();
  const slots = new Map<string, number>();
  if (edg !== undefined && brand !== undefined && specs.every((s) => s !== undefined) && specs.length > 0) {
    try {
      const app = compileApp({ edg, brand, screens: specs, ...(data === undefined ? {} : { data }) });
      dna = app.dna.id;
      for (const s of specs) {
        if (!isRecord(s) || typeof s["id"] !== "string") continue;
        organs.set(s["id"], typeof s["organ"] === "string" ? s["organ"] : "");
        slots.set(s["id"], isList(s["escapeSlots"]) ? s["escapeSlots"].length : 0);
      }
    } catch (err) {
      if (err instanceof ScreenSpecError) for (const i of err.issues) add("compile", i.path, `[${i.code}] ${i.message}`);
      else if (err instanceof ContrastViolationError || err instanceof DnaError) add("compile", "brand.json", err.message);
      else throw err;
    }
  }

  const owner = new Map<string, string>();
  for (const [i, m] of modules.entries()) {
    for (const s of m.screens) {
      if (owner.has(s)) add("bad-modules", `modules.modules[${i}].screens`, `screen "${s}" is already in module "${owner.get(s) ?? ""}"`);
      else owner.set(s, m.id);
      if (organs.size > 0 && !organs.has(s)) add("unknown-screen", `modules.modules[${i}].screens`, `no screen "${s}" in screens/`);
    }
    if (mode === "live" && m.source === null) add("live-needs-source", `modules.modules[${i}].source`, `live module "${m.id}" needs a source path`);
  }
  if (mode === "twin" && files["data.json"] === undefined) add("twin-needs-data", "data.json", "twin mode serves the demo from data.json; it is missing");

  const screens: ScreenVerdict[] = [];
  for (const [id, organ] of organs) {
    const module = owner.get(id);
    if (module === undefined) add("unassigned-screen", "modules.modules", `screen "${id}" belongs to no module`);
    const c = claims.get(id);
    if (c === undefined) { add("bad-modules", `modules.screens.${id}`, `screen "${id}" needs an escape-hatch claim`); continue; }
    const v = classify(c.escapeSlotLoc, c.estimatedRawLoc);
    if (c.claim === "bank-screen" && v.class === "hybrid") add("escape-ceiling", `modules.screens.${id}`, `claims bank-screen but escape slots are ${(v.escapeBp / 100).toString()}% of raw LOC (ceiling ${(ESCAPE_CEILING_BP / 100).toString()}%): it is a hybrid`);
    if ((slots.get(id) ?? 0) === 0 && c.escapeSlotLoc > 0) add("escape-mismatch", `modules.screens.${id}.escapeSlotLoc`, `screen "${id}" declares no escapeSlots but claims ${c.escapeSlotLoc.toString()} escape LOC`);
    screens.push({ id, organ, module: module ?? "", claim: c.claim, class: v.class, escapeSlotLoc: c.escapeSlotLoc, estimatedRawLoc: c.estimatedRawLoc, escapeBp: v.escapeBp });
  }
  for (const id of claims.keys()) if (organs.size > 0 && !organs.has(id)) add("unknown-screen", `modules.screens.${id}`, `no screen "${id}" in screens/`);

  const table: Record<string, string> = {};
  for (const p of genomeFileNames(files)) table[p] = sha256Hex(files[p] ?? "");
  const digest = digestOf(table);
  const lockText = files["genome.lock"];
  if (lockText !== undefined) {
    let lock: unknown = null;
    try { lock = parseJson(lockText, "genome.lock"); } catch { add("lock-mismatch", "genome.lock", "genome.lock is not JSON"); }
    const locked = isRecord(lock) && isRecord(lock["files"]) ? lock["files"] : null;
    if (!isRecord(lock) || lock["$schema"] !== LOCK_SCHEMA || locked === null) add("lock-mismatch", "genome.lock", `expected { $schema: ${LOCK_SCHEMA}, genome, files }`);
    else {
      for (const p of Object.keys(table)) if (locked[p] === undefined) add("lock-mismatch", `genome.lock.files.${p}`, `${p} is not in the lock (run genome lock)`);
      for (const [p, h] of Object.entries(locked)) {
        if (table[p] === undefined) add("lock-mismatch", `genome.lock.files.${p}`, `${p} is locked but missing`);
        else if (h !== table[p]) add("lock-mismatch", `genome.lock.files.${p}`, `${p} changed since it was locked`);
      }
      if (lock["genome"] !== digest && issues.every((i) => i.code !== "lock-mismatch")) add("lock-mismatch", "genome.lock.genome", "genome digest does not match the files");
    }
  }
  return { ok: issues.length === 0, mode, dna, screens, issues, digest };
}
