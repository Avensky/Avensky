import assert from "node:assert/strict";
import test from "node:test";
import { emptyLayout, footprint, parseLayout, partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { fillBlock } from "../src/worldBuilder/generation/geoBlocks.ts";
import { shopFascia } from "../src/worldBuilder/generation/exchangeStreet.ts";

const grade=(x,z)=>.035*x-.025*z;
const tilt=([x,z])=>[.8*x-.6*z+4,.6*x+.8*z-11];
const downtown=[[0,0],[142,0],[142,87],[0,87]].map(tilt);
const sides=ring=>ring.map((a,i)=>[a,ring[(i+1)%ring.length]]);
function inside([x,z],ring){
  return sides(ring).filter(([[a,b],[c,d]])=>(b>z)!==(d>z) && x<a+(z-b)*(c-a)/(d-b)).length%2===1;
}
function distance([x,z],[[a,b],[c,d]]){
  const u=c-a,v=d-b,t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)));
  return Math.hypot(x-a-u*t,z-b-v*t);
}
function samples(ring) {
  return sides(ring).flatMap(([[a,b],[c,d]])=>Array.from({length:40},(_,i)=>[a+(c-a)*i/40,b+(d-b)*i/40]));
}

test("the four landmark sites and storefronts follow graded streets, with stable frontage across seed changes",()=>{
  for(const kind of ["depot","museum","tower","plaza"]){
    const objects=fillBlock(kind,downtown,grade,41,kind);
    parseLayout({...emptyLayout("coastal_district"),objects});
    assert.deepEqual(objects,fillBlock(kind,[...downtown].reverse(),grade,41,kind));
    const alternative=fillBlock(kind,downtown,grade,42,kind);
    assert.notDeepEqual(objects,alternative);
    assert.deepEqual(objects[0],alternative[0]);
    assert.equal(objects.filter(o=>o.piece.startsWith("geo-")).length,1);
    const landmark=objects[0];
    assert.equal(landmark.piece,"geo-"+kind);
    assert.ok(landmark.size[0]>=32 && landmark.size[2]>=30);
    assert.ok(objects.some(o=>o.piece==="street-tree"));
    assert.ok(objects.some(o=>o.piece==="lamp" && o.destruction?.enabled));
    for(const o of objects.filter(o=>o.solid && o.piece!=="lamp")){
      const low=Math.min(...o.parts.filter(p=>p.solid!==false).map(p=>{
        const {position,size}=partTransform(o,p);
        return position[1]-size[1]/2;
      }));
      for(const [x,z] of footprint(o))assert.ok(low<=grade(x,z)-.35,o.id);
    }
  }
  const shops=fillBlock("retail",downtown,grade,71).filter(o=>o.piece==="parcel-shop");
  assert.ok(shops.length>0);
  for(const s of shops){
    assert.ok(shopFascia(s));
    const yaw=s.yaw*Math.PI/180,d=s.size[2]/2+13;
    const front=[s.position[0]+Math.sin(yaw)*d,s.position[2]+Math.cos(yaw)*d];
    assert.ok(sides(downtown).some(e=>distance(front,e)<1e-5));
  }
});

test("diagonal and concave parcels leave room for sidewalks, internal spurs and other buildings",()=>{
  const ring=[[0,0],[145,0],[112,28],[155,54],[141,105],[0,105]].map(tilt);
  const spur=[[0,40],[62,45]].map(tilt);
  const items=fillBlock("mixed",ring,grade,38,undefined,[spur]);
  assert.ok(items.filter(o=>o.piece==="city-building" || o.piece==="parcel-shop").length>=3);
  for(const [i,o] of items.entries()){
    const boundary=samples(footprint(o));
    for(const p of boundary){
      assert.ok(inside(p,ring),o.id);
      for(const e of [...sides(ring),spur])assert.ok(distance(p,e)>=8-1e-6,o.id);
    }
    for(const other of items.slice(i+1)){
      const otherRing=footprint(other);
      assert.ok(!boundary.some(p=>inside(p,otherRing)),o.id+" intersects "+other.id);
    }
  }
  assert.deepEqual(fillBlock("tiny",[[0,0],[80,0],[80,15],[0,15]],grade,1,"tower"),[]);
});

test("a narrow infill frontage keeps its low door trim off the landing but permits a high cornice",()=>{
  const ring=[[0,0],[140,0],[140,75],[0,75]];
  for(const points of [ring,ring.map(tilt)]){
    const generate=(aprons=[])=>fillBlock("infill",points,()=>0,1,undefined,[],aprons);
    const first=generate()[0];
    assert.equal(first.piece,"city-building");
    const a=first.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const apron=gap=>{
      const d=first.size[2]/2+gap+6.18;
      return {x:first.position[0]+s*d,z:first.position[2]+c*d,u:c,v:-s,w:12.36,d:12.36};
    };
    const land=apron(.08);
    const hits=objects=>objects.flatMap(o=>o.parts.filter(p=>{
      const {position:[x,y,z],size:[w,h,d],yaw}=partTransform(o,p);
      if(y-h/2>=3.12||y+h/2<=0)return false;
      // Project the landing onto this part and the part onto the landing.
      const dx=x-land.x,dz=z-land.z,b=Math.cos(yaw),t=Math.sin(yaw);
      return [[land.u,land.v],[-land.v,land.u],[b,-t],[t,b]].every(([u,v])=>
        2*Math.abs(dx*u+dz*v)<w*Math.abs(b*u-t*v)+d*Math.abs(t*u+b*v)+
          land.w*Math.abs(land.u*u+land.v*v)+land.d*Math.abs(land.u*v-land.v*u)-1e-6);
    }));
    assert.ok(hits([first]).length>0);
    const layout=parseLayout({...emptyLayout("coastal_district"),objects:generate([land])});
    assert.equal(hits(layout.objects).length,0);
    assert.deepEqual(generate([apron(.60)])[0],first);
  }
});

test("a shop canopy keeps the pedestrian setback beside an internal spur",()=>{
  const ring=[[0,0],[140,0],[140,75],[0,75]];
  const generate=z=>fillBlock("infill",ring,()=>0,3,undefined,[[[20,0],[20,z]]]);
  const shop=generate(3)[0];
  assert.equal(shop.piece,"parcel-shop");
  const leadingEdge=Math.min(...shop.parts.flatMap(p=>{
    const {position:[,y,z],size:[,h,d]}=partTransform(shop,p);
    return y-h/2<3.12 ? [z-d/2] : [];
  }));
  assert.ok(leadingEdge-3>8 && leadingEdge-4<8);
  assert.ok(shop.position[2]-shop.size[2]/2-4>8,"the core alone would fit");
  const changed=generate(4);
  assert.notDeepEqual(changed[0],shop);
  assert.ok(changed.some(o=>o.piece==="parcel-shop"),"other shops remain available");
});
