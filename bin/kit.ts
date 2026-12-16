#!/usr/bin/env node
// Kit target harness: compile an example's screens to `@siso/ui`-built React modules, typecheck them against the
// LIVE @siso/ui sources (read-only, via tsconfig paths), bundle them into a page, run the real-Chrome crucible on it,
// shoot before (the live hand-written page) and after at 1440 and 390, and write one review page.
//   node bin/kit.ts <app> [--before <url>] [--skip-shots]
// Needs: $SISO_UI_SRC = <monorepo>/packages/ui/packages (a read-only checkout of the @siso/ui shards) and a sandbox with react, react-dom,
// @types/react(-dom), radix-ui and esbuild at .out/kit-sandbox (`npm run kit:sandbox`). Nothing is written outside .out/.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml, parseJson } from "../packages/contract/index.ts";
import { compileScreenToKit, KIT_ORGANS, parseEdg, pascal } from "../packages/compiler/index.ts";
import { judge } from "../packages/crucible/index.ts";
import type { JudgedRun, Viewport } from "../packages/crucible/index.ts";
import { launchChrome } from "./cdp.ts";
import type { Browser } from "./cdp.ts";
import { runPage, runPages, serveDir } from "./run-crucible.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SANDBOX = join(ROOT, ".out", "kit-sandbox", "node_modules");
const UI = process.env["SISO_UI_SRC"] ?? "";
/** The atoms proper. The full `@siso/atoms` door also re-exports `sourceAtoms`/`hubPrimitives`, which pull next/link,
 *  motion, lucide and cmdk; the door shim re-exports exactly the four leaf modules the kit target uses. */
const ATOM_LEAVES = ["actions", "display", "fields", "selection"] as const;
const SHOT_VIEWPORTS: readonly Viewport[] = [{ name: "1280", width: 1440, height: 900, mobile: false }, { name: "390", width: 390, height: 844, mobile: true }];

const read = (p: string): unknown => parseJson(readFileSync(p, "utf8"), p);
const posix = (p: string): string => p.split(sep).join("/");
const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

export interface KitBuild { readonly dir: string; readonly modules: readonly string[]; readonly screens: readonly string[]; readonly typecheck: { readonly ok: boolean; readonly output: string }; readonly page: string }

