import { PANEL_ART } from "../src/vehicles/cosmetics/panelPaint.ts";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HeroSaveQueue } from '../src/game/heroes/HeroSaveQueue.ts';
import { GARAGE_WRAPS, RIM_STYLES } from '../src/vehicles/cosmetics/garageStyles.ts';
import {
  FACTORY_APPEARANCE, heroAppearanceForSave, normalizeHeroAppearance, useHeroLoadouts,
} from '../src/vehicles/cosmetics/heroLoadouts.ts';

const legacy = { body: '#114477', finish: 'metallic', metallic: .71, seats: 'red', skin: 'factory' };

test('factory slots restore older loadouts and keep the original payload shape', () => {
  const restored = normalizeHeroAppearance(legacy);
  assert.deepEqual(restored, { ...FACTORY_APPEARANCE, ...legacy });
  assert.deepEqual(heroAppearanceForSave(restored), legacy);
  const invalid = { ...legacy, wrap: '/local-file', rimStyle: 'unknown', rimColor: '#ffeezz' };
  assert.deepEqual(normalizeHeroAppearance(invalid), restored);
  assert.deepEqual(heroAppearanceForSave(invalid), legacy);
});

test('BRZ Coast bodies and kits are independent, optional and limited to the saved BRZ', () => {
  for (const coast_base of ['brz', 'gt86', 'frs']) {
    for (const coast_kit of ['stock', 'v1', 'v2']) {
      const choice = { ...legacy, coast_base, coast_kit };
      const wire = heroAppearanceForSave(choice, 'brz');
      assert.equal('coast_base' in wire, coast_base !== 'brz');
      assert.equal('coast_kit' in wire, coast_kit !== 'stock');
      assert.deepEqual(normalizeHeroAppearance(wire, 'brz'), { ...FACTORY_APPEARANCE, ...choice });
      for (const other of ['camaro', 'ae86', 'gt86', 'frs', 'stage-coast-86-v1', 'stage-coast-86-v2']) {
        assert.deepEqual(heroAppearanceForSave(choice, other), legacy);
      }
    }
  }
  for (const invalid of ['unknown', 'V1', true, 1, null]) {
    assert.deepEqual(heroAppearanceForSave({ ...legacy, coast_base: invalid, coast_kit: invalid }, 'brz'), legacy);
  }
});

test('queued BRZ saves retain Coast choices across profile adoption and stock resets', async () => {
  const paint = { ...legacy, trunkProp: 'blue-bottle', hoodColor: '#112233' };
  const choice = { ...paint, coast_base: 'frs', coast_kit: 'v2' };
  const cache = useHeroLoadouts.getState();
  const sent = [];
  const queue = new HeroSaveQueue(async job => sent.push(job.appearance), () => {}, () => {}, 10000);
  const save = appearance => queue.enqueue({ hero: 'brz', vehicle: 'brz', appearance, makeDefault: false });
  try {
    save(choice);
    assert.ok(await queue.flush());
    assert.deepEqual(sent[0], choice);
    cache.adopt('owner', 'brz', { brz: sent[0], camaro: sent[0] });
    const { brz, camaro } = useHeroLoadouts.getState().loadouts;
    assert.equal(brz.coast_base, 'frs');
    assert.equal(brz.coast_kit, 'v2');
    assert.equal(camaro.coast_base, 'brz');
    assert.equal(camaro.coast_kit, 'stock');
    save({ ...brz, coast_kit: 'stock' });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[1], { ...paint, coast_base: 'frs' });
    save({ ...brz, coast_base: 'brz', coast_kit: 'stock' });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[2], paint);
  } finally {
    queue.dispose();
    cache.adopt(null);
  }
});

