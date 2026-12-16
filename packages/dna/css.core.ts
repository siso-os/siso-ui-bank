// Deterministic CSS from a compiled DesignDna: custom properties, a reset, layout primitives and shared controls.
// Components read only var(--ui-*) tokens, so one stylesheet serves every brand.
import { COLOR_TOKENS } from "./brand.core.ts";
import type { DesignDna } from "./brand.core.ts";

/** The `:root` block of custom properties, one per line, in a fixed order. */
export function emitTokens(dna: DesignDna): string {
  const lines: string[] = [];
  for (const t of COLOR_TOKENS) lines.push(`--ui-${t}: ${dna.colors[t]};`);
  lines.push(
    `--ui-font-display: ${dna.fonts.display};`,
    `--ui-font-body: ${dna.fonts.body};`,
    `--ui-font-mono: ${dna.fonts.mono};`,
    `--ui-display-weight: ${dna.fonts.displayWeight};`,
    `--ui-tracking: ${dna.fonts.tracking};`,
    `--ui-label-case: ${dna.fonts.labelCase};`,
  );
  dna.type.forEach((size, i) => lines.push(`--ui-step-${i - 1 < 0 ? "n1" : i - 1}: ${size};`));
  dna.space.forEach((size, i) => lines.push(`--ui-space-${i + 1}: ${size};`));
  lines.push(
    `--ui-control: ${dna.control};`,
    `--ui-row: ${dna.rowHeight};`,
    `--ui-gutter: ${dna.gutter};`,
    `--ui-radius-control: ${dna.radius.control};`,
    `--ui-radius-card: ${dna.radius.card};`,
    `--ui-radius-inner: ${dna.radius.inner};`,
    `--ui-radius-chip: ${dna.radius.chip};`,
    `--ui-border-width: ${dna.borderWidth};`,
    `--ui-card-border: ${dna.cardBorder === "none" ? "0px solid transparent" : `${dna.borderWidth} solid var(--ui-${dna.cardBorder})`};`,
    `--ui-shadow-card: ${dna.shadow.card};`,
    `--ui-shadow-overlay: ${dna.shadow.overlay};`,
    `--ui-duration: ${dna.motion.duration};`,
    `--ui-micro-hover: ${dna.motion.microHover};`,
    `--ui-tactile-press: ${dna.motion.tactilePress};`,
    `--ui-popover-enter: ${dna.motion.popoverEnter};`,
    `--ui-frequent-action: ${dna.motion.frequentAction};`,
    `--ui-easing: ${dna.motion.easing};`,
  );
  return `:root {\n  color-scheme: ${dna.polarity};\n${lines.map((l) => `  ${l}`).join("\n")}\n}\n`;
}

