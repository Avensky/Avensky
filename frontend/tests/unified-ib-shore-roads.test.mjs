import {workshopInstances} from "../src/world/ibWorkshops.ts";
import {ibWorkshopInstallations} from "../src/world/regionalSurface.ts";
import {BoxGeometry,MeshStandardMaterial,Matrix4} from "three";
import workshops from "../../avenlab-server/src/world/ibWorkshops.json" with {type:"json"};
import assert from "node:assert/strict";
import test from "node:test";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import mesh from "../../avenlab-server/src/world/ibShoreRoads.json" with {type:"json"};
import walks from "../../avenlab-server/src/world/ibShoreWalks.json" with {type:"json"};
import apron from "../../avenlab-server/src/world/ibShoreApron.json" with {type:"json"};
import {coastHeight} from "../src/world/regionalRelief.ts";
import {strandShoreDistance} from "../src/worldBuilder/roads/strandShore.ts";
import {riverDistance} from "../src/world/regionalRivers.ts";
import old from "../../avenlab-server/src/world/streetGround.json" with {type:"json"};
import ib from "../../avenlab-server/src/world/ibGround.json" with {type:"json"};
import trace from "../src/worldBuilder/roads/palmShoreTrace.json" with {type:"json"};
import {streetBlockWindow} from "../src/worldBuilder/roads/streetBlockStream.ts";
import {eighthBlocks} from "../src/world/ibEighth.ts";
import {ibRoadReady,ibShoreBlocks} from "../src/world/ibShoreRoads.ts";
import {bindPalmInstallation,ibShoreInstallations} from "../src/world/regionalSurface.ts";

const manifest = {
  map_revision: "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
  manifest_sha256: "d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
  collision_sha256: "3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  street_ground: 1,
};
const native = { ...manifest, source: "regional_mixed", exit_5a: true, halted: false };
test("shore pavement requires matching native installation and releases on downgrade",()=>{
  const live={...native,ib_ground:1,ib_eighth:1,palm_crossing:1,palm_avenue:2,palm_north:1,palm_streets:1,palm_west:1,ib_shore_roads:1};
  const m=bindPalmInstallation(manifest,{native:live});
  assert.ok(ibShoreInstallations.has(m));
  for(const change of [{halted:true},{ib_ground:0},{ib_shore_roads:undefined},{ib_shore_roads:true},{palm_west:0}])
    assert.ok(!ibShoreInstallations.has(bindPalmInstallation(m,{native:{...live,...change}})));
});

test("regenerate IB pavement and build one surface owner per face at either detail level",()=>{
  execFileSync(process.execPath,["scripts/gis/ib-shore-roads.mjs","--check"],{cwd:fileURLToPath(new URL("../../",import.meta.url))});
  const blocks=ibShoreBlocks();
  assert.ok(blocks.size>10);
  for(const full of [false,true]){
    const count={2:0,7:0};
    for(const block of blocks.values())for(const {layer,geometry} of block.build(full,false)){
      assert.ok(layer===2||layer===7);
      count[layer]+=geometry.index.count/3;
      const normals=geometry.getAttribute("normal");
      for(let i=0;i<normals.count;i++)assert.ok(normals.getY(i)>.95);
      geometry.dispose();
    }
    assert.equal(count[2],mesh.faces.length);
    assert.equal(count[7],walks.faces.length);
  }
});

test("dry support across western blocks and all traced shore streets",()=>{
  const patches=[...ib.patches,old.patches[1]];
  function support(x,z){
    for(const p of patches){
      const i=Math.floor((x-p.x)/p.step),j=Math.floor((z-p.z)/p.step);
      if([0,1].every(r=>[0,1].every(c=>p.rows[j+r]?.[i+c]>-32768)))return true;
    }
    return false;
  }
  for(let x=2910;x<=4510;x+=10)for(let z=14630;z<=15460;z+=10)
    assert.ok(support(x,z),"unsupported block at "+[x,z]);
  for(const line of [...Object.values(trace.routes),...Object.values(trace.links)]){
    for(let i=1;i<line.length;i++){
      const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z;
      const n=Math.ceil(Math.hypot(dx,dz));
      for(let j=0;j<=n;j++)for(const d of [-2,0,2]){
        const u=x+(j*dx-d*dz)/n,v=z+(j*dz+d*dx)/n;
        assert.ok(support(u,v),"unsupported approach at "+[u,v]);
      }
    }
  }
});