test("BRZ trunk props survive a save, stay separate from paint and never grant nitrous", async () => {
  const paint = { ...legacy, trunkColor: "#779900", trunkAccent: "#553311", trunkArt: "heritage" };
  const bottle = { ...paint, trunkProp: "blue-bottle" };
  assert.equal(normalizeHeroAppearance(legacy).trunkProp, "factory");
  for (const prop of ["factory", "nitrous", "blue-bottle.glb", false, 1, null]) {
    assert.deepEqual(heroAppearanceForSave({ ...paint, trunkProp: prop }, "brz"), paint);
  }
  for (const vehicle of ["ae86", "camaro", "gt86", "mechanic", "BRZ"]) {
    assert.deepEqual(heroAppearanceForSave(bottle, vehicle), paint);
  }
  const cache = useHeroLoadouts.getState();
  const sent = [];
  const queue = new HeroSaveQueue(async job => sent.push(job.appearance), () => {}, () => {}, 10000);
  const save = appearance => queue.enqueue({ hero: "brz", vehicle: "brz", appearance, makeDefault: false });
  try {
    save({ ...bottle, nitrous: true, stages: { nitrous: 3 } });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[0], bottle);
    cache.adopt("owner", "brz", { brz: sent[0], camaro: sent[0] });
    const restored = useHeroLoadouts.getState().loadouts;
    assert.equal(restored.brz.trunkProp, "blue-bottle");
    assert.equal(restored.camaro.trunkProp, "factory");
    cache.save("ae86", "ae86", bottle, false);
    assert.equal(useHeroLoadouts.getState().loadouts.ae86.trunkProp, "factory");
    save({ ...restored.brz, trunkProp: "factory" });
    assert.ok(await queue.flush());
    assert.deepEqual(sent[1], paint);
  } finally {
    queue.dispose();
    cache.adopt(null);
  }
});

test('one design can be shared without sharing body or rim settings across vehicles', async () => {
  const style = { ...legacy, wrap: 'pixel-crush', rimStyle: 'mesh', rimColor: '#ffffff' };
  const other = { ...style, body: '#999999', rimStyle: 'five', rimColor: '#123456' };
  const wire = {};
  const queue = new HeroSaveQueue(async job => {
    wire[job.vehicle] = JSON.parse(JSON.stringify(job.appearance));
  }, () => {}, () => {}, 10000);
  const save = (vehicle, appearance) => queue.enqueue({ hero: vehicle, vehicle, appearance, makeDefault: false });
  const cache = useHeroLoadouts.getState();
  try {
    save('brz', style);
    save('ae86', other);
    assert.equal(await queue.flush(), true);
    cache.adopt('alice', 'brz', wire);
    assert.deepEqual(useHeroLoadouts.getState().loadouts, { brz: {...FACTORY_APPEARANCE, ...style}, ae86: {...FACTORY_APPEARANCE, ...other} });

    save('brz', { ...style, wrap: 'factory' });
    save('brz', { ...style, wrap: 'factory', rimStyle: 'factory' });
    assert.equal(await queue.flush(), true);
    assert.deepEqual(wire.brz, { ...legacy, rimColor: '#ffffff' });
    assert.deepEqual(wire.ae86, other);
    cache.adopt('alice', 'brz', wire);
    assert.deepEqual(useHeroLoadouts.getState().loadouts.brz, { ...FACTORY_APPEARANCE, ...legacy, rimColor: '#ffffff' });
    cache.adopt('bob');
    assert.deepEqual(useHeroLoadouts.getState().loadouts, {});
  } finally {
    queue.dispose();
    cache.adopt(null);
  }
});

