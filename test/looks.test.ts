import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AA_TEXT, DnaError, LOOK_IDS, contrastRatio, emitCss, isLookId, look, lookSpec, parseBrandDna, parseLooks } from "../packages/dna/index.ts";
import { compileApp, resolveBrand } from "../packages/compiler/index.ts";
import { chipTone } from "../packages/organs/index.ts";

describe("UI Hub's looks as brands", () => {
  it("every look compiles, and its words, links, chips and buttons can all be read", () => {
    assert.ok(LOOK_IDS.length >= 130, String(LOOK_IDS.length));
    for (const id of LOOK_IDS) {
      const { colors: c, contrast } = look(id);
      assert.ok(contrast.every((x) => x.pass), id);
      for (const [words, ground] of [[c.ink, c.canvas], [c.muted, c.raised], [c.accent, c.surface], [c["on-fill"], c.fill], [c.positive, c["positive-soft"]], [c.negative, c["negative-soft"]], [c.caution, c["caution-soft"]]] as const) {
        assert.ok(contrastRatio(words, ground) >= AA_TEXT, `${id}: ${words} on ${ground}`);
      }
    }
  });
  it("keeps the look's own button colour, corners and panels", () => {
    const { colors, radius } = look("stripe");
    assert.deepEqual([colors.fill, colors["on-fill"], colors.surface, radius.control], ["#533afd", "#ffffff", "#f6f9fc", "8px"]);
    assert.equal(lookSpec("linear.app").id, "linear-app");
    assert.equal(lookSpec("linear.app").name, "In the style of Linear");
    assert.match(emitCss(look("linear.app")), /color-scheme: dark/);
  });
  it('is chosen in brand.json with { "look": "<id>" }, and is a plain brand underneath', () => {
    assert.equal(resolveBrand({ look: "stripe" }).id, "stripe");
    assert.deepEqual(parseBrandDna(JSON.parse(JSON.stringify(lookSpec("stripe")))), lookSpec("stripe"));
    assert.throws(() => resolveBrand({ look: "nobody" }), DnaError);
    assert.ok(!isLookId("nobody") && !isLookId(null));
    assert.throws(() => compileApp({ edg: {}, brand: { look: "stripe", accent: "#fff" }, screens: [] }));
  });
  it("refuses a row with no name or a broken colour", () => {
    assert.throws(() => parseLooks({ looks: [{ i: "x" }] }), /an id and a name/);
    assert.throws(() => parseLooks({ looks: [{ i: "x", n: "X", c: "red" }] }), /#rrggbb/);
    assert.throws(() => parseLooks([]), DnaError);
  });
});

describe("status words", () => {
  it("take the colour they mean, and none when they do not say", () => {
    assert.deepEqual(["cleared", "In progress", "one_way_door", "no-show", "casting"].map(chipTone), ["positive", "caution", "negative", "negative", "muted"]);
  });
});
