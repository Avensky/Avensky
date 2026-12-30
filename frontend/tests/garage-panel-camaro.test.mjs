import assert from "node:assert/strict";
import test from "node:test";
import { camaroStripes, matchesCamaroStripe } from "../src/vehicles/cosmetics/camaroStripes.ts";
import { heroAppearanceForSave, normalizeHeroAppearance } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { whiteRally } from "../src/vehicles/cosmetics/hoodOptions.ts";

test("the original white rally stays first and the Camaro offers seven distinct looks", () => {
  assert.equal(camaroStripes.length, 7);
  assert.equal(camaroStripes[0].id, "white-rally");
  assert.deepEqual(camaroStripes[0].style, whiteRally);
  assert.equal(new Set(camaroStripes.map(look => look.id)).size, camaroStripes.length);
  assert.equal(new Set(camaroStripes.map(look => look.name)).size, camaroStripes.length);
  const whites = camaroStripes.filter(({ style }) => style.body === whiteRally.body);
  assert.deepEqual(new Set(whites.map(({ style }) => style.hoodArt)), new Set(["rally", "center", "heritage", "spear"]));
  assert.equal(new Set(camaroStripes.map(({ style }) => style.body)).size, 4);
});

test("White Spear pairs hood and deck only on the Camaro and preserves old hood-only saves", () => {
  const { style } = camaroStripes.find(item => item.id === "white-spear");
  const wire = heroAppearanceForSave(style, "camaro");
  assert.equal(wire.hoodArt, "spear");
  assert.equal(wire.hoodAccent, whiteRally.hoodAccent);
  assert.equal(wire.trunkArt, "spear");
  assert.equal(wire.trunkAccent, "#c51226");
  assert.equal(wire.trunkAccent, wire.hoodAccent);
  assert.equal(normalizeHeroAppearance(wire).hoodArt, "spear");
  assert.equal(normalizeHeroAppearance(wire, "brz").hoodArt, "factory");
  assert.equal(normalizeHeroAppearance(wire, "brz").trunkArt, "factory");
  assert.equal(normalizeHeroAppearance({ hoodArt:"spear" }, "camaro").trunkArt, "factory");
});

const hardware = {
  seats: "red", hoodShell: "power", hoodVents: "extractors", rimStyle: "mesh", rimColor: "#242424",
  plateText: "PILOT", plateColor: "#191919", plateInk: "#ffeecc",
};
const oldPaint = {
  wrap: "velvet-bite", wrapCrop: "circle", hoodCrop: "portrait", trunkCrop: "diamond",
  hoodColor: "#ffcc00", trunkColor: "#ffcc00", roofColor: "#ffcc00", mirrorCapsColor: "#ffcc00",
  leftDoorColor: "#ffcc00", rightDoorColor: "#ffcc00", frontBumperColor: "#ffcc00", rearBumperColor: "#ffcc00",
};
for (const { id, style } of camaroStripes) {
  test(id + " replaces old paint and keeps independent options through save and reload", () => {
    for (const roofStyle of ["factory", "solid"]) {
      const options = { ...hardware, roofStyle };
      const before = normalizeHeroAppearance({
        ...options, ...oldPaint, hoodArt: "lone-wolf", trunkArt: "velvet-bite",
        hoodAccent: "#1177ff", trunkAccent: "#33ff44",
      }, "camaro");
      const saved = heroAppearanceForSave({ ...before, ...style }, "camaro");
      const current = normalizeHeroAppearance(saved, "camaro");
      for (const key of Object.keys(oldPaint)) {
        const paint = key === "roofColor" || key === "mirrorCapsColor" ? style[key] : "factory";
        if (paint === "factory") assert.ok(!(key in saved), key);
        assert.equal(current[key], paint, key);
      }
      for (const [key, value] of Object.entries(options)) assert.equal(current[key], value, key);
      for (const key of ["body", "finish", "metallic"]) assert.equal(current[key], style[key], key);
      for (const panel of ["hood", "trunk"]) {
        assert.equal(current[panel + "Art"], style[panel + "Art"]);
        assert.equal(current[panel + "Accent"], style[panel + "Accent"]);
      }
      const selected = camaroStripes.filter(look => matchesCamaroStripe(current, look.style));
      assert.deepEqual(selected.map(look => look.id), [id]);
      for (const [key, value] of Object.entries({
        body: "#ffcc00", hoodArt: "factory", trunkArt: style.trunkArt === "factory" ? "rally" : "factory",
        hoodAccent: "#1177ff",
        trunkAccent: "#1177ff", leftDoorColor: "#1177ff", wrap: "lone-wolf", finish: "matte",
        metallic: 1, roofColor: "#1177ff", mirrorCapsColor: "#1177ff",
      })) {
        assert.equal(matchesCamaroStripe({ ...current, [key]: value }, style), false, key);
      }
    }
  });
}