/** Writes the kit modules, the host entry, the door shim and both tsconfigs; typechecks; bundles. */
export function buildKit(app: string): KitBuild {
  const src = join(ROOT, "examples", app);
  const dir = join(ROOT, ".out", "kit", app);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const need of [join(SANDBOX, "react"), join(SANDBOX, ".bin", "esbuild"), join(UI, "siso-atoms", "src", "actions.tsx")]) if (!existsSync(need)) throw new Error(`missing ${need} (run npm run kit:sandbox; set SISO_UI_SRC)`);
  const edgRaw = read(join(src, "edg.json"));
  const edg = parseEdg(edgRaw);
  const specs = readdirSync(join(src, "screens")).filter((f) => f.endsWith(".spec.json")).sort().map((f) => read(join(src, "screens", f)));
  const kitSpecs = specs.filter((s) => typeof s === "object" && s !== null && "organ" in s && KIT_ORGANS.some((o) => o === s.organ));
  if (kitSpecs.length === 0) throw new Error(`${app}: no screen uses a kit organ (${KIT_ORGANS.join(", ")})`);
  if (UI === "") throw new Error("set SISO_UI_SRC to <monorepo>/packages/ui/packages");
  const modules: string[] = [];
  const screens: string[] = [];
  const mounts: string[] = [];
  for (const spec of kitSpecs) {
    const id = typeof spec === "object" && spec !== null && "id" in spec ? String(spec.id) : "screen";
    const entity = typeof spec === "object" && spec !== null && "entity" in spec ? String(spec.entity) : "";
    const name = pascal(id);
    writeFileSync(join(dir, `${name}.kit.tsx`), compileScreenToKit(spec, edg));
    modules.push(`${name}.kit.tsx`);
    screens.push(id);
    mounts.push(`import { ${name} } from "./${name}.kit.tsx";\nmount(${JSON.stringify(id)}, <${name} rows={Promise.resolve(data[${JSON.stringify(entity)}] ?? [])} grants={grants} send={send} />);`);
  }
  writeFileSync(join(dir, "atoms-door.ts"), `// Door shim: the real @siso/atoms leaf modules from the live checkout (read-only).\n${ATOM_LEAVES.map((l) => `export * from ${JSON.stringify(join(UI, "siso-atoms", "src", `${l}.tsx`))};`).join("\n")}\n`);
  writeFileSync(join(dir, "main.tsx"), `// Host for the kit build (not organ output): theme tokens, twin data, one root per screen.
import { Suspense } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { setSisoTokenSet } from "@siso/ui/tokens";
import { parseDataset, parseEdg } from "@siso/ui-bank/compiler";
import type { Capability } from "@siso/ui-bank/contract";
import edgJson from ${JSON.stringify(join(src, "edg.json"))};
import dataJson from ${JSON.stringify(join(src, "data.json"))};

setSisoTokenSet(document.documentElement, "hub", "dark");
const edg = parseEdg(edgJson);
const data = parseDataset(dataJson, edg);
const grants: ReadonlySet<Capability> = new Set(edg.capabilities);
const send = async (): Promise<void> => {};
function mount(id: string, element: ReactElement): void {
  const host = document.querySelector<HTMLElement>("[data-kit-root=" + JSON.stringify(id) + "]");
  if (host === null) throw new Error("no root for " + id);
  createRoot(host).render(<Suspense fallback={<p role="status">Loading…</p>}>{element}</Suspense>);
}
${mounts.join("\n")}
`);
  const sisoPaths = {
    "@siso/ui/atoms": ["./atoms-door.ts"],
    "@siso/ui/tokens": [join(UI, "siso-ui", "src", "tokens.ts")],
    "@siso/tokens": [join(UI, "siso-tokens", "src", "index.ts")],
    "@siso/ui-bank/*": [join(ROOT, "packages", "*", "index.ts")],
  };
  // Pass A uses the kit's own compiler flags (strict, like apps/bench) and must be clean everywhere. Pass B adds this
  // repo's stricter flags; only errors inside the generated files count there (the live kit is not ours to fix).
  const base = { target: "ES2022", lib: ["ES2023", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx", strict: true, allowImportingTsExtensions: true, resolveJsonModule: true, noEmit: true, skipLibCheck: true, types: [] };
  const strict = { noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true, noUnusedLocals: true, noUnusedParameters: true, noImplicitReturns: true };
  const typePaths = { ...sisoPaths, "*": [join(SANDBOX, "@types", "*"), join(SANDBOX, "*")] };
  writeFileSync(join(dir, "tsconfig.json"), `${JSON.stringify({ compilerOptions: { ...base, paths: typePaths }, files: ["main.tsx", ...modules] }, null, 2)}\n`);
  writeFileSync(join(dir, "tsconfig.strict.json"), `${JSON.stringify({ compilerOptions: { ...base, ...strict, paths: typePaths }, files: modules }, null, 2)}\n`);
  writeFileSync(join(dir, "tsconfig.bundle.json"), `${JSON.stringify({ compilerOptions: { ...base, paths: sisoPaths } }, null, 2)}\n`);
  const tsc = (config: string): string => { const r = spawnSync(process.execPath, [join(ROOT, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, config)], { encoding: "utf8" }); return `${r.stdout}${r.stderr}`.trim(); };
  const passA = tsc("tsconfig.json");
  const passB = tsc("tsconfig.strict.json").split("\n").filter((l) => /error TS/.test(l));
  const ours = passB.filter((l) => modules.some((m) => l.startsWith(m) || l.includes(`/${m}(`)));
  const theirs = passB.filter((l) => !ours.includes(l));
  const typecheck = { ok: passA === "" && ours.length === 0, output: [passA === "" ? "pass A (kit flags, strict): 0 errors" : `pass A (kit flags, strict):\n${passA}`, `pass B (repo flags): ${ours.length} error(s) in generated modules${ours.length > 0 ? `\n${ours.join("\n")}` : ""}; ${theirs.length} inside live @siso/ui sources (reported, not ours)`, ...theirs.map((l) => `  live: ${l.replace(/^.*packages\/ui\/packages\//, "")}`)].join("\n") };
  // Bundle: page JS + kit CSS (the live @siso/tokens and @siso/atoms stylesheets).
  // The token stylesheets minus fonts.css (its woff2 assets are not in the checkout); system fonts stand in.
  writeFileSync(join(dir, "kit.css"), `@layer theme, base, workbench, components, utilities;\n${["siso.css", "tokens.css", "source-themes.css"].map((f) => `@import ${JSON.stringify(join(UI, "siso-tokens", f))};`).join("\n")}\n@import ${JSON.stringify(join(UI, "siso-atoms", "styles.css"))};\nhtml,body{margin:0;background:var(--background,#1b1b19);color:var(--foreground,#ecece8);font-family:var(--siso-font-sans,"Inter",system-ui,sans-serif)}\n.kit-page{max-width:1600px;margin:0 auto;padding:24px clamp(12px,3vw,32px);display:grid;gap:20px}\n.kit-head .eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted-foreground,#9e9e9e)}.kit-head h1{margin:4px 0 0;font-size:clamp(24px,3vw,36px);letter-spacing:-.035em}\n.kit-foot{color:var(--muted-foreground,#9e9e9e);font-size:12px}\n`);
  const esbuild = join(SANDBOX, ".bin", "esbuild");
  const env = { ...process.env, NODE_PATH: SANDBOX };
  execFileSync(esbuild, [join(dir, "main.tsx"), "--bundle", "--minify", "--format=esm", `--tsconfig=${join(dir, "tsconfig.bundle.json")}`, "--jsx=automatic", "--define:process.env.NODE_ENV=\"production\"", `--outfile=${join(dir, "page", "app.js")}`, "--log-level=warning"], { env, stdio: "inherit" });
  execFileSync(esbuild, [join(dir, "kit.css"), "--bundle", "--minify", "--loader:.woff2=file", "--loader:.woff=file", "--loader:.ttf=file", `--outfile=${join(dir, "page", "app.css")}`, "--log-level=warning"], { env, stdio: "inherit" });
  const page = `${app}.kit.html`;
  const title = kitSpecs.map((s) => (typeof s === "object" && s !== null && "title" in s ? String(s.title) : "")).join(" · ");
  writeFileSync(join(dir, "page", page), `<!doctype html>
<html lang="en" class="dark" data-siso-theme="dark">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="generator" content="siso-ui-bank kit target">
<title>${escapeHtml(title)} · ${escapeHtml(edg.name)} (kit build)</title><link rel="stylesheet" href="app.css"></head>
<body><div class="kit-page">
<header class="kit-head" role="banner"><span class="eyebrow">${escapeHtml(edg.name)} · compiled from a ${escapeHtml(String(readFileSync(join(src, "screens", readdirSync(join(src, "screens")).filter((f) => f.endsWith(".spec.json")).sort()[0] ?? ""), "utf8").trim().split("\n").length))}-line spec</span><h1>${escapeHtml(title)}</h1></header>
<main id="main">${kitSpecs.map((s) => `<div data-kit-root="${escapeHtml(typeof s === "object" && s !== null && "id" in s ? String(s.id) : "")}"></div>`).join("")}</main>
<footer class="kit-foot" role="contentinfo">siso-ui-bank kit target · organs render with @siso/ui atoms + tokens</footer>
</div><script type="module" src="app.js"></script></body></html>
`);
  return { dir, modules, screens, typecheck, page };
}

/** One screenshot of any URL in a fresh context; waits for `ready` (a CSS selector) when given. */
async function shoot(browser: Browser, url: string, vp: Viewport, file: string, ready: string): Promise<void> {
  const { cdp } = browser;
  const { browserContextId } = await cdp.send<{ browserContextId: string }>("Target.createBrowserContext", { disposeOnDetach: true });
  const { targetId } = await cdp.send<{ targetId: string }>("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await cdp.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
  const send = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) => cdp.send<T>(method, params, sessionId);
  try {
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    const loaded = cdp.waitFor("Page.loadEventFired", sessionId, 30_000);
    await send("Page.navigate", { url });
    await loaded;
    for (let i = 0; i < 120; i += 1) {
      const r = await send<{ result?: { value?: unknown } }>("Runtime.evaluate", { expression: `!!document.querySelector(${JSON.stringify(ready)})`, returnByValue: true });
      if (r.result?.value === true) break;
      await pause(250);
    }
    await pause(800);
    const shot = await send<{ data: string }>("Page.captureScreenshot", { format: "png", fromSurface: true });
    writeFileSync(file, Buffer.from(shot.data, "base64"));
  } finally {
    await cdp.send("Target.closeTarget", { targetId }).catch(() => undefined);
    await cdp.send("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
  }
}

const line = (r: JudgedRun): string => `${r.pass ? "PASS" : "FAIL"} ${r.page || "(live)"} @${r.viewport} overflow=${r.metrics.horizontalOverflowPx}px console=${r.metrics.consoleErrors} page=${r.metrics.pageErrors} clipped=${r.metrics.clippedInteractiveCount} aria=${r.metrics.ariaMissingLabels} contrast=${r.metrics.contrastFailures} tab=${r.metrics.keyboardReachableCount}/${r.metrics.interactiveCount}${r.failures.length > 0 ? `\n    - ${r.failures.join("\n    - ")}` : ""}`;

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const app = args[0];
  if (app === undefined) { process.stderr.write("usage: node bin/kit.ts <app> [--before <url>] [--skip-shots]\n"); return 2; }
  const beforeIdx = args.indexOf("--before");
  const before = beforeIdx >= 0 ? args[beforeIdx + 1] : undefined;
  const build = buildKit(app);
  process.stdout.write(`kit: ${build.modules.join(", ")} -> ${relative(ROOT, build.dir)}\n`);
  process.stdout.write(`kit typecheck vs live @siso/ui (${UI}): ${build.typecheck.ok ? "ok" : `FAILED\n${build.typecheck.output}`}\n`);
  if (!build.typecheck.ok) return 1;
  const pageDir = join(build.dir, "page");
  const crucible = await runPages(pageDir, [build.page], join(build.dir, "crucible"));
  for (const r of crucible.runs) process.stdout.write(`crucible ${line(r)}\n`);
  if (args.includes("--skip-shots")) return crucible.receipt.pass ? 0 : 1;
  const shots = join(build.dir, "review");
  mkdirSync(shots, { recursive: true });
  const server = await serveDir(pageDir);
  const twin = await serveDir(join(ROOT, ".out", "examples", app));
  const browser = await launchChrome();
  const beforeRuns: JudgedRun[] = [];
  try {
    for (const vp of SHOT_VIEWPORTS) {
      await shoot(browser, `${server.origin}/${build.page}`, vp, join(shots, `after-kit-${vp.width}.png`), "[data-organ=record-table] tbody tr");
      const first = build.screens[0];
      if (first !== undefined && existsSync(join(ROOT, ".out", "examples", app, `${first}.html`))) await shoot(browser, `${twin.origin}/${first}.html`, vp, join(shots, `after-html-${vp.width}.png`), "tbody tr");
      if (before !== undefined) await shoot(browser, before, vp, join(shots, `before-${vp.width}.png`), "tbody tr");
    }
    if (before !== undefined) {
      const u = new URL(before);
      for (const vp of [{ name: "390", width: 390, height: 844, mobile: true }, { name: "1280", width: 1280, height: 800, mobile: false }] as const) beforeRuns.push(judge(await runPage(browser, u.origin, u.pathname.slice(1), vp, shots)));
      for (const r of beforeRuns) process.stdout.write(`crucible (before, live) ${line(r)}\n`);
    }
  } finally {
    await browser.close();
    await server.close();
    await twin.close();
  }
  const cell = (file: string, label: string): string => existsSync(join(shots, file)) ? `<figure><figcaption>${escapeHtml(label)}</figcaption><a href="${file}"><img src="${file}" alt="${escapeHtml(label)}" loading="lazy"></a></figure>` : `<figure><figcaption>${escapeHtml(label)}</figcaption><p>not captured</p></figure>`;
  const runRows = [...beforeRuns.map((r) => ["before (live)", r] as const), ...crucible.runs.map((r) => ["after (kit)", r] as const)]
    .map(([who, r]) => `<tr><td>${who}</td><td>${r.viewport}</td><td>${r.pass ? "PASS" : "FAIL"}</td><td>${r.metrics.horizontalOverflowPx}px</td><td>${r.metrics.consoleErrors + r.metrics.pageErrors}</td><td>${r.metrics.clippedInteractiveCount}</td><td>${r.metrics.ariaMissingLabels}</td><td>${r.metrics.contrastFailures}</td><td>${r.metrics.keyboardReachableCount}/${r.metrics.interactiveCount}</td></tr>`).join("");
  const report = existsSync(join(ROOT, "examples", app, "REPORT.md")) ? readFileSync(join(ROOT, "examples", app, "REPORT.md"), "utf8") : "";
  writeFileSync(join(shots, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(app)}: before vs after (kit target)</title>
<style>body{margin:0;font:14px/1.5 system-ui,sans-serif;background:#111;color:#eee}main{padding:24px;display:grid;gap:24px}h1{margin:0}h2{margin:8px 0}
.row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:start}.row.phone{grid-template-columns:repeat(3,minmax(0,390px))}
figure{margin:0;background:#1b1b1b;border:1px solid #333;border-radius:10px;overflow:hidden}figcaption{padding:8px 12px;font-weight:600;border-bottom:1px solid #333}img{display:block;width:100%;height:auto}
table{border-collapse:collapse}td,th{border:1px solid #333;padding:4px 8px;text-align:left}pre{white-space:pre-wrap;background:#1b1b1b;border:1px solid #333;border-radius:10px;padding:16px;max-width:110ch}</style></head>
<body><main><h1>${escapeHtml(app)}: hand-written (live) vs compiled</h1>
<p>Before: ${before === undefined ? "not captured" : `<a href="${escapeHtml(before)}">${escapeHtml(before)}</a>`}. After (kit): the screen spec compiled by <code>compileScreenToKit</code>, rendered with live <code>@siso/ui</code> atoms + tokens. After (HTML): the same spec through the Bank's own HTML emitter (obsidian-studio DNA).</p>
<h2>1440 × 900</h2><div class="row">${cell("before-1440.png", "Before · live hand-written")}${cell("after-kit-1440.png", "After · kit target (@siso/ui)")}${cell("after-html-1440.png", "After · Bank HTML emitter")}</div>
<h2>390 × 844</h2><div class="row phone">${cell("before-390.png", "Before · live hand-written")}${cell("after-kit-390.png", "After · kit target (@siso/ui)")}${cell("after-html-390.png", "After · Bank HTML emitter")}</div>
<h2>Crucible (390×844 + 1280×800)</h2><table><thead><tr><th>page</th><th>viewport</th><th>verdict</th><th>overflow</th><th>errors</th><th>clipped</th><th>AX unnamed</th><th>contrast fails</th><th>Tab reach</th></tr></thead><tbody>${runRows}</tbody></table>
<h2>Report</h2><pre>${escapeHtml(report)}</pre></main></body></html>
`);
  process.stdout.write(`review: ${posix(join(shots, "index.html"))}\n`);
  return crucible.receipt.pass ? 0 : 1;
}

if (import.meta.main === true) {
  main().then((code) => { process.exitCode = code; }, (error: unknown) => {
    process.stderr.write(`kit: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 2;
  });
}
