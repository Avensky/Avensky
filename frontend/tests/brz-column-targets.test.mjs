import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { BRZ_COLUMN_MESH, prepareBrzColumnTargets } from '../src/vehicles/cockpit/brzColumnTargets.ts';

const regions = {
  lights: { min:[-.556564,.670083,-.421250],max:[-.458478,.721316,-.360209] },
  wipers: { min:[-.264408,.670083,-.421162],max:[-.166497,.720440,-.360472] },
};

// Source-safe synthetic topology with the measured source bounds. Subdivided
// boxes exercise seams, indices, component identity and transformed placement;
// no purchased mesh vertices are included in this regression fixture.
function fixture({ lights=true,wipers=true,indexed=false,segments=4 }={}) {
  const positions=[];
  for(const name of ['lights','wipers']) {
    if (!(name==='lights'?lights:wipers)) continue;
    const {min,max}=regions[name], size=max.map((v,i)=>v-min[i]), center=max.map((v,i)=>(v+min[i])/2);
    const shape=new BoxGeometry(...size,segments,segments,segments).toNonIndexed();
    shape.translate(...center);
    positions.push(...shape.getAttribute('position').array); shape.dispose();
  }
  const geometry=new BufferGeometry(); geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  if(indexed) geometry.setIndex(Array.from({length:positions.length/3},(_,i)=>i));
  const source=new Mesh(geometry,new MeshBasicMaterial()); source.name=BRZ_COLUMN_MESH;
  source.position.set(-.00028765,0,-.03913133); source.rotation.y=Math.PI;
  const root=new Group(), authored=new Group(); authored.rotation.y=-.0034442; authored.add(source); root.add(authored);
  root.position.set(30,8,-14); root.rotation.set(.1,.7,-.04); root.scale.set(1.2,1.2,1.2);
  root.updateWorldMatrix(true,true);
  return {root,source,geometry};
}

test('measured static column handles bind in root space without inventing a cruise lever',()=>{
  for(const indexed of [false,true]) {
    const {root,source,geometry}=fixture({indexed});
    const original=geometry.getAttribute('position').array.slice();
    const targets=prepareBrzColumnTargets(root);
    assert.ok(targets?.lights && targets.wipers);
    assert.equal(targets.cruise,undefined);
    assert.deepEqual(geometry.getAttribute('position').array,original,'measurement never edits shared vertex data');
    for(const name of ['lights','wipers']) {
      const point=source.worldToLocal(root.localToWorld(targets[name].clone()));
      const {min,max}=regions[name];
      assert.ok(point.distanceTo(new Vector3(name==='lights'?min[0]:max[0],(min[1]+max[1])/2,(min[2]+max[2])/2))<1e-6);
    }
    const before={lights:targets.lights.clone(),wipers:targets.wipers.clone()};
    root.position.set(-60,-2,70);root.rotation.set(-.2,-1.1,.3);root.updateWorldMatrix(true,true);
    const moved=prepareBrzColumnTargets(root);
    for(const name of ['lights','wipers']) assert.ok(moved[name].distanceTo(before[name])<1e-8,'car movement cannot change a root-local control anchor');
  }
});

test('missing, simplified or mismatched source geometry never claims a physical control',()=>{
  assert.equal(prepareBrzColumnTargets(new Group()),undefined);
  const proxy=fixture({segments:1});
  assert.equal(prepareBrzColumnTargets(proxy.root),undefined,'a box proxy is not verified native column hardware');
  const shifted=fixture(); shifted.geometry.translate(0,.02,0);
  assert.equal(prepareBrzColumnTargets(shifted.root),undefined,'an unrecognized source revision requires new measurement');
  const wheelOnly=fixture(); wheelOnly.source.name='Mesh128_black1_0';
  assert.equal(prepareBrzColumnTargets(wheelOnly.root),undefined,'a steering wheel cannot prove stalk capability');
});

test('one surviving native handle remains usable without creating targets for missing controls',()=>{
  const {root}=fixture({wipers:false});
  const targets=prepareBrzColumnTargets(root);
  assert.ok(targets?.lights);
  assert.equal(targets.wipers,undefined);
  assert.equal(targets.cruise,undefined);
});
