import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Group, Mesh, MeshStandardMaterial} from 'three';
import {VEHICLE_MODEL_PATHS} from '../src/vehicles/tools/vehicleModelPaths.ts';
import {VEHICLE_ASSETS} from '../src/vehicles/assetCatalog.ts';
import {
  ROAD_STUDIES, normalizeWheels, tireWidthLimit, initialWheels, editWheels, wheelModePatch, treadOf, offlinePair, wheelStudyAvailable,
} from '../src/game/heroes/wheelStudio.ts';
import './review-lamps.mjs';
import {bindGarageRims} from '../src/game/preview/garageRims.ts';

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const intake = read('./fixtures/customization-intake.json');
const trials = file => read('../../avenlab-server/src/assets/staging-'+file+'.json');

test('every catalog addition needs an explicit customization review',()=>{
  const showroom = [...ROAD_STUDIES, ...intake.specialShowroom];
  assert.deepEqual(Object.keys(VEHICLE_MODEL_PATHS).sort(), showroom.sort());
  assert.deepEqual(Object.keys(VEHICLE_ASSETS).sort(), [...showroom,...intake.otherAssets].sort());
  const ground = trials('test-vehicles');
  const others = [...trials('air-water-controls'),...trials('drone-controls')];
  assert.deepEqual(ground.map(x=>x.id).sort(), Object.keys(intake.groundTrials).sort());
  assert.deepEqual(others.map(x=>x.id).sort(), Object.keys(intake.otherTrials).sort());
  for (const x of ground) assert.equal(x.wheels.length, intake.groundTrials[x.id], x.id);
  for (const x of others) assert.equal(x.motion, intake.otherTrials[x.id], x.id);
  for (const id of [...intake.specialShowroom,...intake.otherAssets,...ground.map(t=>t.id),
    ...others.map(t=>t.id),'unknown','constructor','__proto__']) assert.equal(wheelStudyAvailable(id), false);
});

test('only the reviewed default donor sets receive the offline fit label',()=>{
  const hosts = ['brz','ae86','camaro','cx30','charger70'];
  let count = 0;
  for (const id of ROAD_STUDIES) for (const rim of hosts) for (const tire of ['brz','ae86','cx30']) {
    const p = editWheels(initialWheels(id),'both',{rim,tire});
    assert.equal(offlinePair(id,p),hosts.includes(id));
    if (offlinePair(id,p)) count++;
    for (const patch of [{rim:'mini'},{rim:'skyline34'},{rim:'supra'},{tireWidth:110},{rimWidth:105},{tread:'mud'},{rim:'steel'},{tire:'stock'}])
      assert.equal(offlinePair(id,editWheels(p,'rear',patch)),false);
  }
  assert.equal(count,75);
});

test('linked changes preserve other fields and never mutate another axle',()=>{
  const a = initialWheels('brz');
  const b = editWheels(a,'rear',{rim:'mesh',tire:'ae86',tireWidth:119,rimWidth:99});
  const c = editWheels(b,'both',{lip:'#eab201'});
  assert.equal(c.front.tireWidth,100);
  assert.equal(c.rear.tireWidth,120);
  assert.equal(c.rear.rimWidth,100);
  assert.equal(c.front.rim,'brz');
  assert.equal(c.rear.rim,'mesh');
  assert.equal(treadOf(c.rear),'sport');
  assert.equal(c.front.lip,c.rear.lip);
  assert.equal(a.rear.rim,'brz');
  assert.equal(editWheels(c,'front',{rimWidth:Infinity}).front.rimWidth,100);
  assert.equal(editWheels(c,'rear',{face:'oops'}).rear.face,c.rear.face);
  assert.equal(editWheels(c,'both',{tireWidth:900}).rear.tireWidth,125);
});

test('standard and custom wheel mode toggles update the reversible preview draft',()=>{
  const custom = wheelModePatch('brz', true, {wheels:null, rimStyle:'wire', rimColor:'#123456'});
  assert.equal(custom.wheels.front.rim, 'wire');
  assert.equal(custom.wheels.rear.rim, 'wire');
  assert.equal(custom.wheels.front.face, '123456'.replace(/^/,'#'));
  assert.equal(custom.wheels.rear.face, '#123456');

  const restored = wheelModePatch('brz', false, custom);
  assert.equal(restored.wheels, null);

  const existing = initialWheels('camaro');
  const retained = wheelModePatch('camaro', true, {wheels:existing, rimStyle:'mesh', rimColor:'#abcdef'});
  assert.equal(retained.wheels, existing);
  const safeDefault = wheelModePatch('brz', true, {wheels:null, rimStyle:'missing', rimColor:'not-a-color'});
  assert.equal(safeDefault.wheels.front.rim, 'brz');
  assert.equal(safeDefault.wheels.front.face, '#dce2e6');
});


