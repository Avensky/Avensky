import assert from 'node:assert/strict';
import test from 'node:test';
import plan from '../../avenlab-server/src/world/palmCrossing.json' with {type:'json'};
import north from '../../avenlab-server/src/world/palmNorth.json' with {type:'json'};
import {palmCrossing,onPalmDeck} from '../src/world/palmCrossing.ts';
import {samplePalm,avenueGrade,avenuePaint} from '../src/world/palmAvenue.ts';
import {mainSection} from '../src/world/palmMainSurface.ts';
import {palmEarth,supersededPalm} from '../src/world/palmSurface.ts';
import {elevation} from '../src/world/palmNorthGarden.ts';
import {flyoverDrive} from '../src/game/qa/palmNorthDrive.ts';

test("The old ridge stays under the planted bank from the flyover landing to Palm",()=>{
  for(const [x,z,height] of [[7095.635,14451.387,8.21095],[7095.635,14525.387,3.3352],
      [7115.635,14555.137,4.5036],[7115.635,14575.387,3.6605],[7105.635,14605.387,3.172]]) {
    const u=Math.fround(x),v=Math.fround(z);
    assert.ok(Math.abs(elevation(north.banks,u,v)-height)<.002);
    // The wider turn now extends the protected under-deck cut to the east.
    const expected=z===14555.137?2:height-.35;
    assert.ok(Math.abs(palmEarth(u,10,v)-expected)<.002);
    assert.equal(palmEarth(u,1,v),1);
  }
  // Immediately under the freeway and beyond the return, keep the old
  // ground untouched by this local cut. Neither is an exposed hillside.
  for (const x of [7083,7159]) assert.equal(palmEarth(x,11,14605.387),11);
});

function surfaces(t) {
  const parts=palmCrossing();
  t.after(()=>parts.forEach(({geometry})=>geometry.dispose()));
  const triangles=[];
  for(const {layer,geometry} of parts) {
    const p=geometry.getAttribute("position");
    assert.ok(p.array.every(Number.isFinite));
    if(layer!==2 && geometry.name!=="Palm flyover pavement") continue;
    const pt=i=>[p.getX(i),p.getY(i),p.getZ(i)];
    for(let i=0;i<p.count;i+=3) triangles.push([pt(i),pt(i+1),pt(i+2)]);
  }
  return (x,y,z)=>triangles.some(([a,b,c])=>{
    const u=b[0]-a[0],v=b[2]-a[2],w=c[0]-a[0],s=c[2]-a[2];
    const d=u*s-v*w;
    if(Math.abs(d)<1e-6) return false;
    const r=((x-a[0])*s-(z-a[2])*w)/d,q=((z-a[2])*u-(x-a[0])*v)/d;
    return Math.min(q,r,1-q-r)>-.0002 && Math.abs(y-(a[1]+(b[1]-a[1])*r+(c[1]-a[1])*q))<.14;
  });
}

test("Exit diverge, both lefts, Palm East, straight and Palm West return have continuous rendered support",t=>{
  const surface=surfaces(t);
  for(const [key,route] of Object.entries(north.routes)) for(let i=1;i<route.length;i++) {
    const a=route[i-1],b=route[i], dx=b[0]-a[0],dz=b[2]-a[2],l=Math.hypot(dx,dz);
    for(let j=0;j<l;j+=1) {
      const [x,y,z]=a.map((u,k)=>u+(b[k]-u)*j/l);
      assert.ok(onPalmDeck(x,z),key+' '+i+' camera');
      for(const d of [-.92,0,.92])
        assert.ok(surface(x+d*dz/l,y,z-d*dx/l),key+' '+i+' surface '+[x,y,z,d]);
    }
  }
});
test("Northbound shoulders open into two climbing lanes, then two ramps share a long merge",()=>{
  for(const rows of [north.exit,north.entry]) {
    const [z,x,u,y,h]=rows===north.exit?rows[0]:rows.at(-1);
    assert.ok(Math.abs(y-avenueGrade(x,z))<.002 && Math.abs(h-avenueGrade(u,z))<.002);
  }
  for(let z=14230;z<=14440;z++) {
    const [,l,x,,a]=samplePalm(north.upper,z),[,s,r,b]=samplePalm(north.entry,z);
    assert.ok(x-l>3.65 && r-s>3.65 && Math.abs(x-s)<.002 && Math.abs(a-b)<.002);
  }
  assert.ok(palmEarth(7108,14,14535)<2.1);
  assert.ok(supersededPalm(7080,3,14540));
  assert.ok(!supersededPalm(7020,3,14540) && !supersededPalm(7080,3,14580));
  for(const [x,z,r] of north.piers) assert.ok(Math.abs(x-samplePalm(plan.north,z)[1])>8.95+r);
});

test("The median on Palm opens all the way across the new signal",t=>{
  const paint=avenuePaint();
  t.after(()=>paint.forEach(({geometry})=>geometry.dispose()));
  for(const {layer,geometry} of paint) if(layer===4 || layer===7) {
    const p=geometry.getAttribute('position');
    for(let i=0;i<p.count;i++) assert.ok(p.getX(i)<=7139 || p.getX(i)>=7181 || Math.abs(p.getZ(i)-14659.5)>2.6);
  }
});

