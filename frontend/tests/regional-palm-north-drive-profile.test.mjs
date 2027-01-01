import assert from "node:assert/strict";
import test from "node:test";
import crossing from "../../avenlab-server/src/world/palmCrossing.json" with {type:"json"};
import north from "../../avenlab-server/src/world/palmNorth.json" with {type:"json"};
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};
import {palmVistas} from "../src/game/qa/palmVistas.ts";
import {faceElevation} from "../src/world/palmNorthGarden.ts";
import {exit4Earth,exit4KeyAt} from "../src/world/palmExit4Surface.ts";
import {palmCrossing,crossingY,onPalmDeck} from "../src/world/palmCrossing.ts";
import {palmEarth} from "../src/world/palmSurface.ts";
import {exit4Blocks} from "../src/world/palmExit4.ts";
import {coastHeight} from "../src/world/regionalRelief.ts";
import {streetBlockWindow} from "../src/worldBuilder/roads/streetBlockStream.ts";

// Index the actual rendered triangles. A ray from the sky sees only the
// bridge. Instead check support at tire height and look up from that level
// to include girders, banks and the underside of the concrete slab.
function surfaces() {
  const bins=new Map(), bin=v=>Math.floor(v/16);
  function index(parts,owner) {
    for(const {layer,geometry} of parts) {
      if([2,5,7,20].includes(layer)) {
        const road=layer===2 || geometry.name==="Palm flyover pavement" || geometry.name==="I-5 pavement";
        const p=geometry.getAttribute("position");
        const point=i=>[p.getX(i),p.getY(i),p.getZ(i)];
        for(let i=0;i<p.count;i+=3) {
          const face=[point(i),point(i+1),point(i+2)];
          const xs=face.map(p=>p[0]), zs=face.map(p=>p[2]);
          const item={face,road,owner};
          for(let a=bin(Math.min(...xs)-.001);a<=bin(Math.max(...xs)+.001);a++)
            for(let b=bin(Math.min(...zs)-.001);b<=bin(Math.max(...zs)+.001);b++) {
              const key=a+":"+b;
              if(!bins.has(key))bins.set(key,[]);
              bins.get(key).push(item);
            }
        }
      }
      geometry.dispose();
    }
  }
  index(palmCrossing(true));
  const pages=exit4Blocks();
  // Cache a page's pavement when it first becomes visible. Both levels
  // share the exact same triangles, as checked by the Exit 4 visual test.
  const loaded=new Set();
  const window=streetBlockWindow(pages,true,(key,parts)=>{
    if(!loaded.has(key))index(parts,key);
    else for(const part of parts)part.geometry.dispose();
    loaded.add(key);
  },()=>{});
  return (x,y,z)=>{
    window.update(x,z);
    const owner=exit4KeyAt(x,z);
    const at=" at "+[x,y,z];
    assert.ok(owner ? window.active.has(owner) : onPalmDeck(x,z),"missing page"+at);
    let road=-Infinity,above=Infinity;
    for(const item of bins.get(bin(x)+":"+bin(z))??[]) {
      if(item.owner && !window.active.has(item.owner))continue;
      const h=faceElevation(item.face,x,z);
      if(h===undefined)continue;
      if(item.road && Math.abs(h-y)<.1)road=Math.max(road,h);
      else if(h>y-.1)above=Math.min(above,h);
    }
    assert.ok(Number.isFinite(road),"no pavement at guide height"+at);
    assert.ok(above-road>5,"obstruction "+(above-road)+" m above pavement"+at);
    return {road,above};
  };
}

test("I-5 North keeps both wheel paths under Coronado, Palm and the flyover through the page handoff",()=>{
  const probe=surfaces();
  // Keep the QA eye 1.89 m over the intended layer after a new fit.
  for(const name of ["north","crest","descent","merge","auxiliary"]) {
    const [x,y,z]=palmVistas[name].eye;
    probe(x,y-1.89,z);
  }
  const {coronadoLoopNorth,outerToNorth,northToPalm}=exit.routes;
  function follow(guide,highGround=true) {
    const overhead=new Set(),previous=new Map();
    for(let i=1;i<guide.length;i++) {
      const [x,y,z]=guide[i-1],[a,b,c]=guide[i],dx=a-x,dz=c-z;
      const run=Math.hypot(dx,dz),steps=Math.ceil(run/.5);
      assert.ok(run>0 && run<100,"broken guide at "+[x,y,z]);
      for(let j=0;j<steps;j++)for(const d of [-.96,0,.96]) {
        const u=x+dx*j/steps-dz*d/run,v=z+dz*j/steps+dx*d/run;
        const {road,above}=probe(u,y+(b-y)*j/steps,v);
        if(previous.has(d))assert.ok(Math.abs(road-previous.get(d))<.065,"pavement step at "+[u,v]);
        previous.set(d,road);
        // Stress the freeway cut with a high incoming tile. At the Palm
        // surface intersection the ground follows the existing city grade.
        const ground=highGround ? 30 : coastHeight(u,v);
        const cut=palmEarth(u,crossingY(u,ground,v,false),v);
        assert.ok(exit4Earth(u,cut,v)<road-.1,"terrain at "+[u,v]);
        if(Number.isFinite(above) && d===0) {
          if(Math.abs(v-15475.615)<9)overhead.add("Coronado");
          if(Math.abs(v-14659.5)<9)overhead.add("Palm");
          if(Math.abs(v-14603)<20)overhead.add("flyover");
        }
      }
    }
    return [...overhead];
  }
  const through=crossing.north.filter(([z])=>z>14430).reverse().map(([z,x,y])=>[Math.round((x+5.475)*1e4)/1e4,y,z]);
  assert.deepEqual(northToPalm.at(-1),through[0]);
  assert.deepEqual(follow([...coronadoLoopNorth,...northToPalm,...through.slice(1)]),["Coronado","Palm","flyover"]);
  assert.deepEqual(follow(outerToNorth),["Coronado"]);
  assert.deepEqual(follow(exit.routes.coronadoUnderNorth),["Coronado"]);
  // Both decks share one skew bearing. The low western end of a girder can
  // clip the opposing acceleration lane even if I-5 North is clear.
  assert.deepEqual(follow(exit.routes.coronadoLoopSouth),["Coronado"]);
  assert.deepEqual(follow(exit.routes.coronadoUnderSouth),["Coronado"]);
  // Follow the branch used by the native BRZ drive up to Palm Avenue.
  follow([northToPalm.at(-1),...north.routes.diverge,...north.routes.left.slice(1)],false);
  // The two upper ramps have their own support over the same low road.
  for(const lane of [north.routes.flyoverLeft,north.routes.flyoverRight])follow(lane);
});
