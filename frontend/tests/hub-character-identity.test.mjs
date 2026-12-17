import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const uri = {
  body: "male", skin: "#bd8d72", hair: "#302522", hairStyle: "short",
  headwear: "none", headwearColor: "#193e39", top: "#31564e", bottom: "#27313c",
};
const inez = {
  body: "female", skin: "#b77e5f", hair: "#282222", hairStyle: "short",
  headwear: "none", headwearColor: "#315b55", top: "#386c61", bottom: "#28323a",
};
const savedVesper = {
  id: "mara-vega", outfit: "shop-crew", identity: "nonbinary", prop: "shop-bag",
  appearance: {
    hair: "Space_Buns", hair_color: "copper", hair_palette: {
      base: "#8e362a", roots: "#4c2321", highlights: "#d4693e", tips: "#b85331",
      highlightStrength: .46, tipBlend: .72,
    },
    skin: "warm", headwear: "hat", color: "#433949", accent: "#deaf77",
    face_shape: "vesper-soft-contour", glasses: "round", makeup: "berry",
    personality: "friendly", item_colors: { "shop-crew:skirt": { color: "#24283c", accent: "#b7834f" } },
  },
};
const savedRook = {
  id: "jules-okafor", outfit: "race-crew", identity: "male",
  appearance: { hair: "natural", hair_color: "soft-black", skin: "deep", headwear: "none", color: "#173d54" },
};

function freeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

test("hub hero identities retain saved appearances and independent authored NPCs", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { hubCharacterChoice, hubCharacterLook, hubNpcCharacter } = await vite.ssrLoadModule("/src/game/hub/hubCharacterLook.ts");
    const { clothingColors } = await vite.ssrLoadModule("/src/game/characters/clothingPieces.ts");
    const { appearanceHairPalette } = await vite.ssrLoadModule("/src/game/characters/fittedWardrobe/hairColors.ts");

    await t.test("a confirmed full appearance wins over local and coarse alternatives without losing saved fields", () => {
      const authoritative = freeze(structuredClone(savedVesper));
      const local = freeze(structuredClone(savedRook));
      const before = structuredClone(authoritative);
      const choice = hubCharacterChoice({ authoritative, local, appearance: uri });
      assert.equal(choice, authoritative, "the complete authoritative choice survives instead of a reconstructed silhouette");
      assert.equal(hubCharacterChoice({ authoritative: local, local: authoritative, appearance: inez }), local);
      const look = hubCharacterLook(choice);
      assert.equal(look.character.id, "mara-vega");
      assert.equal(look.outfit.id, "shop-crew");
      assert.equal(look.appearance.hair, "Space_Buns");
      assert.equal(look.hair, "#8e362a");
      assert.deepEqual(appearanceHairPalette(look.appearance), before.appearance.hair_palette,
        "the dye renderer must receive every saved color zone and blend strength");
      assert.equal(look.appearance.face_shape, "vesper-soft-contour");
      assert.equal(look.appearance.glasses, "round");
      assert.equal(look.appearance.makeup, "berry");
      assert.equal(look.fabric, "#433949");
      assert.deepEqual(clothingColors(look, "skirt"), before.appearance.item_colors["shop-crew:skirt"]);
      assert.deepEqual(authoritative, before, "preparing a world appearance cannot rewrite the saved career choice");
    });

    await t.test("missing or unsupported descriptors fall back through the explicit local choice to a supported base rig", () => {
      for (const authoritative of [null, undefined, { id: "niko-park", outfit: "flight-line" }, { id: "jules-okafor", outfit: "shop-crew" }]) {
        assert.equal(hubCharacterChoice({ authoritative, local: savedVesper, appearance: uri }), savedVesper);
      }
      assert.deepEqual(hubCharacterChoice({ authoritative: { id: "unknown", outfit: "missing" }, local: { id: "mara-vega", outfit: "missing" }, appearance: inez }),
        { id: "mara-vega", outfit: "dockwear" });
      assert.deepEqual(hubCharacterChoice({ appearance: uri }), { id: "jules-okafor", outfit: "night-run" });
      assert.deepEqual(hubCharacterChoice({ appearance: { ...uri, body: "neutral" } }), { id: "jules-okafor", outfit: "night-run" });
      assert.deepEqual(hubCharacterChoice(), { id: "jules-okafor", outfit: "night-run" });
    });

    await t.test("Uri and Inez keep fixed rig, outfit, skin, hair and separate clothing colors", () => {
      for (const [id, palette, rig, outfit, upper, lower] of [
        ["uri", uri, "jules-okafor", "race-crew", "coat", "pants"],
        ["inez", inez, "mara-vega", "shop-crew", "corset", "skirt"],
      ]) {
        const authored = freeze(structuredClone(palette));
        const look = hubNpcCharacter(id, authored);
        assert.equal(look.character.id, rig);
        assert.equal(look.outfit.id, outfit);
        assert.equal(look.skin, palette.skin);
        assert.equal(look.hair, palette.hair);
        assert.deepEqual(appearanceHairPalette(look.appearance), {
          base: palette.hair, roots: palette.hair, highlights: palette.hair, tips: palette.hair,
          highlightStrength: 0, tipBlend: 0,
        }, "authored raw hair colors must reach the dye renderer instead of falling back to stock Espresso");
        assert.equal(look.appearance.hair, "cropped");
        assert.equal(look.appearance.headwear, "none", "Inez must not silently inherit the stock Vesper bonnet");
        assert.deepEqual(clothingColors(look, upper), { color: palette.top });
        assert.deepEqual(clothingColors(look, lower), { color: palette.bottom });
        assert.deepEqual(clothingColors(look, "hat"), { color: palette.headwearColor });
        assert.deepEqual(authored, palette);
        assert.equal(hubNpcCharacter(id, { ...palette, body: palette.body === "female" ? "male" : "female" }).character.id, rig,
          "NPC identity comes from its authored ID, not a player's body field");
      }
      const changed = hubNpcCharacter("inez", inez);
      changed.appearance.item_colors["shop-crew:skirt"].color = "#ffffff";
      assert.deepEqual(clothingColors(hubNpcCharacter("inez", inez), "skirt"), { color: inez.bottom },
        "an actor's color adjustments cannot leak to the next clone");
      assert.equal(hubNpcCharacter("uri", uri).character.id, "jules-okafor");
    });

    await t.test("legacy raw colors remain usable without mutating a shared saved choice", () => {
      const choice = freeze(structuredClone(savedRook));
      const before = structuredClone(choice);
      const palette = freeze({ ...uri, hairStyle: "long", headwear: "hat" });
      const look = hubCharacterLook(choice, palette);
      assert.equal(look.skin, uri.skin);
      assert.equal(look.hair, uri.hair);
      assert.deepEqual(appearanceHairPalette(look.appearance), {
        base: uri.hair, roots: uri.hair, highlights: uri.hair, tips: uri.hair,
        highlightStrength: 0, tipBlend: 0,
      });
      assert.equal(look.fabric, uri.top);
      assert.equal(look.appearance.hair, "natural");
      assert.equal(look.appearance.headwear, "hat");
      assert.deepEqual(clothingColors(look, "coat"), { color: uri.top });
      assert.deepEqual(clothingColors(look, "pants"), { color: uri.bottom });
      assert.deepEqual(choice, before);
      assert.equal(hubCharacterLook(choice).fabric, "#173d54", "a later exact render must retain the saved clothing color");
    });
  } finally {
    await vite.close();
  }
});