test("braking margins remain dry and connected without duplicating existing ground",()=>{
  let cells=0;
  for(const p of apron)for(const [j,row] of p.rows.entries())for(const [i,h] of row.entries()){
    const x=p.x+i*5,z=p.z+j*5;
    assert.ok(coastHeight(x,z)>0 && strandShoreDistance(x,z)<-20 && riverDistance(x,z)>64);
    if(i)assert.ok(Math.abs(h-row[i-1])<=105);
    if(j)assert.ok(Math.abs(h-p.rows[j-1][i])<=105);
    if(!i||!j)continue;
    cells++;
    for(const q of [...ib.patches,...apron,old.patches[1]]){
      if(q===p)continue;
      const u=Math.floor((x-2.5-q.x)/q.step),v=Math.floor((z-2.5-q.z)/q.step);
      assert.ok(![0,1].every(r=>[0,1].every(c=>q.rows[v+r]?.[u+c]>-32768)));
    }
  }
  assert.equal(cells,4*(86+27+160));
});

test("every pavement corner and face centre stays above the native ground diagonal",()=>{
  const patches=[...ib.patches,old.patches[1]];
  for(const surface of [mesh,walks]){
    const points=surface.vertices.map(p=>p.map(v=>Math.fround(v/1000)));
    function check([x,y,z]){
      for(const p of patches){
        const u=(x-p.x)/p.step,v=(z-p.z)/p.step;
        const i=Math.floor(u),j=Math.floor(v);
        const corners=[p.rows[j]?.[i],p.rows[j]?.[i+1],p.rows[j+1]?.[i],p.rows[j+1]?.[i+1]];
        if(!corners.every(n=>n>-32768))continue;
        const [nw,ne,sw,se]=corners,a=u-i,b=v-j;
        const h=a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+ne*(1-b)+sw*(1-a);
        const gap=y-h/(p.step===5?ib.unitsPerMetre:100);
        const apron=surface===walks&&walks.access.find(([cx,cz])=>
          Math.abs(cx-x)<=3.01&&Math.abs(cz-z)<=10.1&&Math.abs(cz-z)>=5.35);
        if(apron){
          const depth=Math.max(0,Math.min(4.55,Math.abs(apron[1]-z)-5.45));
          assert.ok(Math.abs(gap-(.032-.028*depth/4.55))<.0018,"driveway grade at "+[x,z]);
        }else assert.ok(gap>.023,"dirt through road at "+[x,z]);
        return;
      }
      assert.fail("no ground below "+[x,z]);
    }
    points.forEach(check);
    for(const [a,b,c] of surface.faces)
      check(points[a].map((v,i)=>(v+points[b][i]+points[c][i])/3));
  }
});