test('wheel mode buttons stay inert when preview saving is unavailable',()=>{
  const source = readFileSync(new URL('../src/game/heroes/WheelAppearance.tsx', import.meta.url), 'utf8');
  assert.match(source, /aria-pressed=\{!custom\} disabled=\{!canSave\} onPress=\{\(\)=>preview\(wheelModePatch\(vehicle, false, current\)\)\}/);
  assert.match(source, /aria-pressed=\{custom\} disabled=\{!canSave\} onPress=\{\(\)=>preview\(wheelModePatch\(vehicle, true, current\)\)\}/);
});

function named(name) {
  const m = new MeshStandardMaterial();
  m.name = name;
  return m;
}
function fixture(count=4, name='Rim_Face',two=true) {
  const root = new Group(), wheels = [], face = named(name), trim = named('Tire');
  root.add(new Mesh(undefined,face));
  for (const key of ['FL','FR','RL','RR'].slice(0,count)) {
    const axis = new Group(), spin = new Group();
    axis.name = 'WHEEL_'+key;
    spin.name = 'SPIN_'+key;
    const mesh = new Mesh(undefined, two?[trim,face,named('Rim')]:face);
    axis.add(spin);spin.add(mesh);root.add(axis);wheels.push(mesh);
  }
  return {root,wheels,face,trim};
}

test('rim tint restores exact slot arrays and leaves tires and shared trim alone',()=>{
  const {root,wheels,face,trim} = fixture();
  face.customProgramCacheKey = ()=>'garage-lights';
  face.onBeforeCompile = shader=>{shader.garage = true;};
  const originals = wheels.map(m=>m.material);
  const bindings = bindGarageRims(root,'mini');
  assert.ok(bindings);
  const draft = editWheels(initialWheels('mini'),'rear',{face:'#ed1100',lip:'#aabbcc'});
  bindings.apply(draft);
  assert.equal(wheels[0].material[1].color.getHexString(),'dce2e6');
  assert.equal(wheels[3].material[1].color.getHexString(),'ed1100');
  assert.equal(wheels[3].material[2].color.getHexString(),'aabbcc');
  assert.equal(wheels[3].material[0],trim);
  assert.equal(wheels[3].material[1].customProgramCacheKey(), 'garage-lights');
  assert.equal(wheels[3].material[1].onBeforeCompile, face.onBeforeCompile);
  assert.equal(root.children[0].material,face);
  assert.equal(face.color.getHexString(),'ffffff');
  let released = 0;
  wheels[0].material[1].addEventListener('dispose',()=>released++);
  bindings.dispose();
  assert.equal(released,1);
  wheels.forEach((mesh,i)=>assert.equal(mesh.material,originals[i]));
});
test('single-slot colors require four unique corners on a reviewed car',()=>{
  const car = fixture(4,'rim',false);
  assert.equal(bindGarageRims(car.root,'sierra'),null);
  const ok = bindGarageRims(car.root,'charger70');
  assert.ok(ok);
  ok.dispose();
  assert.equal(car.wheels[0].material,car.face);
  assert.equal(bindGarageRims(fixture(3).root,'mini'),null);
  car.wheels[1].parent.parent.name='WHEEL_FL';
  assert.equal(bindGarageRims(car.root,'charger70'),null);
  assert.equal(car.wheels[3].material,car.face);
  const mapped = fixture();
  mapped.face.map = {};
  assert.equal(bindGarageRims(mapped.root,'mini'),null);
  const sport = fixture(4,'Alloy_rim');
  sport.wheels.forEach(m=>{m.material[2].name='Alloy_rim_chrome';});
  const brz = bindGarageRims(sport.root,'brz');
  assert.ok(brz);
  brz.dispose();
});

import {BoxGeometry} from 'three';
import {bindGarageWrap, STRIPES} from '../src/game/preview/garageWraps.ts';

