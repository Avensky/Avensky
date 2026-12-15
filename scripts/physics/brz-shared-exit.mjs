// Stationary stock-BRZ poses at the sharpest interior GPS vertex on two exits.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {droopMarginM} from './brz-receiver-support.mjs';

const roadTool = 'b09cc6c9fd1d6d14491c04e36c38163a1670cc55';
const receipts = new Map([
  ['426743255bf5d92aee11a289e466a6f7de2d6c39','d3e467157f65013acb8715415c0bfd757056964750c2ce93bb4c305bd9e0d11a'],
  ['dffbd35fe394638361ffb160074cf1df092068d4','8ffb71a3947c525e9ae61d1cce0403a30979857edca0056cfffa4dce47901df1'],
  ['8936913b77ce71f693213561c2d261402719a2d1','ebed3f45234a9c6c9b14fb3643a67520e3f7597028847a390ce341bc4172ee3b'],
]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
// Stock BRZ wheel centers from the verified vehicle_setup.rs blob.
const wheels = [['frontMinusX',-.84,1.38],['frontPlusX',.84,1.38],
  ['rearMinusX',-.89,-1.22],['rearPlusX',.89,-1.22]];
const heading = (a,b) => Math.atan2(b.x-a.x,b.z-a.z);

// The whole receipt changes when another district changes the installed map.
// Keep a second digest scoped to the selected driving witness so a native run
// is repeated only when its roads, supports, routes or start/goal poses change.
export function exitWitnessSha256(receipt) {
  const targets = new Set([3608,3606]);
  const witness = {
    fixtureId:receipt.fixtureId,
    worldId:receipt.worldId,
    supports:receipt.supports,
    exits:receipt.exits.filter(row => row.from === 4291 && targets.has(row.to)),
    locatorReference:receipt.locatorReference,
    locatorCases:receipt.locatorCases.filter(row => targets.has(row.target)),
  };
  return hash(JSON.stringify(witness));
}

export function nominalWheelSupport(center,yaw,centerHit,surfaceAt) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return wheels.map(([wheel,lateral,forward]) => {
    const x = center.x+lateral*cos+forward*sin, z = center.z-lateral*sin+forward*cos;
    const hit = surfaceAt(x,z);
    return {wheel,x,z,hit,marginM:hit && centerHit ? droopMarginM(hit.y,centerHit.y) : null};
  });
}

export function sweepCorner(a, center, b, surfaceAt) {
  const start = heading(a,center), end = heading(center,b);
  const turn = Math.atan2(Math.sin(end-start),Math.cos(end-start));
  const availableTangentM = Math.min(Math.hypot(center.x-a.x,center.z-a.z), Math.hypot(b.x-center.x,b.z-center.z));
  assert.ok(availableTangentM > 0, 'coincident heading samples');
  // Separate rear-axle bicycle model. Both adjacent vertices remain fixed.
  // A circular fillet consumes R*tan(turn/2) along each tangent.
  const fullLockRadiusM = (1.38+1.22)/Math.tan(.60);
  const neededTangentM = fullLockRadiusM*Math.tan(Math.abs(turn)/2);
  const fillet = {fullLockRadiusM,availableTangentM,neededTangentM,
    fitsBetweenNeighbors:neededTangentM <= availableTangentM};
  const steps = Math.max(1,Math.ceil(Math.abs(turn)*180/Math.PI/5));
  const centerHit = surfaceAt(center.x,center.z);
  assert.ok(centerHit, 'GPS center misses the named road supports');
  const poses = [];
  for (let i=0; i<=steps; i++) {
    const yaw = start+turn*i/steps;
    const contacts = nominalWheelSupport(center,yaw,centerHit,surfaceAt);
    poses.push({yaw,contacts});
  }
  const hits = poses.flatMap(p => p.contacts.filter(c => c.hit).map(c => ({...c,yaw:p.yaw})));
  const minimum = hits.reduce((worst,c) => !worst || c.marginM < worst.marginM ? c : worst,null);
  return {center,centerHit,fillet,turnDeg:turn*180/Math.PI,poses,minimum,
    supportedPoses:poses.filter(p => p.contacts.every(c => c.hit)).length,
    withinDroopPoses:poses.filter(p => p.contacts.every(c => c.hit && c.marginM >= 0)).length};
}

export function verifyExitSource(receipt,worktree) {
  const revision = receipt.revision;
  assert.equal(hash(JSON.stringify(receipt)),receipts.get(revision),'road exit receipt changed');
  assert.equal(receipt.revision,revision);
  const cwd = resolve(worktree);
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  assert.equal(git('rev-parse','HEAD'),revision);
  assert.equal(git('status','--porcelain'),'','use a clean road candidate');
  return cwd;
}

export async function exitSurface(receipt,worktree) {
  const cwd = verifyExitSource(receipt,worktree);
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
  const vehicleSetupBlob = git('rev-parse','HEAD:avenlab-server/src/vehicle_setup.rs');
  assert.equal(vehicleSetupBlob,'2f5dd30f382c3fd632f22eb3d8f191a484161bfa');
  const bytes = readFileSync(resolve(cwd,'avenlab-server/src/assets/blocks/binational_practice_colliders.json'));
  assert.equal(hash(bytes),receipt.collisionSha256);
  const {objects} = JSON.parse(bytes).authored_layout;
  const {landSurvey} = await import(pathToFileURL(resolve(cwd,'frontend/src/worldBuilder/generation/landSurvey.ts')));
  const ribbons = receipt.supports.map(({id,recordSha256}) => {
    const object = objects.find(o => o.id === id);
    assert.equal(hash(JSON.stringify(object)),recordSha256);
    return {id,at:landSurvey([object])};
  });
  const surfaceAt = (x,z) => {
    let top = null;
    for (const ribbon of ribbons) {
      const y = ribbon.at(x,z);
      if (y !== undefined && (!top || top.y < y)) top = {id:ribbon.id,y};
    }
    return top;
  };
  return {surfaceAt, vehicleSetupBlob};
}

export async function measureSharedExit(receipt,worktree) {
  const {surfaceAt, vehicleSetupBlob} = await exitSurface(receipt,worktree);
  const cases = [3608,3606].map(to => {
    const exit = receipt.exits.find(e => e.from === 4291 && e.to === to);
    const interior = exit.bendsDeg.slice(1,-1);
    const i = 1+interior.indexOf(Math.max(...interior));
    return {to,vertex:i,...sweepCorner(...exit.points.slice(i-1,i+2),surfaceAt)};
  });
  return {revision:receipt.revision,roadTool,fixtureHash:receipts.get(receipt.revision),
    exitWitnessSha256:exitWitnessSha256(receipt),worldId:receipt.worldId,vehicleSetupBlob,cases};
}

if (import.meta.main) console.log(JSON.stringify(await measureSharedExit(
  JSON.parse(readFileSync(process.argv[2],'utf8')),process.argv[3]),null,2));
