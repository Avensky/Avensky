import assert from 'node:assert/strict';
import test from 'node:test';
import plan from '../../avenlab-server/src/world/palmCrossing.json' with {type:'json'};
import north from '../../avenlab-server/src/world/palmNorth.json' with {type:'json'};
import {palmCrossing,onPalmDeck} from '../src/world/palmCrossing.ts';
import {samplePalm,avenueGrade,avenuePaint} from '../src/world/palmAvenue.ts';
import {palmEarth,supersededPalm} from '../src/world/palmSurface.ts';

function surfaces(t) {
  const parts=palmCrossing();
  t.after(()=>parts.forEach(({geometry})=>geometry.dispose()));
  const triangles=[];
  for(const {layer,geometry} of parts) {
    const p=geometry.getAttribute("position");
    assert.ok(p.array.every(Number.isFinite));
    if(layer!==2) continue;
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