test('projected paint preserves material hooks, glass, trim and the source color',()=>{
  const root = new Group(), body = named('body'), glass = named('Glass');
  const paint = new Mesh(new BoxGeometry(2,1,4),body);
  root.add(paint,new Mesh(new BoxGeometry(1,1,1),glass));
  const shaderHook = body.onBeforeCompile = shader=>{shader.oldHook=true;};
  const glassHook = glass.onBeforeCompile;
  const key = body.customProgramCacheKey = ()=>'garage';
  const render = body.onBeforeRender = ()=>{};
  assert.equal(bindGarageWrap(root,'unknown'),null);
  const wrap = bindGarageWrap(root,'brz');
  assert.ok(wrap);
  const shader = {vertexShader:'#include <project_vertex>',fragmentShader:'#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>',uniforms:{}};
  body.onBeforeCompile(shader,{});
  assert.equal(shader.oldHook,true);
  assert.equal(glass.onBeforeCompile,glassHook);
  assert.equal(body.customProgramCacheKey(),'garage|garage-wrap-1');
  assert.match(shader.vertexShader,/avProject/);
  assert.match(shader.fragmentShader,/avInk/);
  assert.ok(shader.fragmentShader.indexOf("float across") > shader.fragmentShader.indexOf("<roughnessmap_fragment>"));
  for (let style=1; style<STRIPES.length; style++) {
    wrap.apply({id:'brz', style, ink:'#11aadd', accent:'#253545'});
    assert.equal(shader.uniforms.avStyle.value,style);
    assert.equal(shader.uniforms.avInk.value.getHexString(),'11aadd');
  }
  root.position.set(8,0,2);
  root.rotation.y = Math.PI/2;
  root.updateMatrixWorld(true);
  body.onBeforeRender();
  const local = shader.uniforms.avProject.value.clone().multiply(root.matrixWorld);
  assert.ok(Math.abs(local.elements[0]-.5)<1e-6);
  assert.ok(Math.abs(local.elements[12])<1e-6);
  wrap.dispose();
  assert.equal(body.color.getHexString(),'ffffff');
  assert.equal(body.onBeforeCompile,shaderHook);
  assert.equal(body.customProgramCacheKey,key);
  assert.equal(body.onBeforeRender,render);
});

test('reopening Stripes updates the cached shader, inks and projection on just the selected car',()=>{
  const car = () => new Mesh(new BoxGeometry(2,1,4), named('ext.001'));
  const first = car(), other = car();
  const compile = mesh => {
    const shader = {vertexShader:'#include <project_vertex>',fragmentShader:'#include <color_fragment>',uniforms:{}};
    mesh.material.onBeforeCompile(shader,{});
    return shader.uniforms;
  };
  const request = (style, ink='#ee5a16', accent='#121a36') => ({id:'camaro',style,ink,accent});
  const old = bindGarageWrap(first,'camaro'), independent = bindGarageWrap(other,'camaro');
  const cached = compile(first), second = compile(other), key = first.material.customProgramCacheKey();
  old.apply(request(12));
  independent.apply(request(6));
  assert.equal(cached.avStyle.value,12);
  old.dispose();
  for (const style of [1,2,8,1]) {
    const next = bindGarageWrap(first,'camaro');
    // Three reuses this program without running onBeforeCompile again.
    assert.equal(first.material.customProgramCacheKey(),key);
    next.apply(request(style,'#bc0321','#348afe'));
    old.apply(request(12));
    old.dispose();
    first.rotation.y += .36;
    first.position.x += 2;
    first.updateMatrixWorld(true);
    first.material.onBeforeRender();
    assert.equal(cached.avStyle.value,style);
    assert.equal(cached.avInk.value.getHexString(),'bc0321');
    assert.equal(cached.avAccent.value.getHexString(),'348afe');
    const local = cached.avProject.value.clone().multiply(first.matrixWorld);
    assert.ok(Math.abs(local.elements[0]-.5)<1e-6 && Math.abs(local.elements[12])<1e-6);
    next.dispose();
    assert.equal(cached.avStyle.value,0);
    assert.equal(second.avStyle.value,6);
    assert.equal(second.avInk.value.getHexString(),'ee5a16');
  }
  independent.dispose();
  for (const mesh of [first,other]) { mesh.material.dispose(); mesh.geometry.dispose(); }
});