test('the server accepts exactly the same free wrap and wheel IDs as the garage', () => {
  const rust = readFileSync(new URL('../../avenlab-server/src/alpha/appearance.rs', import.meta.url), 'utf8');
  function serverIds(name) {
    const list = rust.split('const ' + name + ':')[1].split('= &[')[1].split('];')[0];
    return Array.from(list.matchAll(/"([^"]+)"/g), match => match[1]).sort();
  }
  assert.deepEqual(GARAGE_WRAPS.map(wrap => wrap.id).sort(), serverIds('GARAGE_WRAPS'));
  assert.deepEqual(RIM_STYLES.map(style => style.id).sort(), serverIds('RIM_STYLES'));
  assert.deepEqual([...PANEL_ART].sort(), serverIds('PANEL_ART'));
  for (const { id: wrap } of GARAGE_WRAPS) {
    assert.equal(heroAppearanceForSave({ ...legacy, wrap }).wrap, wrap);
  }
  for (const { id: rimStyle } of RIM_STYLES) {
    assert.equal(normalizeHeroAppearance({ ...legacy, rimStyle }).rimStyle, rimStyle);
  }
});

test("hood and trunk keep independent colors, designs and accents across profile adoption", () => {
  const paint = {...legacy, hoodColor:"#3f2855", hoodArt:"heritage", hoodAccent:"#ed7021",
    trunkColor:"#127c3e", trunkArt:"lone-wolf", trunkAccent:"#f3f5ef"};
  const cache = useHeroLoadouts.getState();
  cache.adopt("owner","camaro",{camaro:paint,brz:legacy});
  try {
    const {camaro,brz} = useHeroLoadouts.getState().loadouts;
    assert.deepEqual(heroAppearanceForSave(camaro),paint);
    assert.deepEqual(heroAppearanceForSave(brz),legacy);
    assert.deepEqual(heroAppearanceForSave({...camaro,hoodArt:"unknown",hoodColor:"#BAD",hoodAccent:1,
      trunkArt:"factory",trunkAccent:"factory",trunkColor:"factory"}),legacy);
  } finally { cache.adopt(null); }
});

