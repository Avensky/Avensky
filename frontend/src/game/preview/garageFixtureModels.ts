import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets.ts";
import { shopModels, type ShopModel } from "./garageShop.ts";
import type { GaragePropId } from "./garageServiceLayout.ts";

type Fixture = { model: ShopModel; x: number; z: number };

function fittedFixture(code: number, x: number, z: number, maxWidth: number, maxDepth: number): Fixture {
  const model = shopModels.get(code)!;
  const [width, height, depth] = model.size;
  const scale = Math.min(1, maxWidth / width, maxDepth / depth);
  return { x, z, model: { ...model, size: [width * scale, height * scale, depth * scale] } };
}

// Fit the replacements inside the legacy footprints so old saved positions
// also work. The locker remains the Wardrobe station.
const fixtures: Partial<Record<GaragePropId, Fixture>> = {
  lockers: fittedFixture(1101, .32, -.16, 1.48, .48),
  shelf: fittedFixture(1106, 0, .025, 1.18, .59),
  toolbox: fittedFixture(1103, 0, -.06, .90, .66),
  jack: fittedFixture(1115, 0, 0, .26, .84),
  crane: fittedFixture(1114, 0, 0, 1.1662, 2.02555),
};

export function garageFixture(id: GaragePropId) {
  const fixture = fixtures[id];
  return stagingAssetsEnabled && fixture && assetAvailable(fixture.model.url) ? fixture : undefined;
}
