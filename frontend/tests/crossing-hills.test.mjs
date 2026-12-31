import assert from "node:assert/strict";
import test from "node:test";
import { crossingHills } from "../src/worldBuilder/generation/crossingHills.ts";
import { crossingDefault, crossingProfile } from "../src/worldBuilder/generation/waterCrossings.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { terrainIndices, validateTerrain } from "../src/worldBuilder/document/terrainGrid.ts";
import { emptyLayout, parseLayout } from "../src/worldBuilder/document/layoutDocument.ts";

const point=(o,p)=>p.map((v,i)=>o.position[i]+v*o.size[i]);
function clear(half,x,z,r=0) {
  assert.ok(Math.abs(x)+r<=half-40+.001);
  const central=Math.abs(z)-r>=95 && Math.abs(z)+r<=350;
  const outer=(z-r>=490 && z+r<=755) || (z-r>=-760 && z+r<=-491);
  assert.ok((central && Math.abs(x)-r>=145) || (outer && Math.abs(x)-r>=330), [x,z,r].join(", "));
}

test("both shoreline presets fit the largest export, stay clear of the roads and plant directly on collision triangles",()=>{
  for(const grade of [6,8,10])for(const depth of [54,72])for(const wild of [false,true]){
    const {half}=crossingProfile({...crossingDefault,grade,depth});
    const objects=crossingHills(half,wild);
    assert.ok(objects.length<=480 && Buffer.byteLength(JSON.stringify(objects))<165000);
    assert.ok(objects.reduce((n,o)=>n+(o.terrain?validateTerrain(o.terrain):o.parts.length),0)<=4800);
    const saved=parseLayout({...emptyLayout("coastal_district"),repeat:false,ground:false,objects});
    const floor=landSurvey(saved.objects);
    assert.equal(floor(0,0),undefined);
    for(const o of saved.objects){
      if(o.terrain){
        assert.ok(o.solid && !o.locked && o.terrain.surface==="grass");
        for(const p of o.terrain.points){
          const [x,,z]=point(o,p);
          clear(half,x,z);
        }
      }else{
        const [x,y,z]=o.position;
        clear(half,x,z,Math.hypot(o.size[0],o.size[2])/2);
        assert.ok(!o.solid && !o.locked);
        const burial=o.piece==="scenic-rock"?o.size[1]*.39:.34;
        assert.ok(Math.abs(y+burial-floor(x,z))<.006,o.id);
      }
    }
  }
});

test("continuous grass ridges keep upward winding, buried rims and shared vertices across all eight belts",()=>{
  const half=crossingProfile({...crossingDefault,grade:6,depth:72}).half;
  const items=crossingHills(half,true);
  assert.deepEqual(items,crossingHills(half,true));
  const harbor=crossingHills(half,false);
  const pines=objects=>objects.filter(o=>o.piece==="scenic-pine").length;
  assert.ok(pines(items)>pines(harbor));
  assert.ok(items.some(o=>o.piece==="scenic-rock"));
  const belts=Map.groupBy(items.filter(o=>o.terrain),o=>o.id.slice(0,o.id.lastIndexOf("-")));
  assert.equal(belts.size,8);
  for(const tiles of belts.values()){
    let previous;
    for(const tile of tiles){
      const {columns,points}=tile.terrain;
      const vertices=points.map(p=>point(tile,p));
      const indices=terrainIndices(tile.terrain);
      for(let k=0;k<indices.length;k+=3){
        const [[x,,z],[u,,v],[w,,s]]=indices.slice(k,k+3).map(i=>vertices[i]);
        assert.ok((v-z)*(w-x)-(u-x)*(s-z)>0);
      }
      for(let i=0;i<vertices.length;i+=columns){
        if(previous){
          assert.ok(Math.hypot(...vertices[i].map((v,j)=>v-previous[i+columns-1][j]))<.0001);
        }else assert.ok(vertices[i][1]<-.16);
        if(tile===tiles.at(-1))assert.ok(vertices[i+columns-1][1]<-.16);
      }
      assert.ok(vertices.slice(0,columns).concat(vertices.slice(-columns)).every(v=>v[1]<-.16));
      previous=vertices;
    }
  }
});
