import {applyWindowTone} from "../src/game/preview/windowTones.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Group, BoxGeometry, MeshStandardMaterial } from 'three';
import { isVehicleWindowMaterial, prepareVehicleVisual, updateVehicleGlass } from '../src/vehicles/tools/vehicleMaterials.ts';

test('the windshield-wiper assembly stays opaque while the actual windshield becomes glass', () => {
  const source = new Group(), geometry = new BoxGeometry();
  const rubber = new MeshStandardMaterial({ color: '#101010' }); rubber.name = 'black1';
  const wipers = new Mesh(geometry, rubber); wipers.name = 'WINDSHIELD_WIPERS'; source.add(wipers);
  const pane = new Mesh(geometry, new MeshStandardMaterial()); pane.name = 'WINDSHIELD'; source.add(pane);
  const rig = prepareVehicleVisual(source, 'brz');
  try {
    assert.equal(isVehicleWindowMaterial(rubber.name, wipers, 'brz'), false);
    assert.equal(isVehicleWindowMaterial(pane.material.name, pane, 'brz'), true);
    const blades = rig.root.getObjectByName('WINDSHIELD_WIPERS').material;
    assert.equal(blades.transparent, false); assert.equal(blades.opacity, 1);
    assert.equal(rig.glassMaterials.size, 1);
    updateVehicleGlass(rig.glassMaterials, true, 1);
    assert.equal(blades.opacity, 1);
  } finally { rig.dispose(); geometry.dispose(); rubber.dispose(); pane.material.dispose(); }
});

test('driver glass clears only instance-owned windows and restores exterior tint', () => {
  const source = new Group(), geometry = new BoxGeometry();
  const glass = new MeshStandardMaterial({ color: '#010101', opacity: .5, transparent: true });
  glass.name = 'window';
  const pane = new Mesh(geometry, glass); pane.name = 'WINDSHIELD'; source.add(pane);
  const local = prepareVehicleVisual(source, 'brz'), remote = prepareVehicleVisual(source, 'brz');
  const localGlass = [...local.glassMaterials][0], remoteGlass = [...remote.glassMaterials][0];
  try {
    updateVehicleGlass(local.glassMaterials, true, 1);
    assert.equal(localGlass.opacity, .08); assert.equal(localGlass.color.getHexString(), 'ffffff');
    assert.equal(remoteGlass.opacity, .32); assert.equal(remoteGlass.color.getHexString(), '3d4852');
    assert.equal(glass.opacity, .5); assert.equal(glass.color.getHexString(), '010101');
    updateVehicleGlass(local.glassMaterials, false, 1);
    assert.equal(localGlass.opacity, .32); assert.equal(localGlass.color.getHexString(), '3d4852');
    applyWindowTone(local.glassMaterials,'bronze');
    updateVehicleGlass(local.glassMaterials,true,1);
    updateVehicleGlass(local.glassMaterials,false,1);
    assert.equal(localGlass.opacity,.46);
    assert.equal(remoteGlass.opacity,.32);
  } finally { local.dispose(); remote.dispose(); geometry.dispose(); glass.dispose(); }
});
