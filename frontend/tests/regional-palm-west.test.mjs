import test from "node:test";
import assert from "node:assert/strict";
import plan from "../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import west from "../../avenlab-server/src/world/palmWest.json" with { type: "json" };
import { buildPalmWest } from "../src/worldBuilder/roads/palmWest.ts";
import { avenueGrade, samplePalm } from "../src/world/palmAvenue.ts";
import { palmParkingBays, palmWest, onPalmWest } from "../src/world/palmWest.ts";
import { palmStops } from "../src/world/palmStops.ts";
import { palmWestEarth, supersededWest, westSection } from "../src/world/palmWestSurface.ts";
import { bindPalmInstallation, palmWestInstallations, palmCrossings } from "../src/world/regionalSurface.ts";

test("Both BRZ axles stay on one grade at the east stop and west launch",()=>{
  const [end, height, lane] = west.routes.east.at(-1);
  const [start, backHeight, backLane] = west.routes.west[0];
  assert.equal(end,7110);
  assert.equal(start,end);
  // The stop controller applies the brake over the last 3.5 m. Include
  // the wheelbase and both sides of the car throughout that interval.
  for(let x=end-5.5;x<=end+2;x+=.25) {
    for(const [z,level] of [[lane,height],[backLane,backHeight]]) {
      for(const side of [-.8,.8]) {
        const crossfall = Math.sign(z-14659.5)*side*.015;
        assert.ok(Math.abs(avenueGrade(x,z+side)+crossfall-level)<.0001);
      }
    }
    const crown=samplePalm(plan.palm,x)[1];
    assert.ok(Math.abs(crown-avenueGrade(x,14659.5))<1e-6);
    assert.ok(Math.abs(crown-samplePalm(plan.bike,x)[1]-.14)<1e-6);
  }
});

test("Palm West regenerates on the existing Saturn seam, with a separate fork beyond 9th",()=>{
  assert.deepEqual(buildPalmWest(plan.stations[0]),west);
  assert.deepEqual(west.sections.at(-1),plan.stations[0]);
  const [fork,eighth,ninth]=west.junctions;
  assert.equal(fork.name,"Delaware");
  assert.equal(ninth.name,"9th");
  assert.equal(eighth.south,0);
  assert.ok(Math.abs(ninth.x-fork.x-232)<2);
  assert.equal(west.junctions.length,15);
  for(const {x,y,z,north,south} of west.junctions) {
    assert.ok(Math.abs(westSection(x)[1]-y)<.025);
    assert.ok(palmWestEarth(x,20,z)<y-.45);
    if(north) assert.ok(onPalmWest(x,z-north+3));
    if(south) assert.ok(onPalmWest(x,z+south-3));
  }
  for(let i=1;i<west.sections.length;i++) {
    const [x,y]=west.sections[i],[u,v]=west.sections[i-1];
    assert.ok(x>u && x-u<=12.001 && Math.abs((y-v)/(x-u))<.035);
  }
  assert.equal(supersededWest(4548,14716),false);
  assert.equal(supersededWest(4215,14585),false);
  assert.equal(supersededWest(4350,14630),true);
  assert.equal(supersededWest(7000,14660),false);
});

test("Westbound Palm adds parking outside the bike lane and keeps both types of far-side stops",()=>{
  const southTurn=x=>{
    const a=west.sections.findLast(r=>r[0]<=x),b=west.sections.find(r=>r[0]>x);
    const width=([u])=>{
      const t=Math.min(1,Math.max(0,(u-5811.0526)/(5858.6316-5811.0526)));
      return 3.55*t*t*(3-2*t)*Math.min(1,(5944-u)/14);
    };
    return width(a)+(width(b)-width(a))*(x-a[0])/(b[0]-a[0]);
  };
  const extra=x=>{
    const [,,c,n,s]=westSection(x);
    assert.ok(Math.abs(s-c-17.6-(x>5811.0526 && x<5944 ? southTurn(x) : 0))<.001,"east curb at "+x);
    return c-17.6-n;
  };
  for(const x of [4600,4900,5300,6000,6300]) assert.ok(Math.abs(extra(x)-3.1)<.001);
  assert.ok(Math.abs(extra(5800)-1.55)<.001);
  assert.ok(Math.abs(extra(4432))<.001);
  const street=name=>west.junctions.find(j=>j.name===name).x;
  let clear=0;
  for(let x=street("13th");x<street("16th");x++) if(Math.abs(extra(x))<.001) clear++;
  assert.ok(clear>(street("16th")-street("13th"))/2);
  for(const route of Object.values(palmStops)) {
    assert.deepEqual(route.west.map(s=>s.name),["18th","16th","13th","11th","9th"]);
    for(const stop of route.west) for(let x=stop.x-9;x<=stop.x+9;x++) {
      assert.ok(Math.abs(extra(x)-3.1)<.001);
      const [,,c,n]=westSection(x);
      assert.ok(onPalmWest(x,n+.2) && onPalmWest(x,c-17.8));
    }
  }
});