const BASE = `*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
body { margin: 0; min-height: 100vh; background: var(--ui-canvas); color: var(--ui-ink); font-family: var(--ui-font-body); font-size: var(--ui-step-0); line-height: 1.5; text-wrap: pretty; }
h1, h2, h3, h4, p, figure, dl, dd { margin: 0; }
h1, h2, h3, h4 { text-wrap: balance; }
h1, h2, h3 { font-family: var(--ui-font-display); font-weight: var(--ui-display-weight); letter-spacing: var(--ui-tracking); line-height: 1.15; overflow-wrap: anywhere; }
h1 { font-size: var(--ui-step-4); } h2 { font-size: var(--ui-step-2); } h3 { font-size: var(--ui-step-1); }
button, input, select, textarea { font: inherit; color: inherit; }
a { color: var(--ui-accent); }
:focus-visible { outline: 3px solid var(--ui-focus); outline-offset: 2px; }
[hidden] { display: none !important; }
.ui-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.ui-skip { position: absolute; left: var(--ui-space-2); top: -100px; background: var(--ui-accent); color: var(--ui-on-accent); padding: var(--ui-space-2) var(--ui-space-3); border-radius: var(--ui-radius-control); z-index: 100; }
.ui-skip:focus { top: var(--ui-space-2); }
.ui-shell { display: grid; grid-template-rows: auto 1fr auto; min-height: 100vh; }
.ui-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--ui-space-3); padding: var(--ui-space-4) max(var(--ui-gutter), calc((100% - 1280px) / 2 + var(--ui-gutter))); border-bottom: var(--ui-border-width) solid var(--ui-line); background: var(--ui-surface); }
.ui-header .ui-eyebrow { display: block; }
.ui-eyebrow { font-size: var(--ui-step-n1); color: var(--ui-muted); text-transform: var(--ui-label-case); letter-spacing: 0.08em; }
.ui-nav { display: flex; flex-wrap: wrap; gap: var(--ui-space-1); }
.ui-nav a { padding: var(--ui-space-1) var(--ui-space-3); border-radius: var(--ui-radius-chip); color: var(--ui-ink); text-decoration: none; }
.ui-nav a[aria-current="page"] { background: var(--ui-accent-soft); color: var(--ui-ink); font-weight: 600; }
.ui-main { width: 100%; max-width: 1280px; margin: 0 auto; padding: var(--ui-gutter); display: grid; gap: var(--ui-gutter); align-content: start; }
.ui-main > * { min-width: 0; }
.ui-footer { padding: var(--ui-space-3) max(var(--ui-gutter), calc((100% - 1280px) / 2 + var(--ui-gutter))); color: var(--ui-muted); font-size: var(--ui-step-n1); border-top: var(--ui-border-width) solid var(--ui-line); }
.ui-card { background: var(--ui-surface); border: var(--ui-card-border); border-radius: var(--ui-radius-card); box-shadow: var(--ui-shadow-card); padding: var(--ui-space-4); }
.ui-toolbar { display: flex; flex-wrap: wrap; gap: var(--ui-space-2); align-items: center; justify-content: space-between; }
.ui-row { display: flex; flex-wrap: wrap; gap: var(--ui-space-2); align-items: center; }
.ui-toolbar > .ui-row { align-items: flex-end; }
.ui-btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--ui-space-1); min-height: var(--ui-control); padding: 0 var(--ui-space-4); border-radius: var(--ui-radius-control); border: var(--ui-border-width) solid var(--ui-line-strong); background: var(--ui-raised); color: var(--ui-ink); cursor: pointer; font-weight: 600; transition: transform var(--ui-duration) var(--ui-easing), background-color var(--ui-micro-hover); }
.ui-btn:hover { background: var(--ui-accent-soft); }
.ui-btn:active { transform: scale(0.975); transition: transform var(--ui-tactile-press); }
.ui-btn[disabled], .ui-btn[aria-disabled="true"] { cursor: not-allowed; opacity: 0.55; }
.ui-btn--primary { background: var(--ui-accent); color: var(--ui-on-accent); border-color: var(--ui-accent); }
.ui-btn--primary:hover { background: var(--ui-accent); filter: brightness(1.08); }
.ui-btn--danger { color: var(--ui-negative); }
.ui-input, .ui-select, .ui-textarea { width: 100%; min-height: var(--ui-control); padding: 0 var(--ui-space-3); border-radius: var(--ui-radius-control); border: 1px solid var(--ui-line-strong); background: var(--ui-canvas); color: var(--ui-ink); }
.ui-textarea { padding: var(--ui-space-2) var(--ui-space-3); min-height: calc(var(--ui-control) * 2); border-radius: min(var(--ui-radius-control), 16px); }
.ui-input[aria-invalid="true"], .ui-select[aria-invalid="true"], .ui-textarea[aria-invalid="true"] { border-color: var(--ui-negative); }
.ui-label { display: grid; gap: var(--ui-space-1); font-weight: 600; font-size: var(--ui-step-n1); text-transform: var(--ui-label-case); letter-spacing: 0.04em; }
.ui-hint { color: var(--ui-muted); font-size: var(--ui-step-n1); }
.ui-error { color: var(--ui-negative); font-size: var(--ui-step-n1); font-weight: 600; }
.ui-pill { display: inline-flex; align-items: center; gap: var(--ui-space-1); min-height: calc(var(--ui-control) - 8px); padding: 0 var(--ui-space-3); border-radius: var(--ui-radius-chip); border: 1px solid var(--ui-line-strong); background: var(--ui-surface); color: var(--ui-ink); cursor: pointer; font-size: var(--ui-step-n1); font-weight: 600; }
.ui-pill[aria-pressed="true"] { background: var(--ui-accent); color: var(--ui-on-accent); border-color: var(--ui-accent); }
.ui-badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px var(--ui-space-2); border-radius: var(--ui-radius-chip); border: 1px solid currentColor; font-size: var(--ui-step-n1); font-weight: 700; white-space: nowrap; text-transform: var(--ui-label-case); letter-spacing: 0.03em; }
.ui-tone-positive { color: var(--ui-positive); } .ui-tone-negative { color: var(--ui-negative); } .ui-tone-caution { color: var(--ui-caution); } .ui-tone-accent { color: var(--ui-accent); } .ui-tone-muted { color: var(--ui-muted); }
.ui-money, .ui-kpi-value, .ui-num, .ui-cell-num, [data-minor], [data-numeric] { font-variant-numeric: tabular-nums; }
.ui-num { font-family: var(--ui-font-mono); white-space: nowrap; }
.ui-state { padding: var(--ui-space-6) var(--ui-space-4); text-align: center; color: var(--ui-muted); }
.ui-live { min-height: 1.5em; color: var(--ui-muted); font-size: var(--ui-step-n1); }
.ui-slot { border: 1px dashed var(--ui-line-strong); border-radius: var(--ui-radius-card); padding: var(--ui-space-3); color: var(--ui-muted); font-size: var(--ui-step-n1); }
@media (max-width: 640px) {
  .ui-header { padding: var(--ui-space-3); }
  .ui-main { padding: var(--ui-space-3); gap: var(--ui-space-3); }
  h1 { font-size: min(var(--ui-step-3), 10vw); }
}
@media (prefers-reduced-motion: reduce) {
  :root { --ui-duration: 0ms; --ui-micro-hover: 0ms; --ui-tactile-press: 0ms; --ui-popover-enter: 0ms; }
  .ui-btn:active { transform: none; }
  *, *::before, *::after { transition-duration: 0ms !important; animation-duration: 0ms !important; }
}
`;

/** Tokens + reset + layout + shared controls. Byte-identical for the same DNA. */
export function emitCss(dna: DesignDna): string {
  return `/* siso-ui-bank DNA: ${dna.id} (${dna.polarity}) */\n${emitTokens(dna)}${dna.polarity === "dark" ? "body { -webkit-font-smoothing: antialiased; }\n" : ""}${BASE}`;
}
