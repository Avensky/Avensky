import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import { avenueBrush } from "../src/world/palmAvenue.ts";
import { stationTrack } from "../src/world/stationTrack.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";

const {rail,beds}=plan;
const {x,y,z,north,south,spacing,offset}=rail;

function sample() {
  const g=avenueBrush(),posts=[],boxes=[],tiles=[];
  stationTrack({...g,
    post:(...args)=>posts.push(args),
    box:(...args)=>boxes.push(args),
    quad:(layer,...points)=>{
      // Collect only horizontal trim in the track envelope, at float32
      // precision as it reaches the view. Include any new overlapping face.
      const [a,b,c,d]=points.map(p=>p.map(Math.fround));
      if([a,b,c,d].every(p=>Math.abs(p[0]-x)<4 && Math.abs(p[1]-y)<.10 && p[1]===a[1]))
        tiles.push({layer,l:a[0],r:c[0],from:a[2],to:b[2],h:a[1]});
    },
  },rail,beds);
  return {posts,boxes,tiles};
}

test("Palm crossing has continuous gauge and flush, non-overlapping panels across road and walks",()=>{
  const {tiles}=sample();
  for(const side of [-1,1]) {
    const center=x+side*spacing/2;
    const track=tiles.filter(t=>Math.abs((t.l+t.r)/2-center)<1.6);
    const heads=track.filter(t=>t.layer===17).sort((a,b)=>a.l-b.l);
    assert.equal(heads.length,2);
    assert.ok(Math.abs(heads[1].l-heads[0].r-1.435)<.001);
    for(const head of heads) {
      assert.equal(head.from,Math.fround(north));
      assert.equal(head.to,Math.fround(south));
    }
    // Check each span, including the slim expansion joints themselves.
    const cuts=[...new Set(track.flatMap(t=>[t.from,t.to]))].sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++) {
      const v=(cuts[i-1]+cuts[i])/2;
      if(Math.abs(v-z)>14.15) continue;
      const row=track.filter(t=>v>t.from && v<t.to).sort((a,b)=>a.l-b.l);
      assert.equal(row[0].l,Math.fround(center-1.4));
      assert.equal(row.at(-1).r,Math.fround(center+1.4));
      for(const [k,tile] of row.entries()) {
        assert.ok(tile.r>tile.l && tile.h===heads[0].h && tile.layer!==13);
        if(k) assert.equal(row[k-1].r,tile.l);
        const h=elevation(Math.abs(v-z)<12?plan.deck:plan.walks,(tile.l+tile.r)/2,v);
        assert.ok(tile.h>h && tile.h-h<.03);
      }
    }
  }
});

test("Each gate's foundation sits on its own curved island or curb, with a cantilever over the approach",()=>{
  const {posts,boxes}=sample();
  for(const d of [-1,1]) {
    const u=x-d*offset;
    const feet=posts.filter(([layer,cx])=>layer===7 && cx===u);
    assert.equal(feet.length,2);
    for(const [,cx,h,cz,r] of feet) {
      for(let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        assert.ok(Math.abs(h-elevation(plan.walks,cx+r*Math.cos(a),cz+r*Math.sin(a)))<.002);
      }
    }
    assert.ok(boxes.some(([layer,cx,h,cz,,,span])=>layer===8 && cx===u && h>y+5.5 && (cz-z)*d>0 && span>8));
  }
});