test("Three westbound lanes and both bicycle boundaries stay aligned as curb space changes",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  const p=layers.find(l=>l.layer===3).geometry.attributes.position;
  for(const [x,shift,stall] of [[4800,0,true],[5520,0,false],[5800,0,false],[6440,1.2672,false]]) {
    const c=westSection(x)[2],offsets=[];
    for(let i=0;i<p.count;i++) if(Math.abs(p.getX(i)-x)<.1) offsets.push(c-p.getZ(i)-shift);
    for(const [line,half] of [[6.85,.0675],[10.4,.07],[13.95,.07],[14.5,.0475],[17.18,.055]])
      for(const d of [-1,1]) assert.ok(offsets.some(v=>Math.abs(v-line-d*half)<.002),String([x,line,d]));
    assert.equal(offsets.some(v=>v>17.6),stall);
  }
});

test("The old crossing receipt cannot replace the western corridor",()=>{
  const manifest={
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
    collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  };
  const native={...manifest,source:"regional_mixed",halted:false,exit_5a:true,palm_crossing:1,palm_avenue:2,palm_north:1};
  const prior=bindPalmInstallation(manifest,{native:{...native,palm_west:1}});
  assert.ok(!palmCrossings.has(prior) && !palmWestInstallations.has(prior));
  native.palm_streets=1;
  const old=bindPalmInstallation(prior,{native});
  assert.ok(palmCrossings.has(old) && !palmWestInstallations.has(old));
  const live=bindPalmInstallation(old,{native:{...native,palm_west:1}});
  assert.ok(palmWestInstallations.has(live));
  assert.ok(!palmWestInstallations.has(bindPalmInstallation(live,{native})));
  assert.ok(!palmWestInstallations.has(bindPalmInstallation(live,{native:{...native,palm_west:1,halted:true}})));
});

test("Both directions and both branches stay on the rendered deck with clearance at all four tires",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  for(const {geometry} of layers) assert.ok(geometry.attributes.position.array.every(Number.isFinite));
  const p=layers.find(l=>l.layer===2).geometry.attributes.position;
  const bins=new Map();
  for(let i=0;i<p.count;i+=3) {
    const v=[0,1,2].map(k=>p.getX(i+k));
    for(let j=Math.floor(Math.min(...v));j<=Math.floor(Math.max(...v));j++) {
      if(!bins.has(j)) bins.set(j,[]);
      bins.get(j).push(i);
    }
  }
  function surface(x,y,z) {
    for(const i of bins.get(Math.floor(x))??[]) {
      const u=p.getX(i),v=p.getZ(i),h=p.getY(i);
      const a=p.getX(i+1)-u,b=p.getZ(i+1)-v,c=p.getX(i+2)-u,d=p.getZ(i+2)-v;
      const r=((x-u)*d-(z-v)*c)/(a*d-b*c),s=((z-v)*a-(x-u)*b)/(a*d-b*c);
      if(Math.min(r,s,1-r-s)>=-.0001 &&
        Math.abs(y-h-r*(p.getY(i+1)-h)-s*(p.getY(i+2)-h))<.12) return true;
    }
    return false;
  }
  for(const route of Object.values(west.routes)) for(let i=1;i<route.length;i++) {
    const a=route[i-1],b=route[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    for(let j=0;j<=length;j+=.5) {
      const [x,y,z]=a.map((n,k)=>n+(b[k]-n)*j/length);
      if(x>6514) continue;
      assert.ok(onPalmWest(x,z));
      for(const f of [-1.3,1.3]) for(const w of [-.83,.83])
        assert.ok(surface(x+(f*dx-w*dz)/length,y,z+(f*dz+w*dx)/length),String([x,y,z]));
    }
  }
});

test("16th adds a full eastbound turn outside the continuous cycle strip",()=>{
  for(const x of [5810,5860,5890,5926,5944,5969]) {
    const [,,c,,s]=westSection(x);
    const full=x>=5860 && x<5930;
    assert.ok(Math.abs(s-c-(full?21.15:17.6))<.001);
    assert.ok(onPalmWest(x,c+15.82));
    if(full)for(const offset of [18.1,19.375,20.65])assert.ok(onPalmWest(x,c+offset));
  }
  const positions=palmWest();
  try {
    const paint=positions.find(o=>o.layer===3).geometry.attributes.position;
    const offsets=[];
    for(let i=0;i<paint.count;i++)if(Math.abs(paint.getX(i)-5890)<.01)
      offsets.push(paint.getZ(i)-westSection(5890)[2]);
    for(const stripe of [13.95,14.5,17.18,20.86]) assert.ok(offsets.some(u=>Math.abs(u-stripe)<.09));
  }finally{positions.forEach(o=>o.geometry.dispose());}
});

test("Each westbound bay clears complete intersections, bus zones and tapers",()=>{
  const bays=palmParkingBays();
  assert.ok(bays.length>60);
  for(const {start,end,station} of bays){
    assert.equal(station,(start+end)/2);
    assert.equal(end-start,8);
    for(const {x,half} of west.junctions)assert.ok(end<=x-half-8 || start>=x+half+8);
    for(const {x} of [...palmStops.bus.west,...palmStops.loading.west])
      assert.ok(end<=x-11 || start>=x+11);
  }
});
