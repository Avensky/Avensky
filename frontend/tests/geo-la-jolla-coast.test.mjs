import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { compactShelf, mergeFlatSeabed } from "../src/worldBuilder/generation/regionalRelief.ts";
import { kelloggPark, laJollaCove } from "../src/worldBuilder/generation/laJollaShore.ts";

const {objects} = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url))).authored_layout;

test("compacting repeated submerged rows and columns preserves the physical triangles' plane heights", () => {
  const crossSection = [-3,-3,-3,-3,-2,-1.7];
  const rows = Array.from({length:7},(_,j) => crossSection.map((h,i) =>
    [i*2.4,h+(i>3 && j>4 ? .23*(j-4) : 0),j*2.8]));
  const after = compactShelf(rows);
  assert.ok(after.length*after[0].length < rows.length*rows[0].length);
  const surface = r => landSurvey([terrainPatch("sample","Shelf test",r,"#677a78")]);
  const a=surface(rows),b=surface(after);
  for(let x=.1;x<12;x+=.37) for(let z=.1;z<16.8;z+=.43)
    assert.ok(Math.abs(a(x,z)-b(x,z)) < .000008);
});

test("flat seabed tiles merge across full edges within the limit and retain their physical footprint", () => {
  const tile=(id,x,z,y)=>terrainPatch(id,id,[[[x,y,z],[x+180,y,z]],[[x,y,z+75],[x+180,y,z+75]]],"#778888");
  const before=[tile("west",0,0,-6),tile("middle",180,0,-6),tile("east",360,0,-6),
    tile("deep",0,75,-7),tile("dry",180,75,2),tile("offset",360,80,-6)];
  const after=mergeFlatSeabed(structuredClone(before));
  assert.equal(after.length,before.length-1);
  assert.ok(after.every(o=>o.size[0]<=512 && o.size[2]<=512));
  const a=landSurvey(before), b=landSurvey(after);
  for(let x=2;x<550;x+=17) for(let z=-1;z<165;z+=11) assert.equal(b(x,z),a(x,z));
});

test("the Cove has a north-facing pocket of walkable sand below two physical sandstone ledges", () => {
  const ground=landSurvey(objects),{x,z}=laJollaCove;
  const pocket=objects.find(o=>o.id==="sd-land-la-jolla-cove");
  assert.ok(pocket?.solid && pocket.terrain.surface === "sand");
  assert.ok(ground(x,z-10) < -.8 && ground(x,z+14) > .65);
  assert.ok(ground(x-22,z+5) > ground(x,z+5)+2 && ground(x+22,z+5) > ground(x,z+5)+2);
  const water=objects.filter(o=>o.id.startsWith("sd-water-"));
  for(let px=x-24;px<=x+24;px+=1.7) for(let pz=z-14;pz<=z+9;pz+=1.6) {
    if (ground(px,pz)<-.02) assert.ok(water.some(t=>Math.abs(px-t.position[0])<=t.size[0]/2 && Math.abs(pz-t.position[2])<=t.size[2]/2));
  }
});

test("the sandy Shores station and bluff aquarium are distinct from the pocket beach", () => {
  const ground=landSurvey(objects);
  const tower=objects.find(o=>o.id==="sd-shores-lifeguard"), aquarium=objects.find(o=>o.id==="sd-birch-aquarium");
  assert.ok(tower?.solid && aquarium?.solid);
  assert.ok(Math.hypot(tower.position[0]-kelloggPark.x,tower.position[2]-kelloggPark.z)<24);
  assert.ok(tower.position[1] >= 0 && aquarium.position[1] > tower.position[1]+4);
  assert.ok(ground(tower.position[0],tower.position[2]) < tower.position[1]+1);
  assert.ok(laJollaCove.x < tower.position[0] && tower.position[2] > aquarium.position[2]);
});
