import assert from "node:assert/strict";
import test from "node:test";
import {needsWorldServer,needsWardrobeIntegration,needsEnvironmentServer,normalizePaths} from "../../scripts/ci/changed-scope.mjs";

test("empty change sets require full validation", () => {
  assert.equal(needsWorldServer([]),true);
  assert.equal(needsWardrobeIntegration([]),true);
});
test("world panel and phone edits do not compile unrelated Rust integration servers", () => {
  assert.equal(needsWorldServer(["frontend/src/worldBuilder/panels/WorldProjectsPanel.tsx"]),false);
  assert.equal(needsWorldServer(["frontend/src/game/hub/HarborPhone.tsx"]),false);
  assert.equal(needsWardrobeIntegration(["frontend/src/worldBuilder/panels/WorldProjectsPanel.tsx"]),false);
});
test("map, physics, and social model changes retain world server integration checks", () => {
  for(const path of ["avenlab-server/src/social/model.rs","avenlab-server/src/physics.rs",
    "frontend/src/worldBuilder/generation/lakeAster.ts",
    "frontend/src/worldBuilder/document/terrainGrid.ts",
    "frontend/src/world/CityScene.tsx","scripts/build-binational-practice.mjs"]){
    assert.equal(needsWorldServer([path]),true,path);
  }
});
test("wardrobe edits, unknown global UI edits and workflow changes retain full art suite",()=>{
  for(const path of ["frontend/src/game/characters/CharacterPage.tsx",
    "frontend/src/game/heroes/SomeHero.tsx","frontend/src/theme/theme.css",
    "packages/wardrobe-catalog/characters.json"]){
    assert.equal(needsWardrobeIntegration([path]),true,path);
  }
  assert.deepEqual(normalizePaths(" docs/a.md\r\nfrontend/src/game/hub/HarborPhone.tsx\n"),
    ["docs/a.md","frontend/src/game/hub/HarborPhone.tsx"]);
});

test("the expensive environment server runs for unknown paths and Rust protocol changes", () => {
  assert.equal(needsEnvironmentServer([]),true);
  assert.equal(needsEnvironmentServer(["frontend/src/game/hub/HarborPhone.tsx"]),false);
  assert.equal(needsEnvironmentServer(["frontend/src/worldBuilder/panels/WorldProjectsPanel.tsx"]),false);
  assert.equal(needsEnvironmentServer(["avenlab-server/src/social/model.rs"]),true);
  assert.equal(needsEnvironmentServer(["frontend/src/net/rustSocket.ts"]),true);
  assert.equal(needsEnvironmentServer(["frontend/src/worldBuilder/generation/terrainCuts.ts"]),true);
  assert.equal(needsEnvironmentServer(["frontend/src/game/hub/HarborPhone.tsx","avenlab-server/src/server.rs"]),true);
});
