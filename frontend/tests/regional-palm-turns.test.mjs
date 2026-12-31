import test from "node:test";
import assert from "node:assert/strict";
import { palmTurns } from "../src/worldBuilder/roads/palmTurns.ts";
import { palmLampSites } from "../src/world/palmAvenue.ts";
import { roadSigns } from "../src/world/roadSigns.ts";
import { westSection } from "../src/world/palmWestSurface.ts";
import { palmSection, streetStandards } from "../src/worldBuilder/roads/streetSection.ts";
import { palmWest } from "../src/world/palmWest.ts";
import { palmCrossing } from "../src/world/palmCrossing.ts";
import { palmStation } from "../src/world/palmStation.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { northExits } from "../src/worldBuilder/roads/lotExit.ts";
import { palmSidewalk } from "../src/world/palmSidewalk.ts";
import { faceElevation } from "../src/world/palmNorthGarden.ts";
import station from "../../avenlab-server/src/world/palmStation.json" with {type:"json"};
import medians from "../../avenlab-server/src/world/palmMedians.json" with {type:"json"};
import guides from "../../avenlab-server/tests/fixtures/palm-turns.json" with {type:"json"};
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};

const id=({name,from,to,lane})=>[name,from,to,lane].join("/");
const directions={east:[1,0],west:[-1,0],north:[0,-1],south:[0,1]};
const earlyLefts=["12th/east/south/1","11th/west/north/1","10th/east/south/1"];

test("The guide list respects Harris, the T junctions, right-only approaches and Saturn's double left",()=>{
  const expected=[];
  for(const name of ["Harris","Hollister","Saturn","18th","Thermal","16th","Georgia","13th",
    "Florence","12th","Florida","11th","10th","Emory","9th"]) {
    if(name==="Thermal" || name==="18th") {
      expected.push([name,"west","south",1],[name,"south","east",1]);
      continue;
    }
    for(const side of ["north","south"]) for(const main of ["east","west"]) {
      if(side==="north" && ["16th","Georgia"].includes(name))continue;
      if(!(name==="Harris" && main==="east" && side==="south"))expected.push([name,main,side,1]);
      expected.push([name,side,main,1]);
    }
  }
  expected.push(["Saturn","east","south",2],["Saturn","north","east",2],["Saturn","south","west",2]);
  for(const name of ["15th","16th","Thermal","Alice","Betty","Claire"]) {
    expected.push([name+" North","east","north",1],[name+" North","north","west",1]);
  }
  const turns=palmTurns(1.5);
  assert.deepEqual(turns.map(id).sort(),expected.map(parts=>parts.join("/")).sort());
  for(const t of turns) {
    const {route,from,to}=t;
    const axis=([x,,z],[u,,v],arm)=>{
      const [a,b]=directions[arm];
      assert.ok(((u-x)*a+(v-z)*b)/Math.hypot(u-x,v-z)>.99,id(t));
    };
    axis(route[1],route[0],from);
    axis(route.at(-2),route.at(-1),to);
    let length=0;
    for(let i=1;i<route.length;i++) {
      const step=Math.hypot(...route[i].map((p,k)=>p-route[i-1][k]));
      assert.ok(step>0 && step<=1.5,id(t));
      length+=step;
    }
    assert.ok(length>32,id(t));
  }
  assert.throws(()=>palmTurns(0));
});

test("South connections at Thermal and 18th stay eastbound while Thermal north stays westbound",()=>{
  const turns=palmTurns();
  for(const name of ["Thermal","18th","Thermal North"]) {
    const legs=turns.filter(t=>t.name===name);
    assert.equal(legs.length,2);
    for(const turn of legs)for(const [x,,z] of turn.route) {
      const side=name==="Thermal North"?-1:1;
      assert.ok(side*(z-westSection(x)[2])>3,id(turn));
    }
  }
});

test("Only three early lefts shift from an inner through lane to a full turn lane before the opening",()=>{
  const turns=palmTurns();
  const ahead=(t,x)=>directions[t.from][0]*(x-west.junctions.find(j=>j.name===t.name).x);
  const long=turns.filter(t=>["10th","11th","12th"].includes(t.name) && ahead(t,t.route[0][0])>50);
  assert.deepEqual(long.map(id).sort(),[...earlyLefts].sort());
  for(const t of long) {
    const dir=-directions[t.from][0];
    let last=palmSection.edge(.5),mid=false;
    for(const [x,y,z] of t.route) {
      const distance=ahead(t,x);
      if(distance<20)break;
      const [,grade,crown,,,,,slope]=westSection(x),offset=dir*(z-crown);
      assert.ok(Math.abs(y-grade+Math.abs(offset)*slope)<.001,id(t));
      if(x===t.route[0][0])assert.ok(Math.abs(offset-palmSection.edge(.5))<.001,id(t));
      assert.ok(offset<=last+.001 && last-offset<.12,id(t)+" smooth lane change");
      if(Math.abs(offset-palmSection.edge(0))<.1)mid=true;
      if(distance<=24)assert.ok(Math.abs(offset-palmSection.edge(-.5))<.001,id(t));
      last=offset;
    }
    assert.ok(mid,id(t));
  }
});