test("The northbound crown, shoulder paint and earth meet the installed freeway",t=>{
  const parts=palmCrossing();
  t.after(()=>parts.forEach(({geometry})=>geometry.dispose()));
  const [z,x,y]=plan.north[0], seam=Math.fround(z);
  assert.ok(palmEarth(x,20,seam)<y-.3);
  const [,west,east,,w,e,h]=mainSection(seam);
  assert.ok(palmEarth(x,20,seam-.01)<y-.3);
  assert.equal(palmEarth(west-3,20,seam-.01),20);
  const [,join,outside,level]=north.entry[0];
  assert.ok(Math.abs(join-east)<.001 && Math.abs(join-w)<.001);
  assert.ok(Math.abs(outside-e)<.001 && Math.abs(level-h)<.001);
  const road=parts.find(p=>p.layer===7 && p.geometry.name==="Palm flyover pavement").geometry.getAttribute("position");
  for(const [d,h] of north.crown) {
    const fitted=[];
    for(let i=0;i<road.count;i++) if(road.getZ(i)===seam && Math.abs(road.getX(i)-x-d)<.001)
      fitted.push(road.getY(i));
    assert.ok(fitted.length && fitted.every(v=>Math.abs(v-h)<.001));
  }
  const [tip,cx]=plan.north[1];
  const ends=[];
  for(const {geometry,layer} of parts) if(layer===3) {
    const p=geometry.getAttribute("position");
    const edges=new Set();
    for(let i=0;i<p.count;i++) if(p.getZ(i)===tip && p.getX(i)>cx+7)
      edges.add(p.getX(i));
    if(!edges.size) continue;
    assert.equal(edges.size,2);
    ends.push((Math.max(...edges)+Math.min(...edges))/2-cx);
  }
  ends.sort((a,b)=>a-b);
  assert.equal(ends.length,2);
  assert.ok(Math.abs(ends[0]-7.3)<.001 && Math.abs(ends[1]-12.45)<.001);
});


test("The two right lanes merge before the left joins I-5, leaving a full lane to Exit 5B",()=>{
  const {flyoverLeft,flyoverRight,straight,westRight}=north.routes;
  const center=(route,z)=>samplePalm(route.filter(p=>p[2]<=14520).map(([x,y,z])=>[z,x]).reverse(),z)[1];
  for(let z=14440;z>=14385;z--) {
    const [,west]=samplePalm(north.upper,z),[,,east]=samplePalm(north.entry,z);
    assert.ok(Math.abs(east-west-14.1)<.001,"three full lanes plus shoulders");
    assert.ok(Math.abs(center(flyoverRight,z)-center(flyoverLeft,z)-3.5)<.001);
    assert.ok(center(straight,z)-center(flyoverRight,z)>3.3);
  }
  let last=3.6;
  for(let z=14385;z>=14300;z--) {
    const gap=center(straight,z)-center(flyoverRight,z);
    assert.ok(gap>=-.05 && gap<=last+.002,"first taper must converge");
    last=gap;
  }
  for(let z=14120;z<=14300;z++) {
    for(const incoming of [straight,westRight])
      assert.ok(Math.abs(center(incoming,z)-center(flyoverRight,z))<.05);
    assert.ok(center(flyoverRight,z)-center(flyoverLeft,z)>3.49);
  }
  for(const [z,w,e,y] of north.entry.filter(row=>row[0]<=14170)) {
    const [,main,h]=samplePalm(plan.north,z);
    assert.ok(Math.abs(w-main-8.95)<.001 && Math.abs(e-w-5.4)<.001);
    assert.ok(Math.abs(y-h)<.002);
    assert.ok(onPalmDeck(e-1,z));
  }
  const [,main]=samplePalm(plan.north,14120);
  assert.ok(Math.abs(flyoverLeft.at(-1)[0]-main-5.475)<.002);
  assert.ok(Math.abs(flyoverRight.at(-1)[0]-main-10.7)<.002);
});

test("A stock BRZ starts on each flyover lane and brakes only beyond the second merge",()=>{
  assert.throws(()=>flyoverDrive("straight"));
  for(const lane of ["flyoverLeft","flyoverRight"]) {
    const {rows,signal:[entry,joined]}=flyoverDrive(lane);
    assert.deepEqual(rows[0][0],north.routes[lane][0]);
    assert.deepEqual(rows.at(-1)[0],north.routes[lane].at(-1));
    assert.equal(rows.at(-1)[0][2],14120);
    assert.equal(rows.at(-1)[2],2);
    assert.ok(rows[entry-1][0][2]>14440 && rows[entry][0][2]<=14440);
    assert.ok(rows[joined-1][0][2]>14170 && rows[joined][0][2]<=14170);
    assert.ok(rows.slice(0,joined+1).every(row=>row[2]===9));
    const crest=Math.max(...rows.slice(0,entry).map(([[,y]])=>y));
    assert.ok(Math.abs(crest-(20.16-.765))<.01);
    for(let i=1;i<rows.length;i++){
      const [x,y,z]=rows[i][0], [u,h,v]=rows[i-1][0];
      const step=Math.hypot(x-u,z-v);
      assert.ok(step>.48 && step<=.50001 && Math.abs(y-h)<.105*step);
      if(i>joined) {
        const [,main]=samplePalm(plan.north,z);
        assert.ok(Math.abs(x-main-(lane==="flyoverLeft"?5.475:10.7))<.002);
      }
    }
  }
});
