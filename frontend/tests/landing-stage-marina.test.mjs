import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { landingStageMarinaDock, marinaDockAssemblies } from "../src/worldBuilder/generation/landingStageMarina.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { localBounds } from "../src/worldBuilder/roads/layoutSnapping.ts";
import { yachtClubLanding } from "../src/worldBuilder/generation/yachtClubLanding.ts";

test("open marina assemblies keep their authored dimensions, floor and submerged collision", () => {
  for (const spec of marinaDockAssemblies) {
    const asset=modelAsset(spec.asset);
    assert.ok(asset,spec.asset);
    for (const rotated of [false,true]) {
      const item=landingStageMarinaDock("test",spec.asset,11,27,
        rotated?spec.width:spec.length,rotated?spec.length:spec.width,-1);
      assert.deepEqual(item.size,asset.size,"no texture or fitting distortion");
      assert.equal(item.yaw,rotated?90:0);
      assert.deepEqual(item.position,[11,-1,27]);
      assert.deepEqual(item.parts,[]);
      assert.equal(item.model.source_sha256,asset.lods[0].sha256);
      assert.equal(item.position[1]+localBounds(item).max[1],-1);
      assert.ok(Math.abs(item.position[1]+localBounds(item).min[1]+2.6)<1e-8);
      assert.equal(item.model.collision.floor,true);
      assert.equal(item.model.collision.walls,true);
    }
    const floor=asset.colliders.find(c=>c.role==="floor"), walls=asset.colliders.find(c=>c.role==="walls");
    assert.ok(floor && walls);
    assert.equal(Math.max(...floor.vertices.map(v=>v[1])),0);
    assert.equal(Math.min(...walls.vertices.map(v=>v[1])),-1.6);
    assert.ok(walls.vertices.every(v=>v[1]<=-.06),"no hidden rail across the boarding edge");
    assert.ok(walls.indices.length>=24,"closed float and fender collision");
    assert.deepEqual(asset.lods.map(l=>l.lod),[0,1,2]);
  }
  assert.throws(()=>landingStageMarinaDock("bad","Unsupported",0,0,12.7,1.4,0),/No authored/);
});

test("every guest, main and finger dock is replaced while all forty member hulls retain native scale", () => {
  for (const seed of [0,1,2,3,17,0xffffffff]) {
    const doc=yachtClubLanding(seed);
    const docks=doc.objects.filter(o=>o.id==="club-guest-dock" || /^club-member-(west|east)$/.test(o.id) || o.id.startsWith("club-finger-"));
    assert.equal(docks.length,23);
    assert.equal(doc.objects.filter(o=>/^marina-moored-club-(west|east)-/.test(o.id)).length,40);
    for (const dock of docks) {
      const asset=modelAsset(dock.model?.asset);
      assert.ok(asset?.id.startsWith("lsp-marina-"),dock.id);
      assert.deepEqual(dock.size,asset.size);
      assert.equal(dock.position[1],-1);
      assert.equal(dock.parts.length,0);
    }
    const fingers=docks.filter(o=>o.id.startsWith("club-finger-"));
    assert.ok(fingers.every(o=>o.size[2]===1.4 && [11.4,14.25].includes(o.size[0])));
  }
});

test("native marina triangles support every T junction and stop hulls at the visible float and fender", async () => {
  await RAPIER.init();
  const world=new RAPIER.World({x:0,y:-9.81,z:0});
  const doc=yachtClubLanding(17), docks=doc.objects.filter(o=>o.model?.asset.startsWith("lsp-marina-"));
  try {
    for (const item of docks) {
      const asset=modelAsset(item.model.asset), halfYaw=item.yaw*Math.PI/360;
      const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...item.position)
        .setRotation({x:0,y:Math.sin(halfYaw),z:0,w:Math.cos(halfYaw)}));
      for (const part of asset.colliders) {
        if (!item.model.visible[part.role] || !item.model.collision[part.role]) continue;
        world.createCollider(RAPIER.ColliderDesc.trimesh(
          Float32Array.from(part.vertices.flat()),Uint32Array.from(part.indices.flat())).setFriction(1.2),body);
      }
    }
    world.step();
    const down=(x,z)=>world.castRay(new RAPIER.Ray({x,y:0,z},{x:0,y:-1,z:0}),2,true);
    for (const spineX of [-118,150]) {
      for (let z=-1.9;z<83.95;z+=.5) {
        const hit=down(spineX,z);
        assert.ok(hit && Math.abs(hit.toi-1)<.0001,"unbroken member spine at "+[spineX,z]);
      }
      for (let station=4;station<=76;station+=18) for (const side of [-1,1]) {
        for (const cross of [-.1,-.01,0,.01,.1]) {
          const x=spineX+side*(1.5+cross), hit=down(x,station);
          assert.ok(hit && Math.abs(hit.toi-1)<.0001,"continuous T joint at "+[x,station]);
        }
      }
    }
    for (const finger of docks.filter(o=>o.id.startsWith("club-finger-"))) {
      const [x,,z]=finger.position, edge=z+.7;
      const fender=world.castRay(new RAPIER.Ray({x,y:-1.28,z:edge+.8},{x:0,y:0,z:-1}),1,true);
      assert.ok(fender && Math.abs(fender.toi-.8)<.001,"boat meets visible rubber fender");
      const hull=world.castRay(new RAPIER.Ray({x,y:-2.3,z:edge+.8},{x:0,y:0,z:-1}),1,true);
      assert.ok(hull && Math.abs(hull.toi-.86)<.001,"submerged hull has closed side collision");
      const rail=world.castRay(new RAPIER.Ray({x,y:-.5,z:edge+.8},{x:0,y:0,z:-1}),3,true);
      assert.equal(rail,null,"boarding edge has no invisible raised rail");
    }
  } finally {
    world.free();
  }
});

test("compact regional bank colliders leave the water between all ten fingers open", async () => {
  await RAPIER.init();
  for (const length of [48,46]) {
    const asset=modelAsset("lsp-marina-regional-bank-"+length);
    assert.ok(asset);
    assert.deepEqual(asset.size,[15.8,1.6,length]);
    const floor=asset.colliders.find(c=>c.role==="floor");
    const area=floor.indices.reduce((sum,indices)=>{
      const [a,b,c]=indices.map(i=>floor.vertices[i]);
      if ([a,b,c].some(p=>p[1]!==0)) return sum;
      return sum+Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
    },0);
    assert.ok(Math.abs(area-(2.1*length+10*6.85*1.3))<.00001,"one coplanar floor at each T joint");
    const world=new RAPIER.World({x:0,y:-9.81,z:0});
    try {
      const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,.75,0));
      for (const part of asset.colliders)
        world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(part.vertices.flat()),Uint32Array.from(part.indices.flat())),body);
      world.step();
      const ray=(x,z)=>world.castRay(new RAPIER.Ray({x,y:1.75,z},{x:0,y:-1,z:0}),4,true);
      const centre=1+length/2;
      for (const station of [7.5,16.5,25.5,34.5,43.5]) for (const side of [-1,1]) {
        for (const x of [side,side*1.049,side*1.05,side*1.051,side*4.4,side*7.8]) {
          const support=ray(x,station-centre);
          assert.ok(support && Math.abs(support.toi-1)<.0001,"bank retains exact individual deck surfaces");
        }
      }
      for (const station of [12,21,30,39]) for (const x of [-7,-4.4,-1.3,1.3,4.4,7])
        assert.equal(ray(x,station-centre),null,"open water remains navigable between boarding fingers");
    } finally { world.free(); }
  }
});
