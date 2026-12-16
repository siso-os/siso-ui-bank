// The SISO App Genome verifier: all three example genomes pass; the lock catches any edit; the 85/15 escape
// ceiling rejects a dishonest bank-screen claim and classifies it hybrid; twin/live modes are enforced.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { ESCAPE_CEILING_BP, checkGenome, classify, lockGenome } from "../packages/genome/index.ts";
import type { GenomeFiles, GenomeIssueCode } from "../packages/genome/index.ts";
import { exampleDirs, readGenome } from "../bin/genome.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const run = promisify(execFile);
const agency = (): GenomeFiles => readGenome(join(ROOT, "examples", "agency-ops"));
const codes = (files: GenomeFiles): GenomeIssueCode[] => [...new Set(checkGenome(files).issues.map((i) => i.code))].sort();
const relock = (files: GenomeFiles): GenomeFiles => ({ ...files, "genome.lock": lockGenome(files) });
const editJson = (files: GenomeFiles, name: string, edit: (v: Record<string, unknown>) => void): GenomeFiles => {
  const v: unknown = JSON.parse(files[name] ?? "{}");
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new TypeError(name);
  const rec: Record<string, unknown> = { ...v };
  edit(rec);
  return relock({ ...files, [name]: JSON.stringify(rec) });
};

describe("genome: the example apps are complete, locked, twin-mode genomes", () => {
  it("every examples/* app passes genome check (honest claims, compiled by the real compiler)", () => {
    const dirs = exampleDirs();
    assert.equal(dirs.length, 4);
    for (const d of dirs) {
      const r = checkGenome(readGenome(d));
      assert.deepEqual(r.issues, [], d);
      assert.equal(r.ok, true);
      assert.equal(r.mode, "twin", "The Demo IS Genome v0: zero-cost twin mode");
      if (d.endsWith("siso-bench")) {
        // The real Labs screen: its escape slots (leader cards, chart views) are 23% of the hand-written screen.
        assert.deepEqual(r.screens.map((s) => [s.id, s.claim, s.class]), [["leaderboard", "hybrid", "hybrid"]], d);
      } else assert.ok(r.screens.length >= 3 && r.screens.every((s) => s.class === "bank-screen" && s.module !== ""), d);
      assert.match(r.digest, /^[0-9a-f]{64}$/);
    }
  });
  it("the CLI agrees (exit 0, 4/4 ok)", async () => {
    const out = await run(process.execPath, [join(ROOT, "bin", "genome.ts"), "check"]);
    assert.match(out.stdout, /genome: 4\/4 ok/);
  });
  it("the digest is content-addressed and stable", () => {
    assert.equal(checkGenome(agency()).digest, checkGenome(agency()).digest);
    assert.notEqual(checkGenome(agency()).digest, checkGenome(readGenome(join(ROOT, "examples", "atelier-os"))).digest);
  });
});

describe("genome.lock: SHA-256 integrity", () => {
  it("a one-byte edit, a new file and a deleted file are all caught", () => {
    const g = agency();
    assert.deepEqual(codes({ ...g, "brand.json": (g["brand.json"] ?? "").replace("obsidian-studio", "warm-atelier") }), ["lock-mismatch"]);
    assert.ok(codes({ ...g, "screens/extra.spec.json": g["screens/pulse.spec.json"] ?? "" }).includes("lock-mismatch"), "an unlocked extra file");
    const { ["data.json"]: _gone, ...noData } = g;
    assert.ok(codes(noData).includes("lock-mismatch"));
    assert.deepEqual(codes({ ...g, "genome.lock": "{}" }), ["lock-mismatch"]);
    const { ["genome.lock"]: _lock, ...unlocked } = g;
    assert.deepEqual(codes(unlocked), ["lock-missing"]);
  });
  it("relocking after an honest edit is clean again", () => {
    const g = agency();
    assert.equal(checkGenome(relock({ ...g, "brand.json": '{ "preset": "warm-atelier" }\n' })).ok, true);
  });
});