test("plate and part overrides are validated, scoped and omitted at stock", async () => {
  const { editPlateText, STOCK_PLATE } = await import("../src/vehicles/cosmetics/plateStyle.ts");
  const { supportsLicensePlate } = await import("../src/vehicles/cosmetics/plateFits.ts");
  const { roadModels } = await import("../scripts/garage-parts.mjs");
  const rust = readFileSync(new URL("../../avenlab-server/src/alpha/appearance.rs", import.meta.url), "utf8");
  const server = rust.split("const PLATE_MODELS:")[1].split("= &[")[1].split("];")[0];
  const road = roadModels.map(([id])=>id).sort();
  assert.deepEqual([...server.matchAll(/"([^"]+)"/g)].map(m => m[1]).sort(), road);
  assert.equal(editPlateText("  fr-s 💡08677"), "FR-S 086");
  assert.equal(editPlateText("ab "), "AB ");
  const plate = { ...legacy, plateText:"FR-S 086", plateColor:"#112233", plateInk:"#ffddee" };
  const part = { ...plate, spoilerColor:"#567812", leftDoorColor:"#c8d0ee" };
  for (const model of road) {
    assert.ok(supportsLicensePlate(model));
    assert.deepEqual(heroAppearanceForSave(plate, model), plate);
    assert.deepEqual(heroAppearanceForSave({ ...legacy, ...STOCK_PLATE }, model), legacy);
  }
  assert.deepEqual(heroAppearanceForSave(part, "brz"), part);
  assert.deepEqual(heroAppearanceForSave(part, "camaro"), {...plate, leftDoorColor:"#c8d0ee"});
  assert.deepEqual(heroAppearanceForSave(part, "mini"), plate);
  for (const model of ["tank", "hawaii-rescue", "unknown", "constructor"]) {
    assert.deepEqual(heroAppearanceForSave(part, model), legacy);
  }
  for (const plateText of ["123456789", "a", "A/BC", " ", "💡", null, 33, {}, []]) {
    const invalid = { ...legacy, plateText, plateColor:"#000", plateInk:"yellow", leftDoorColor:"red" };
    assert.deepEqual(heroAppearanceForSave(invalid, "brz"), legacy);
  }
});

test("crop choices follow their artwork and leave original saves unchanged", () => {
  const style = {...legacy, wrap:"rodeo-rose", wrapCrop:"portrait", hoodArt:"pixel-crush",
    hoodCrop:"circle", trunkArt:"panthera", trunkCrop:"diamond"};
  assert.deepEqual(heroAppearanceForSave(style,"camaro"),style);
  assert.deepEqual(heroAppearanceForSave({...style,wrap:"factory",hoodArt:"factory",
    trunkArt:"factory"},"brz"),legacy);
  assert.equal(heroAppearanceForSave(style,"ninja").wrapCrop,undefined);
  assert.equal(heroAppearanceForSave({...style,hoodCrop:"url"}).hoodCrop,undefined);
});

test("factory comparison distinguishes tire-only, suspension, alignment and stage changes", async () => {
  const {checkRoadSetup, factoryChassisStages, stockRide} = await import("../src/net/rideSetup.ts");
  const {stockTires} = await import("../src/net/tireSetup.ts");
  const {zero} = await import("../src/vehicles/tuning/geometry.ts");
  const {commitTune, hasChassisOffsets, savedTune, resetChassisPreview} = await import("../src/vehicles/tuning/store.ts");
  const stages = {turbo:2, brakes:1, suspension:3, tires:2, nitrous:1};
  assert.deepEqual(checkRoadSetup(stockRide, stockTires, stages),
    {stockRubber:false, stockSuspension:false, preset:undefined});
  const kept = factoryChassisStages(stages);
  assert.deepEqual(kept, {turbo:2, brakes:1, nitrous:1});
  assert.equal(stages.tires,2);
  assert.equal(checkRoadSetup(stockRide, stockTires, kept).preset,"factory");
  assert.equal(checkRoadSetup(stockRide, {...stockTires, rear:-1}, kept).stockRubber,false);
  assert.equal(checkRoadSetup(stockRide, {...stockTires, compound:"track"}, kept).preset,undefined);
  assert.equal(checkRoadSetup({...stockRide,rebound:1}, stockTires, kept).stockSuspension,false);
  const tune = {...zero, brakes:110, speed:85, bias:55, drag:34};
  commitTune("ae86", {...tune, front:{...zero.front, height:5}, rear:{...zero.rear, offset:5}, spring:110, damping:55});
  const offsets = hasChassisOffsets(savedTune("ae86"));
  assert.equal(offsets,true);
  assert.equal(checkRoadSetup(stockRide,stockTires,kept,offsets).preset,undefined);
  resetChassisPreview("ae86");
  assert.deepEqual(savedTune("ae86"),tune);
  commitTune("ae86",zero);
});

test("tire tuning travels separately from art, stages and ride settings", async () => {
  const {saveTires,ridePayload,saveBuild,saveRide,stockRide} = await import("../src/net/rideSetup.ts");
  const {stockTires} = await import("../src/net/tireSetup.ts");
  const settings = {compound:"rain",front:-2,rear:-1};
  const before = ridePayload("camaro");
  try {
    saveTires("camaro",settings);
    assert.deepEqual(ridePayload("camaro").ride.tire_setup,settings);
    assert.equal(ridePayload("brz").ride?.tire_setup,undefined);
    assert.equal(saveTires("mini",settings),false);
    assert.equal(ridePayload("mini").ride?.tire_setup,undefined);
    saveBuild("camaro",{stages:{tires:2}});
    saveRide("camaro",{...stockRide,spring:1});
    const {ride} = ridePayload("camaro");
    assert.deepEqual(ride.tire_setup,settings);
    assert.equal(ride.spring,1);
    assert.equal(ride.stages.tires,2);
    saveTires("camaro",{...settings,front:-5});
    assert.equal(ridePayload("camaro").ride.tire_setup,undefined);
  } finally {
    saveTires("camaro",stockTires);
    saveRide("camaro",stockRide);
    saveBuild("camaro",{stages:{}});
  }
  assert.deepEqual(ridePayload("camaro"),before);
});