test("Elm walk and residential driveway interiors have continuous concrete coverage",()=>{
  const triangles=walks.faces.map(face=>face.map(i=>walks.vertices[i].map(v=>Math.fround(v/1000))));
  const bins=new Map();
  for(const t of triangles){
    const xs=t.map(p=>Math.floor(p[0]/10));
    const zs=t.map(p=>Math.floor(p[2]/10));
    for(let i=Math.min(...xs);i<=Math.max(...xs);i++)for(let j=Math.min(...zs);j<=Math.max(...zs);j++){
      const key=i+10000*j;
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push(t);
    }
  }
  function probe(line,x,d){
    const i=line.findIndex(p=>p[0]>=x);
    const [a,b]=line[i-1],[u,v]=line[i];
    const z=b+(v-b)*(x-a)/(u-a)+d;
    assert.ok(bins.get(Math.floor(x/10)+10000*Math.floor(z/10))?.some(t=>t.every(([p,,q],j)=>{
      const [r,,s]=t[(j+1)%3];
      return (r-p)*(z-q)-(s-q)*(x-p)<=0;
    })),"missing concrete at "+[x,z]);
  }
  for(const side of [-1,1]){
    // Fifth ends on the north side. Connecticut meets only the south.
    const east=side<0?[[3533,3781],[3801,4193]]:[[3545,4130],[4152,4193]];
    function check(line,ranges,access){
      for(const [a,b] of ranges)
        for(let x=a;x<=b;x+=.25)for(const d of [3.85,4.55,5.25])probe(line,x,d*side);
      for(const x of access)for(const offset of [-2.4,0,2.4])
        for(let d=4;d<=9.75;d+=.25)probe(line,x+offset,d*side);
    }
    const west=[[2924,3105],[3126,3306],[3326,3511]];
    check(trace.links.elmBeach,[...west,...east],[3010,3200,3420,3650,3930,4170]);
    const blocks=[[2926,3103],[3129,3305],[3329,3507]];
    check(trace.links.donaxBeach,blocks,[3010,3200,3420]);
    for(const line of [[[2914.5,14728.52],[3117.13,14728.88],[3317.59,14730.23],[3517.78,14729.03]],
      [[2914.11,14887.93],[3116.18,14889.17],[3317.49,14890.2],[3522,14891.44]],
      [[2914.1,14968.96],[3115.8,14969.66],[3316.27,14970.34],[3521.62,14971.59]],
      [[2913.72,15128.26],[3115.13,15129.84],[3316.55,15130.86],[3534.95,15132.01]],
      [[2913.05,15209.29],[3114.47,15209.99],[3316.83,15211.34],[3534.38,15212.16]],
      [[2913.05,15288.89],[3115.69,15290.8],[3315.88,15291.71],[3534.29,15291.97]],
      [[2913.04,15369.59],[3113.8,15371.5],[3315.51,15371.86],[3533.35,15372.45]]]){
      check(line,blocks,[3010,3200,3420]);
    }
  }
});

test("IB entry follows displayed asphalt across cell seams, eviction and return",()=>{
  for(const [blocks,x,z] of [[ibShoreBlocks(),3200,15048.97],[eighthBlocks(),4345,15003.15]]){
    const loaded=new Map();
    function drop(key){
      for(const {geometry} of loaded.get(key)??[])geometry.dispose();
      loaded.delete(key);
    }
    const stream=streetBlockWindow(blocks,false,(key,layers)=>{
      drop(key);
      loaded.set(key,layers);
    },drop);
    const ready=(u,v)=>ibRoadReady(loaded,stream.active,u,v);
    assert.equal(ready(x,z),false);
    stream.update(x,z);
    assert.ok(ready(x,z));
    if(x===3200){
      for(const dx of [-.25,0,.25])assert.ok(ready(x+dx,z));
      assert.equal(ready(x,z+4.55),false); // walk
      assert.equal(ready(x,z+8),false); // driveway
      assert.equal(ready(x,z+20),false); // unpaved block
      assert.equal(ibRoadReady(loaded,undefined,x,z),false);
    }
    stream.update(0,0);
    assert.equal(ready(x,z),false);
    stream.update(x,z);
    assert.ok(ready(x,z));
    stream.update(0,0);
  }
});

