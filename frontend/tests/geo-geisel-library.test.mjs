import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { geo } from "../src/worldBuilder/generation/miniSanDiegoProjection.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { local } from "../src/worldBuilder/generation/miniSanDiegoDestinations.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";
import { geiselSite, geiselSize, hasGeiselStructure, libraryFloors } from "../src/worldBuilder/generation/geiselLibrary.ts";
import { makePieceObject, pieceById } from "../src/worldBuilder/document/layoutDocument.ts";
import { signNames, waterfrontSign } from "../src/worldBuilder/generation/waterfrontSigns.ts";
import { geiselGeometry } from "../src/worldBuilder/scene/geiselGeometry.ts";

const doc=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url))).authored_layout;
const library=doc.objects.find(o=>o.id==="sd-geisel-library");
test("the UCSD library sits at its university GIS anchor and clears the driver's sightline from the Torrey approach",()=>{
  const {x,z}=geo(-117.237557602,32.881167434), surface=landSurvey(doc.objects);
  assert.equal(library.position[0],x);
  assert.equal(library.position[2],z);
  const levels=surface.footprint(x,z,geiselSite.w,geiselSite.d,geiselSite.yaw);
  assert.ok(Math.abs(library.position[1]-levels.high-.035)<1e-5);
  const base=library.parts[0];
  assert.ok(library.position[1]+(base.position[1]-base.size[1]/2)*library.size[1] < levels.low);
  const roads=miniSanDiegoRoads().paths, near=nearestSanDiegoRoad(roads,x,z);
  assert.equal(near.path.id,"sd-torrey");
  assert.ok(near.distance>25 && near.distance<55 && near.point[0]<x);
  for(const u of [-.5,0,.5]) for(const v of [-.5,0,.5]){
    const [px,pz]=local(geiselSite,u*geiselSite.w,v*geiselSite.d);
    const road=nearestSanDiegoRoad(roads,px,pz);
    assert.ok(road.distance-road.width/2>5);
  }
  const eye=near.point[1]+1.6, crown=library.position[1]+libraryFloors[5].base+1.75;
  for(let i=0;i<=20;i++){
    const t=i/20;
    const elevation=surface(near.point[0]*(1-t)+x*t,near.point[2]*(1-t)+z*t);
    assert.ok(elevation!==undefined && eye*(1-t)+crown*t-elevation>.75);
  }
});

test("the library can be placed, edited and signed in World Builder with a single original facade mesh",()=>{
  const piece=pieceById("geo-geisel-library");
  const copy=makePieceObject(piece,"another-library","Another library",[-15,8,30],35);
  assert.ok(hasGeiselStructure(copy) && hasGeiselStructure(library));
  assert.ok(!hasGeiselStructure({...copy,parts:copy.parts.filter((_,i)=>i!==2)}));
  assert.equal(signNames[waterfrontSign(copy).row],"UC San Diego · Geisel Library");
  assert.equal(waterfrontSign({...copy,parts:copy.parts.filter(p=>p.solid!==false)}),undefined);
  assert.ok(libraryFloors[3].radius>libraryFloors[0].radius && libraryFloors[3].radius>libraryFloors[5].radius);
  const mesh=geiselGeometry(), vertices=mesh.getAttribute("position");
  assert.ok(mesh.index.count/3<9000);
  const beds=[0,0];
  for(let i=0;i<vertices.count;i++){
    assert.ok(Math.abs(vertices.getX(i))<.5 && Math.abs(vertices.getZ(i))<.5);
    assert.ok(vertices.getY(i)>=0 && vertices.getY(i)<=1);
    const x=vertices.getX(i)*geiselSize[0], y=vertices.getY(i)*geiselSize[1], z=vertices.getZ(i)*geiselSize[2];
    if(y>.9 && y<2 && z>6.3 && z<11.5){
      if(x>5 && x<12) beds[1]++;
      if(x< -7 && x> -13) beds[0]++;
      assert.ok(Math.abs(x)>2,"the sign-to-lobby walk remains open");
    }
  }
  assert.ok(beds.every(vertices=>vertices>150),"raised foliage flanks both sides of the plaza approach");
  mesh.dispose();
});
