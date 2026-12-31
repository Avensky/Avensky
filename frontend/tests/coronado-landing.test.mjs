import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { terrainIndices } from '../src/worldBuilder/document/terrainGrid.ts';
import { buildDrivingMap, laneTurn } from '../src/navigation/lanes/drivingLanes.ts';

test('Coronado landing supports the turn without changing directed lanes',async()=>{
  const layout=JSON.parse(readFileSync(new URL('../../avenlab-server/src/assets/blocks/binational_practice_colliders.json',import.meta.url))).authored_layout;
  const objects=layout.objects;
  const id='coronado-village-apron';
  const before=objects.filter(o=>o.id!==id);
  assert.equal(before.length,objects.length-1);
  const map=buildDrivingMap(objects);
  assert.deepEqual(map,buildDrivingMap(before));
  // Unrelated regional road additions can shift array indices. Bind the same
  // directed turn to its stable pavement owners instead of a stale lane number.
  const bridge=map.lanes.find(l=>l.road==='bay-bridge-1' &&
    l.next.some(id=>map.lanes[id].road==='bay-village-0'));
  assert.ok(bridge,'the retained bridge-to-village turn');
  const villageId=bridge.next.find(id=>map.lanes[id].road==='bay-village-0');
  const village=map.lanes[villageId];
  assert.equal(bridge.road,'bay-bridge-1');
  assert.equal(village.road,'bay-village-0');
  assert.ok(bridge.next.includes(villageId));
  const triangles=[];
  for(const o of objects.filter(o=>[id,'bay-bridge-1','bay-village-0','bay-park-0'].includes(o.id))){
    assert.ok(o.solid && o.yaw===0 && o.terrain.surface==='firm');
    const vertices=o.terrain.points.map(p=>p.map((v,i)=>v*o.size[i]+o.position[i]));
    const indices=terrainIndices(o.terrain);
    for(let i=0;i<indices.length;i+=3) triangles.push([o.id,...indices.slice(i,i+3).map(k=>vertices[k])]);
  }
  {
    function check(x,y,z,tolerance) {
      for(const [name,a,b,c] of triangles){
        const dx=b[0]-a[0],dz=b[2]-a[2],ex=c[0]-a[0],ez=c[2]-a[2];
        const det=dx*ez-dz*ex;
        const u=((x-a[0])*ez-(z-a[2])*ex)/det,v=((z-a[2])*dx-(x-a[0])*dz)/det;
        if(u>=0 && v>=0 && u+v<=1 && Math.abs(a[1]+u*(b[1]-a[1])+v*(c[1]-a[1])-y)<=tolerance) return name;
      }
      assert.fail(JSON.stringify({x,y,z}));
    }
    assert.equal(check(-129.53775,2.95356,353.23859,.02),id);
    const points=[bridge.end,...laneTurn(bridge,village)];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
      const n=Math.ceil(d/.02);
      for(let j=0;j<=n;j++) for(const w of [-1.05,0,1.05]){
        check(a.x+dx*j/n-w*dz/d,a.y+(b.y-a.y)*j/n,a.z+dz*j/n+w*dx/d,.05);
      }
    }
  }
});