test("IB workshops share native transforms, leave drive lanes open and release on downgrade",()=>{
  execFileSync(process.execPath,["scripts/gis/ib-workshops.mjs","--check"],{cwd:fileURLToPath(new URL("../../",import.meta.url))});
  const live={...native,ib_ground:1,ib_eighth:1,palm_crossing:1,palm_avenue:2,palm_north:1,palm_streets:1,palm_west:1,ib_shore_roads:1,ib_workshops:1};
  const m=bindPalmInstallation(manifest,{native:live});
  assert.ok(ibWorkshopInstallations.has(m));
  for(const change of [{halted:true},{ib_workshops:0},{ib_workshops:true},{ib_shore_roads:0}])
    assert.ok(!ibWorkshopInstallations.has(bindPalmInstallation(m,{native:{...live,...change}})));
  const cube=new BoxGeometry(),material=new MeshStandardMaterial(),matrix=new Matrix4();
  assert.equal(workshops.length,3);
  for(const site of workshops){
    const batch=workshopInstances(site,cube,material);
    assert.equal(batch.count,site.boxes.length);
    for(const [i,part] of site.boxes.entries()){
      batch.getMatrixAt(i,matrix);
      for(let j=0;j<3;j++){
        assert.ok(Math.abs(matrix.elements[j*5]-part.size[j])<.0001);
        assert.ok(Math.abs(matrix.elements[12+j]+batch.position.getComponent(j)-part.center[j])<.0001);
      }
      if(!part.solid)continue;
      for(const [x,,z] of mesh.vertices){
        assert.ok(Math.abs(x/1000-part.center[0])>part.size[0]/2 ||
          Math.abs(z/1000-part.center[2])>part.size[2]/2,"street obstruction "+site.name);
      }
    }
    batch.dispose();
  }
  cube.dispose();material.dispose();
});

test("IB infill reserves review sites without installing unverified lots",()=>{
  const output=execFileSync(process.execPath,["scripts/gis/ib-infill.mjs"],{cwd:fileURLToPath(new URL("../../",import.meta.url))});
  const plan=JSON.parse(output.toString());
  assert.equal(plan.status,"review-only");
  assert.equal(new Set(plan.candidates.map(p=>p.type)).size,3);
  assert.ok(plan.candidates.every(p=>p.x<3500 && p.relief<=.7));
  assert.equal(plan.commercial.filter(p=>p.kind==="drive-through").length,2);
  assert.ok(plan.candidates.every(p=>p.clearBayLWH.every((v,i)=>v>p.vehicleLWH[i])));
  assert.ok(plan.candidates.some(p=>p.roofPadReview));
  assert.ok(plan.commercial.filter(p=>p.design).every(p=>!p.design.layout && p.design.checks.length>=5));
  assert.ok(plan.civic.some(p=>p.kind==="library"));
});

test("workshop solid envelopes clear long vehicles and the Fitter roof",()=>{
  for(const site of workshops){
    const [width,height,length]=site.h>6?[3.2,4.8,16]:site.h>4.5?[3,4.1,12]:[2.7,3.3,9];
    for(const [u,opening] of site.doors){
      assert.ok(opening>width+1 && site.d>length+2 && site.h>height+.3);
      for(const {center:[x,y,z],size:[w,h,d],solid} of site.boxes){
        if(!solid)continue;
        const lateral=(x-site.x)*site.dz-(z-site.z)*site.dx;
        const depth=(x-site.x)*site.dx+(z-site.z)*site.dz;
        const a=site.dx?d:w,b=site.dx?w:d;
        if(y+h/2<=site.y || y-h/2>=site.y+height)continue;
        if(depth-b/2>length+1 || depth+b/2< -1)continue;
        assert.ok(Math.abs(lateral-u)>(width+a)/2,site.name+" obstructed vehicle path");
      }
    }
    if(site.name==="The Fitter"){
      const roof=site.boxes.filter(p=>p.solid&&p.size[0]>=20&&p.size[2]>=20).sort((a,b)=>b.center[1]-a.center[1])[0];
      assert.ok(roof && roof.center[1]>site.y+site.h);
      assert.ok(site.boxes.filter(p=>p.solid).every(p=>p.center[1]+p.size[1]/2<=roof.center[1]+roof.size[1]/2));
    }
  }
});
