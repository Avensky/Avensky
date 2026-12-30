import assert from "node:assert/strict";
import test from "node:test";
import { camaroStripes, matchesCamaroStripe } from "../src/vehicles/cosmetics/camaroStripes.ts";
import { heroAppearanceForSave, normalizeHeroAppearance } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { whiteRally } from "../src/vehicles/cosmetics/hoodOptions.ts";

test("the original white rally stays first and the Camaro offers six distinct looks", () => {
  assert.equal(camaroStripes.length, 6);
  assert.equal(camaroStripes[0].id, "white-rally");
  assert.deepEqual(camaroStripes[0].style, whiteRally);
  assert.equal(new Set(camaroStripes.map(look => look.id)).size, 6);
  assert.equal(new Set(camaroStripes.map(look => look.name)).size, 6);
  const whites = camaroStripes.filter(({ style }) => style.body === whiteRally.body);
  assert.deepEqual(new Set(whites.map(({ style }) => style.hoodArt)), new Set(["rally", "center", "heritage"]));
  assert.equal(new Set(camaroStripes.map(({ style }) => style.body)).size, 4);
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
        assert.equal(current[panel + "Art"], style.hoodArt);
        assert.equal(current[panel + "Accent"], whiteRally.hoodAccent);
      }
      const selected = camaroStripes.filter(look => matchesCamaroStripe(current, look.style));
      assert.deepEqual(selected.map(look => look.id), [id]);
      for (const [key, value] of Object.entries({
        body: "#ffcc00", hoodArt: "factory", trunkArt: "factory", hoodAccent: "#1177ff",
        trunkAccent: "#1177ff", leftDoorColor: "#1177ff", wrap: "lone-wolf", finish: "matte",
        metallic: 1, roofColor: "#1177ff", mirrorCapsColor: "#1177ff",
      })) {
        assert.equal(matchesCamaroStripe({ ...current, [key]: value }, style), false, key);
      }
    }
  });
}