describe("85/15 escape-hatch ceiling", () => {
  it("classify uses exact integer maths at the 15% boundary", () => {
    assert.equal(ESCAPE_CEILING_BP, 1500);
    assert.deepEqual(classify(150, 1000), { class: "bank-screen", escapeBp: 1500 });
    assert.deepEqual(classify(151, 1000), { class: "hybrid", escapeBp: 1510 });
    assert.deepEqual(classify(0, 0), { class: "bank-screen", escapeBp: 0 });
    assert.deepEqual(classify(1, 0), { class: "hybrid", escapeBp: 10000 }, "estimatedRawLoc 0 counts as 1");
  });
  it("a screen claiming bank-screen over the ceiling is rejected and honestly classified hybrid", () => {
    const g = editJson(agency(), "modules.json", (m) => {
      const screens = m["screens"];
      if (typeof screens === "object" && screens !== null) m["screens"] = { ...screens, engagements: { claim: "bank-screen", escapeSlotLoc: 200, estimatedRawLoc: 640 } };
    });
    const r = checkGenome(g);
    assert.equal(r.ok, false);
    assert.deepEqual(r.issues.map((i) => i.code), ["escape-ceiling"]);
    assert.match(r.issues[0]?.message ?? "", /31\.25% of raw LOC \(ceiling 15%\): it is a hybrid/);
    assert.equal(r.screens.find((s) => s.id === "engagements")?.class, "hybrid");
  });
  it("the same screen claimed honestly as hybrid passes; escape LOC without declared escapeSlots does not", () => {
    const honest = editJson(agency(), "modules.json", (m) => {
      const screens = m["screens"];
      if (typeof screens === "object" && screens !== null) m["screens"] = { ...screens, engagements: { claim: "hybrid", escapeSlotLoc: 200, estimatedRawLoc: 640 } };
    });
    assert.equal(checkGenome(honest).ok, true);
    const phantom = editJson(agency(), "modules.json", (m) => {
      const screens = m["screens"];
      if (typeof screens === "object" && screens !== null) m["screens"] = { ...screens, ledger: { claim: "bank-screen", escapeSlotLoc: 10, estimatedRawLoc: 520 } };
    });
    assert.deepEqual(codes(phantom), ["escape-mismatch"]);
  });
});

describe("modules.json: twin | live", () => {
  it("live mode needs a source per module; twin mode needs data.json", () => {
    const live = editJson(agency(), "modules.json", (m) => { m["mode"] = "live"; });
    assert.equal(checkGenome(live).ok, true, "every example module already declares its live source");
    const noSource = editJson(agency(), "modules.json", (m) => {
      m["mode"] = "live";
      m["modules"] = [{ id: "all", screens: ["engagements", "approvals", "ledger", "pulse"] }];
    });
    assert.deepEqual(codes(noSource), ["live-needs-source"]);
    const { ["data.json"]: _d, ...noData } = agency();
    assert.deepEqual(codes(relock(noData)), ["twin-needs-data"]);
  });
  it("bad modes, unassigned, doubly-assigned and unknown screens, missing claims and unknown keys are reported", () => {
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["mode"] = "demo"; })), ["bad-modules"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["modules"] = [{ id: "a", screens: ["engagements", "approvals", "ledger"], source: "/api/a" }]; })), ["unassigned-screen"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["modules"] = [{ id: "a", screens: ["engagements", "approvals", "ledger", "pulse", "pulse"], source: "/api/a" }]; })), ["bad-modules"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["modules"] = [{ id: "a", screens: ["engagements", "approvals", "ledger", "pulse", "ghost"], source: "/api/a" }]; })), ["unknown-screen"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["screens"] = {}; })), ["bad-modules"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["theme"] = "x"; })), ["bad-modules"]);
    assert.deepEqual(codes(editJson(agency(), "modules.json", (m) => { m["modules"] = [{ id: "a", screens: ["engagements", "approvals", "ledger", "pulse"], source: "https://evil.example/api" }]; })), ["bad-modules"]);
  });
});

describe("genome: the real compiler is the judge of every screen", () => {
  it("a bad screen, a float-money EDG field and a failing brand contrast surface as compile issues", () => {
    const g = agency();
    const badSpec = relock({ ...g, "screens/ledger.spec.json": (g["screens/ledger.spec.json"] ?? "").replace('"amount": "amount"', '"amount": "memo"') });
    assert.ok(checkGenome(badSpec).issues.some((i) => i.code === "compile" && i.path === "screen.bind.amount"));
    const floatMoney = relock({ ...g, "edg.json": (g["edg.json"] ?? "").replace('"retainer":     "bigint minor_money', '"retainer":     "float minor_money') });
    assert.ok(checkGenome(floatMoney).issues.some((i) => i.code === "compile" && i.message.startsWith("[float-money]")));
    assert.deepEqual(codes(relock({ ...g, "edg.json": "{ nope" })), ["bad-json"]);
    const { ["screens/pulse.spec.json"]: _p, ["screens/ledger.spec.json"]: _l, ["screens/approvals.spec.json"]: _a, ["screens/engagements.spec.json"]: _e, ...noScreens } = g;
    assert.ok(codes(relock(noScreens)).includes("missing-file"));
  });
});
