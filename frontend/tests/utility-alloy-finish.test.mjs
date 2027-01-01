import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from 'three';
import { prepareUtilityAlloys } from '../src/vehicles/tools/utilityAlloyFinish.ts';

function mesh(name, material, vertices=8, indices=12, width=.3) {
  const g=new BufferGeometry();
  const points=Array.from({length:vertices},(_,i)=>[i%2?width:-width,i%4<2?-1:1,i%8<4?-1:1]).flat();
  g.setAttribute('position',new Float32BufferAttribute(points,3));
  g.setAttribute('uv',new Float32BufferAttribute(new Float32Array(vertices*2),2));
  g.setIndex(Array.from({length:indices},(_,i)=>i%vertices));
  const n=new Mesh(g,material); n.name=name; return n;
}
const isAlloy=m=>m.customProgramCacheKey().includes('-turned-alloy');
function shader(m){
  const s={uniforms:{},vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader};
  m.onBeforeCompile(s);
  assert.equal((s.fragmentShader.match(/float brushing=/g)??[]).length,1);
  return s.fragmentShader;
}
test('pickup wheel-only finish excludes stowed spares and rejects incomplete sets',()=>{
  const root=new Group(), axle=new Group();
  const original=new MeshStandardMaterial({name:'Street_Alloy',map:new Texture(),color:0x777777});
  const wheels=['Front_Left','Front_Right','Rear_Left','Rear_Right'].map((tag,i)=>{
    const parent=new Group(); parent.name='Wheel_'+tag;
    const n=mesh('rim',original);parent.add(n);(i<2?root:axle).add(parent);return n;
  });
  const spare=mesh('spare',original), body=mesh('body',original);root.add(spare,body);
  assert.equal(prepareUtilityAlloys('review-f150-raptor-crew',root),undefined);
  const restore=prepareUtilityAlloys('review-f150-raptor-crew',root,axle);
  assert.ok(restore);
  for(const n of wheels){assert.ok(isAlloy(n.material));assert.equal(n.material.roughness,.32);assert.equal(n.material.map,original.map);shader(n.material);}
  assert.equal(spare.material,original);assert.equal(body.material,original);
  restore();restore();for(const n of wheels)assert.equal(n.material,original);
});
test('shared atlas only changes exact wheel slots, retains map and source PBR and restores',()=>{
  const root=new Group(),original=new MeshStandardMaterial({name:'MediumTruck01',map:new Texture(),roughness:.85,metalness:0});
  const wheels=['WheelBL007','WheelBR007','WheelFL007','WheelFR006'].map((name,i)=>mesh(name,original,i<2?190:215,i<2?594:702,i<2?.85:.35));
  const body=mesh('Body',original,190,594);root.add(...wheels,body);
  const restore=prepareUtilityAlloys('stage-medium-truck',root);assert.ok(restore);
  for(const n of wheels){
    assert.notEqual(n.material,original);assert.equal(n.material.map,original.map);
    assert.equal(n.material.roughness,.85);assert.equal(n.material.metalness,0);
    const s=shader(n.material);assert.match(s,/float alloyMask=clamp/);assert.match(s,/metalnessFactor=mix\(metalnessFactor,0.78,alloyMask\)/);
    assert.match(s,/roughnessFactor=mix\(roughnessFactor,/);
  }
  assert.equal(body.material,original);restore();for(const n of wheels)assert.equal(n.material,original);
  wheels[0].geometry.setIndex([0,1,2]);assert.equal(prepareUtilityAlloys('stage-medium-truck',root),undefined);
});
test('ambulance exact faces only, tread, body, and donor materials stay untouched',()=>{
  const root=new Group();const rules=[['lb',52,1837,4674],['lf',56,1276,3114],['rb',50,1837,4674],['rf',54,1249,3114]];
  const faces=[],treads=[];
  for(const [tag,slot,v,i] of rules){
    const g=new Group();g.name='wheel_'+tag;
    const mat=new MeshStandardMaterial({name:'Material_'+slot,map:new Texture(),roughness:.7});
    const rim=mesh('face',mat,v,i),tread=mesh('tread',new MeshStandardMaterial({name:'Material_'+(slot+1)}));
    g.add(rim,tread);root.add(g);faces.push([rim,mat]);treads.push([tread,tread.material]);
  }
  const restore=prepareUtilityAlloys('stage-silverado-ambulance',root);assert.ok(restore);
  for(const [n,m] of faces){assert.notEqual(n.material,m);assert.match(shader(n.material),/smoothstep\(\.06,\.14,\(alloyPosition.x-/);}
  for(const [n,m] of treads)assert.equal(n.material,m);
  restore();for(const [n,m] of faces)assert.equal(n.material,m);
});

test('Tatra six fitted wheel assemblies normalize alloy and tread only, including detached axles',()=>{
  const root=new Group(),axles=new Group(),source=new MeshStandardMaterial({name:'Material.001',map:new Texture()});
  const data=[
    ['FrontLeft',[[3513,6402],[3028,3300],[81,81]]],['FrontRight',[[3417,6300],[3155,3411],[69,69]]],
    ['MiddleLeft',[[6732,11166],[4762,5718],[532,540]]],['MiddleRight',[[6473,9699],[4782,6174],[1210,1554]]],
    ['RearLeft',[[5049,8184],[6308,8604],[611,633]]],['RearRight',[[5487,8814],[6082,7998],[615,615]]],
  ];
  const wheels=[];
  for(const [name,parts] of data){const hub=new Group();hub.name='Tatra'+name;axles.add(hub);
    for(const [i,[v,k]] of parts.entries()){const n=mesh(name+'_Object_'+(19+i),source,v,k);hub.add(n);wheels.push(n);}}
  const body=mesh('TatraDumpBody',source);root.add(body);
  assert.equal(prepareUtilityAlloys('stage-tatra-815',root),undefined);
  const restore=prepareUtilityAlloys('stage-tatra-815',root,axles);assert.ok(restore);
  for(const n of wheels){assert.notEqual(n.material,source);assert.equal(n.material.map,source.map);const s=shader(n.material);assert.match(s,/float rubberMask/);assert.match(s,/smoothstep\(\.20,\.23/);}
  assert.equal(body.material,source);restore();restore();
  for(const n of wheels)assert.equal(n.material,source);
  wheels[0].geometry.setIndex([0,1,2]);assert.equal(prepareUtilityAlloys('stage-tatra-815',root,axles),undefined);
});

test('forklift isolates four disconnected rim rings and tire carcasses inside the packed body',()=>{
  const root=new Group(),parent=new Group();parent.name='Forklift_000';root.add(parent);
  const source=new MeshStandardMaterial({name:'Forklift2',map:new Texture(),roughness:.6});
  const regions=[
    [198,2971,-4052,1365,136,1318,1318],[198,-2822,-4052,1356,136,1318,1318],
    [198,2796,-4305,-5923,110,1071,1071],[198,-2625,-4305,-5932,110,1071,1071],
    [228,2616,-4052,1365,838,2531,2532],[228,-2467,-4052,1357,838,2531,2532],
    [228,2508,-4305,-5924,682,2060,2061],[228,-2336,-4305,-5931,682,2060,2061],
  ];
  const pos=[],idx=[];
  for(const [count,x,y,z,dx,dy,dz] of regions){
    const offset=pos.length/3;
    // Independent connected synthetic rings with exact extrema and unique vertices.
    for(let i=0;i<count;i++){
      const t=i/count*2*Math.PI;
      pos.push(x+(i%2?-.5:.5)*dx,y+Math.cos(t)*dy/2,z+Math.sin(t)*dz/2);
    }
    // Explicit extrema make the test independent of odd half-ring sampling.
    pos[3*(offset+1)+1]=y+dy/2;pos[3*(offset+2)+1]=y-dy/2;
    pos[3*(offset+3)+2]=z+dz/2;pos[3*(offset+4)+2]=z-dz/2;
    for(let i=1;i<count-1;i++)idx.push(offset,offset+i,offset+i+1);
  }
  const outside=pos.length/3;
  while(pos.length/3<8915)pos.push(0,0,8000+pos.length);
  while(idx.length<24600)idx.push(outside,outside+1,outside+2);
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('uv',new Float32BufferAttribute(new Float32Array(8915*2),2));g.setIndex(idx);
  const n=new Mesh(g,source);n.name='Mesh';parent.add(n);
  const fork=mesh('Forks_and_carriage',source);parent.add(fork);
  const restore=prepareUtilityAlloys('stage-forklift',root);assert.ok(restore);
  assert.notEqual(n.geometry,g);assert.equal(g.attributes.wheelFinishRegion,undefined);
  const a=n.geometry.attributes.wheelFinishRegion;let rim=0,tire=0;
  for(let i=0;i<a.count;i++){rim+=a.getX(i);tire+=a.getY(i);assert.ok(a.getX(i)+a.getY(i)<=1);}
  assert.equal(rim,792);assert.equal(tire,912);assert.equal(a.getX(outside),0);assert.equal(a.getY(outside),0);
  assert.match(shader(n.material),/wheelFinishMask.x/);assert.equal(fork.material,source);assert.equal(n.material.map,source.map);
  restore();restore();assert.equal(n.geometry,g);assert.equal(n.material,source);
  g.attributes.position.setX(0,0);assert.equal(prepareUtilityAlloys('stage-forklift',root),undefined);
});