test('equipped axles survive save and reconnect, without leaking into another car or account', async () => {
  const {heroAppearanceForSave, useHeroLoadouts} = await import('../src/vehicles/cosmetics/heroLoadouts.ts');
  const wheels = editWheels(initialWheels('brz'),'rear',{rim:'steel',tireWidth:120,wall:'red'});
  const saved = heroAppearanceForSave({wheels,rimColor:'#ac7310'},'brz');
  assert.deepEqual(saved.wheels,wheels);
  const store = useHeroLoadouts;
  store.getState().adopt('one','brz',{brz:JSON.parse(JSON.stringify(saved))});
  assert.deepEqual(store.getState().loadouts.brz.wheels,wheels);
  store.getState().adopt('two');
  assert.deepEqual(store.getState().loadouts,{});
  assert.equal(heroAppearanceForSave(saved,'boat').wheels,undefined);
  assert.equal(heroAppearanceForSave({...saved,wheels:null},'brz').rimColor,'#ac7310');
  for (const bad of [{face:'invalid'},{tread:'wrong'},{rim:'constructor'},{rimWidth:77},{tireWidth:130}]) {
    assert.equal(heroAppearanceForSave({wheels:{...wheels,rear:{...wheels.rear,...bad}}},'brz').wheels,undefined);
  }
});

test('custom sets fit four spinning hubs, keep their radius and restore all original materials', async () => {
  const {applyGarageRims} = await import('../src/vehicles/cosmetics/garageRims.ts');
  const {CylinderGeometry} = await import('three');
  const {RIMS} = await import('../src/game/heroes/wheelStudio.ts');
  const root = new Group(), slots = [];
  root.position.set(100,5,-200);
  root.rotation.y=1.7;
  for (const x of [-1,1]) for (const z of [-2,2]) {
    const hub = new Group();
    hub.position.set(x,0,z);
    hub.rotation.x=1.2;
    root.add(hub);
    for (const [name,radius] of [['wheel.001',.25],['tyre.001',.34]]) {
      const material=new MeshStandardMaterial({name});
      const mesh=new Mesh(new CylinderGeometry(radius,radius,.24,32).rotateZ(Math.PI/2),material);
      hub.add(mesh);
      slots.push([mesh,material]);
    }
  }
  for (const rim of Object.keys(RIMS)) {
    const wheels=editWheels(initialWheels('camaro'),'front',{rim,face:'#00aaaa',rimWidth:75,tireWidth:125});
    const release=applyGarageRims(root,'camaro','factory','factory',root,wheels);
    const mounted=root.getObjectsByProperty('name','Garage rim');
    assert.equal(mounted.length,4,rim);
    for (const mesh of mounted) {
      const front=mesh.parent.parent.position.z>0;
      assert.equal(mesh.material[0].color.getHexString(),front?'00aaaa':'dce2e6');
      mesh.geometry.computeBoundingBox();
      const bounds=mesh.geometry.boundingBox;
      assert.ok(Math.abs(bounds.max.y*mesh.scale.y-.34)<.001);
      assert.ok(Math.abs((bounds.max.z+bounds.min.z)*mesh.scale.z/2+.12)<.01);
      assert.equal(mesh.parent.material.visible,false);
    }
    release();release();
    assert.equal(root.getObjectsByProperty('name','Garage rim').length,0);
    for (const [mesh,material] of slots) assert.equal(mesh.material,material);
  }
  slots.at(-1)[0].removeFromParent();
  applyGarageRims(root,'camaro','factory','factory',root,initialWheels('camaro'));
  assert.equal(root.getObjectsByProperty('name','Garage rim').length,0);
  for (const [mesh,material] of slots) assert.equal(mesh.material,material);
});

test('Sierra rear trim limits linked tires while preserving front and rim options',()=>{
  const setup=editWheels(initialWheels('sierra'),'both',{tireWidth:125,rimWidth:125});
  assert.equal(tireWidthLimit('sierra','both'),120);
  assert.equal(tireWidthLimit('sierra','front'),125);
  assert.equal(normalizeWheels(setup,'sierra'),null);
  assert.deepEqual(normalizeWheels(setup,'cx30'),setup);
  const mixed=editWheels(setup,'rear',{tireWidth:120});
  assert.deepEqual(normalizeWheels(mixed,'sierra'),mixed);
});