// Native driving interpolates the compressed steering inputs every 0.5 m.
function nativeRoute(turn) {
  const points=guides[id(turn)],route=[points[0]];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],n=Math.ceil(2*Math.hypot(b[0]-a[0],b[2]-a[2]));
    for(let k=1;k<=n;k++)route.push(a.map((v,j)=>v+(b[j]-v)*k/n));
  }
  return {...turn,route};
}

// Check the triangles delivered to the renderer independently of the
// sampled guide. Bin them in the same ten-metre cells as native paging.
function pavement(layers,walks) {
  const bins=new Map();
  const key=(x,z)=>x+4096*z;
  for(const part of layers) {
    const {layer,geometry}=part;
    const apron=layer===7 && walks.includes(part);
    if(layer!==2 && !apron)continue;
    const p=geometry.getAttribute("position");
    for(let i=0;i<p.count;i+=3) {
      const tri=[0,1,2].map(j=>[p.getX(i+j),p.getY(i+j),p.getZ(i+j)]);
      // The only non-asphalt contact allowed is a lowered crossing within
      // a north approach. Exclude raised walks and the curb returns.
      if(apron && !northExits.some(e=>tri.every(([x,y,z])=>{
        if(Math.abs(x-e.x)>e.width/2+e.radius+.001)return false;
        const [,h,c,n,,,,fall]=westSection(x);
        return z<=n+.002 && z>=n-streetStandards.walk-.002 && Math.abs(y-h+(c-n)*fall)<.01;
      })))continue;
      const cell=(k,fn)=>Math.floor(fn(...tri.map(q=>q[k]))/10);
      for(let x=cell(0,Math.min);x<=cell(0,Math.max);x++)for(let z=cell(2,Math.min);z<=cell(2,Math.max);z++) {
        const k=key(x,z);
        if(!bins.has(k))bins.set(k,[]);
        bins.get(k).push(tri);
      }
    }
  }
  return (x,y,z)=>bins.get(key(Math.floor(x/10),Math.floor(z/10)))?.some(tri=>{
    const h=faceElevation(tri,x,z);
    return h!==undefined && Math.abs(h-y)<.12;
  });
}

// Separating axes of each trapezoidal median panel and the BRZ footprint.
// This catches a thin raised edge even when it fits between the tires.
function touchesBed(bed,x,z,dx,dz) {
  if(x+3<bed[0][0] || x-3>bed.at(-1)[0])return false;
  for(let i=1;i<bed.length;i++) {
    const [a,,an,,as]=bed[i-1],[b,,bn,,bs]=bed[i];
    if(b<x-3 || a>x+3)continue;
    const separated=([u,v])=>{
      const radius=2.2*Math.abs(dx*u+dz*v)+.9*Math.abs(dx*v-dz*u);
      const project=(p,q)=>(p-x)*u+(q-z)*v;
      const panel=[project(a,an),project(a,as),project(b,bn),project(b,bs)];
      return Math.min(...panel)>radius || Math.max(...panel)<-radius;
    };
    if(![[1,0],[an-bn,b-a],[as-bs,b-a],[dx,dz],[-dz,dx]].some(separated))return true;
  }
  return false;
}

test("All BRZ turn guides keep four tires on the rendered deck and the body clear of islands and posts",t=>{
  const walks=palmSidewalk();
  const layers=[...palmWest(),...palmCrossing(),...palmStation(),...palmStreets(),...walks];
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const supported=pavement(layers,walks);
  const posts=[...roadSigns(layers).filter(s=>s.kind==="post").map(s=>s.position),
    ...palmLampSites(layers).map(({x,y,z})=>[x,y,z])];
  const beds=[...medians.beds,...station.beds];
  const failures=[];
  const turns=palmTurns();
  for(const turn of [...turns,...turns.filter(t=>earlyLefts.includes(id(t))).map(nativeRoute)]) {
    const {route}=turn;
    const before=failures.length;
    const nearby=posts.filter(([x,,z])=>Math.hypot(x-route[0][0],z-route[0][2])<100);
    for(let i=0;i<route.length;i++) {
      const [x,y,z]=route[i],a=route[Math.max(i-1,0)],b=route[Math.min(i+1,route.length-1)];
      const d=Math.hypot(b[0]-a[0],b[2]-a[2]),dx=(b[0]-a[0])/d,dz=(b[2]-a[2])/d;
      const hit=(why,u,v)=>failures.push([id(turn),why,u,v].join(" "));
      // BRZ rear/front axle Z and half track widths from vehicle_setup.rs.
      for(const [f,h] of [[-1.22,.89],[1.38,.84]])for(const w of [-h,h]) {
        const u=x+f*dx-w*dz,v=z+f*dz+w*dx;
        if(!supported(u,y,v))hit("unsupported",u,v);
      }
      for(const [u,,v] of nearby) {
        if(Math.abs((u-x)*dx+(v-z)*dz)<2.4 && Math.abs((v-z)*dx-(u-x)*dz)<1.1)hit("post",u,v);
      }
      if(beds.some(bed=>touchesBed(bed,x,z,dx,dz)))hit("median",x,z);
      if(failures.length!==before)break;
    }
  }
  assert.deepEqual(failures,[]);
});
