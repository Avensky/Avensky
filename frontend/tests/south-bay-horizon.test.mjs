import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sweetwaterHorizon} from '../src/worldBuilder/generation/sweetwaterHorizon.mjs';
import {landSurvey} from '../src/worldBuilder/generation/landSurvey.ts';

const file=new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url);
const {objects}=JSON.parse(readFileSync(file,'utf8')).authored_layout;
const parts=sweetwaterHorizon();
const finite=p=>p.length===3&&p.every(Number.isFinite);

test('the eastern ranges frame the valley with two distinct high points inside the regional clip', t=>{
  const faces=parts.filter(p=>p.group==='ridge');
  assert.ok(faces.length<20000);
  let north=0,pass=0,south=0;
  const bands=new Set();
  for(const face of faces){
    assert.equal(face.shape,'triangle');
    const [a,b,c]=face.points;
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    const ex=c[0]-a[0],ey=c[1]-a[1],ez=c[2]-a[2];
    const area2=Math.hypot(dy*ez-dz*ey,dz*ex-dx*ez,dx*ey-dy*ex);
    assert.ok(area2>.001 && dz*ex-dx*ez>=-1e-5,'degenerate or folded ridge');
    for(const p of face.points){
      assert.ok(finite(p));
      const x=p[0]-210,z=p[2]-947,angle=Math.atan2(z,x)*180/Math.PI;
      const range=Math.hypot(x,z);
      assert.ok(range>1000 && range<3360);
      const rise=p[1]/range;
      if(angle>-30 && angle<-18)north=Math.max(north,rise);
      if(angle>-3 && angle<3)pass=Math.max(pass,rise);
      if(angle>10 && angle<30)south=Math.max(south,rise);
      if(rise>.03)bands.add(Math.floor(range/1000));
    }
  }
  assert.equal(bands.size,3);
  assert.ok(north>pass+.015 && south>pass+.015);
  t.diagnostic(JSON.stringify({faces:faces.length,north,pass,south}));
});

test('the waterfront hotel and the distant towers stand on dry sites clear of the street system',()=>{
  const land=landSurvey(objects.filter(o=>['sand','grass','dirt'].includes(o.terrain?.surface)));
  const paved=landSurvey(objects.filter(o=>o.terrain?.surface==='firm'));
  const streets=objects.filter(o=>['excavated-road','runway','terminal-hall','pier'].includes(o.piece));
  const foundations=parts.filter(p=>['downtown','coronado'].includes(p.group)&&p.position&&
    p.position[1]-p.size[1]/2<1);
  assert.ok(foundations.length>=30);
  for(const {position:[x,y,z],size:[w,h,d],yaw} of foundations){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<=Math.ceil(w);i++)for(let j=0;j<=Math.ceil(d);j++){
      const a=Math.min(i,w)-w/2,b=Math.min(j,d)-d/2;
      const u=x+a*c+b*s,v=z-a*s+b*c;
      assert.ok(land(u,v)>0 && land(u,v)>=y-h/2,'floating structure at '+[u,v]);
      assert.equal(paved(u,v),undefined);
      for(const road of streets){
        const dx=u-road.position[0],dz=v-road.position[2],angle=road.yaw*Math.PI/180;
        const C=Math.cos(angle),S=Math.sin(angle);
        assert.ok(Math.abs(dx*C-dz*S)>=road.size[0]/2 || Math.abs(dz*C+dx*S)>=road.size[2]/2,road.id);
      }
    }
  }
});

test('preview tower footprints and the moored liner match installed positions without moving ship duplicates',()=>{
  const shells=parts.filter(p=>p.group==='installed'&&p.position[1]-p.size[1]/2<0);
  assert.equal(shells.length,12);
  for(const shell of shells){
    const owner=objects.find(o=>o.piece.startsWith('prefab-tricities-')&&
      Math.hypot(o.position[0]-shell.position[0],o.position[2]-shell.position[2])<.02);
    assert.ok(owner,'missing tower at '+shell.position);
    const swap=Math.abs(owner.yaw)%180===90;
    assert.ok(Math.abs(owner.size[swap?2:0]-shell.size[0])<.02);
    assert.ok(Math.abs(owner.size[swap?0:2]-shell.size[2])<.02);
  }
  const berth=objects.find(o=>o.id==='marina-moored-b-street-celebrity');
  for(const piece of parts) {
    assert.match(piece.color,/^#[0-9a-f]{6}$/);
    assert.ok([0,1,2].includes(piece.detail));
    if(piece.shape!=='triangle') {
      assert.ok(finite(piece.position)&&finite(piece.size)&&piece.size.every(v=>v>0));
      assert.ok(Number.isFinite(piece.yaw));
    }
    if(piece.group==='fleet'){
      for(const i of [0,2])
        assert.ok(Math.abs(piece.position[i]-berth.position[i])+piece.size[i]/2<=berth.size[i]/2+.02);
    }
  }
});
