import { weatherAt, weatherPeriod } from "../src/world/weather.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Color, Group, Matrix4, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { gardenBrush } from "../src/world/palmGarden.ts";
import { createPalmVegetation, gardenSpecies } from "../src/world/palmVegetation.ts";
import { palmCrossing } from "../src/world/palmCrossing.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { palmVistas } from "../src/game/qa/palmVistas.ts";

function scene(t) {
  const root = new Group(), life = new AbortController(), requests = [];
  const shape = new BoxGeometry(1,2,1).translate(.2,1,0);
  const mat = new MeshStandardMaterial({map:new Texture(),alphaTest:.38}), part = {geometry:shape,material:mat};
  const planting = createPalmVegetation(root,life.signal,(signal,install)=>{
    requests.push({signal,load:(id,n=1)=>install(id,{parts:Array(n).fill(part)})});
  });
  const saved={},color=new Color(0xffccbb),views=[];
  const gl={
    autoClear:true,target:saved,color:color.clone(),alpha:.8,views,
    getRenderTarget(){return this.target;},getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
    setRenderTarget(target){this.target=target;},getClearColor(c){return c.copy(this.color);},
    setClearColor(c,a){this.color.set(c);this.alpha=a;},getClearAlpha(){return this.alpha;},
    clear(){assert.equal(this.alpha,0);},
    render(batch,camera){
      assert.ok(camera.isOrthographicCamera);
      assert.equal(this.autoClear,false);
      assert.equal(this.target.width,this.target.height);
      for (const item of batch.children) {
        assert.equal(item.geometry,shape);
        assert.equal(item.material.map,mat.map);
        assert.equal(item.material.alphaTest,mat.alphaTest);
      }
      for(const mesh of batch.children) {
        assert.ok(mesh.isInstancedMesh);
        assert.equal(mesh.count,9);
        const rotations=new Set(),m=new Matrix4();
        for(let i=0;i<8;i++) {
          mesh.getMatrixAt(i,m);
          rotations.add([m.elements[0],m.elements[2]].join());
        }
        assert.equal(rotations.size,8);
        mesh.getMatrixAt(8,m);
        const e=m.elements;
        assert.ok(e[12]>0 && e[13]>0);
        assert.ok(Math.abs(e[9]+e[13]/e[12])<1e-5);
        assert.equal(e[14],-1);
      }
      views.push({target:this.target,draws:batch.children.length});
    },
  };
  t.after(()=>{life.abort();shape.dispose();mat.map.dispose();mat.dispose();});
  const find = id=>root.getObjectByName("palm-avenue-"+id);
  const tick=(x,z,now,seconds)=>{
    const before=views.length;
    const change=planting.tick(x,z,now,gl,seconds);
    assert.ok(views.length-before<=1);
    assert.equal(gl.autoClear,true);
    assert.equal(gl.target,saved);
    assert.equal(gl.alpha,.8);
    assert.ok(gl.color.equals(color));
    return change;
  };
  return {root,life,requests,find,...planting,tick,gl};
}
const key="palm-crossing";
const visible = layers=>layers.reduce((n,{geometry:g})=>n+Math.min(g.drawRange.count,g.attributes.position.count),0);
const axis=(mesh,i=0)=>Array.from(mesh.instanceMatrix.array.slice(16*i,16*(i+1)));
function still(t) {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = ()=>({matches:true});
  t.after(()=>{if(original)globalThis.matchMedia=original;else delete globalThis.matchMedia;});
}

test("One root keeps its private species while streaming, moving out of sight and returning", t=>{
  const s=scene(t), b=gardenBrush(17);
  b.palm([2,3,4],7);
  const layers=b.finish(), before=visible(layers);
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace("other",layers);
  assert.equal(s.requests.length,0);
  assert.equal(visible(layers),before);
  s.replace(key,layers);
  s.tick(2,4,0);
  assert.equal(visible(layers),0);
  const id=gardenSpecies(plantPlacements(layers)[0]);
  const wrong=id==="datePalm" ? "helios" : "datePalm";
  s.requests[0].load(wrong);
  s.tick(2,4,5);
  assert.equal(s.find(wrong).count,0);
  assert.equal(visible(layers),0);
  s.requests[0].load(id);
  assert.ok(s.tick(2,4,10));
  const mesh=s.find(id),far=s.find(id+"Far");
  assert.equal(mesh.count,1);
  assert.equal(far.count,0);
  const matrix=mesh.instanceMatrix.array;
  assert.deepEqual([matrix[12],matrix[14]],[2,4]);
  assert.ok(matrix[13]<3 && matrix[13]>=2.74);
  const previous = matrix.slice(4,7);
  s.tick(2,4,400);
  assert.notDeepEqual(matrix.slice(4,7),previous);
  assert.deepEqual([matrix[12],matrix[14]],[2,4]);
  s.tick(162,4,500);
  assert.equal(far.count,1);
  assert.equal(mesh.count,1);
  const coverage=mesh.instanceColor.getX(0);
  assert.ok(coverage>0 && coverage<1);
  assert.equal(coverage,far.instanceColor.getX(0));
  for(let i=1;i<=6;i++)s.tick(162,4,500+i*50);
  assert.equal(mesh.count,0);
  assert.equal(visible(layers),0);
  for (const i of [0,2,8,10,12,13,14]) assert.equal(axis(mesh)[i],axis(far)[i]);
  assert.equal(far.geometry.index.count,6);
  assert.equal(far.material.map,s.gl.views.at(-1).target.texture);
  const shader={...ShaderLib.standard,uniforms:{}};
  far.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/instanceMatrix\[2\].xz/);
  assert.match(shader.vertexShader,/vMapUv = /);
  assert.match(shader.vertexShader,/isOrthographic/);
  assert.match(shader.vertexShader,/overhead \? 8\./);
  assert.equal(shader.uniforms.crownPlane.value.y,1);
  assert.ok(shader.uniforms.crownPlane.value.x>0);
  assert.match(shader.fragmentShader,/diffuseColor.rgb \/=/);
  s.tick(305,4,900);
  assert.equal(far.count,1);
  s.tick(690,4,1000);
  assert.equal(mesh.visible,false);
  assert.equal(far.visible,false);
  assert.equal(visible(layers),0);
  s.tick(2,4,1100);
  for(let i=1;i<=6;i++)s.tick(2,4,1100+i*50);
  assert.equal(mesh.count,1);
  const released=[];
  for(const obj of [far,far.geometry,far.material,s.gl.views.at(-1).target])
    obj.addEventListener("dispose",()=>released.push(obj));
  s.replace(key,[]);
  assert.ok(s.requests[0].signal.aborted);
  assert.equal(visible(layers),before);
  assert.equal(s.root.children.length,0);
  assert.equal(released.length,4);
  s.replace(key,layers);
  s.requests[0].load("laurel");
  assert.equal(s.root.children.length,0);
  s.requests[1].load(id);
  s.tick(2,4,1500);
  s.life.abort();
  assert.equal(s.root.children.length,0);
  assert.equal(visible(layers),before);
});

test("The nearest sycamores retain each primitive, and the rest use their own exact source views", t=>{
  still(t);
  const s=scene(t), b=gardenBrush(93);
  for(let i=0;i<12;i++) b.tree([4*i,10,0],6);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  s.requests[0].load("sycamore",2);
  s.tick(0,0,100);
  assert.deepEqual(s.root.children.map(m=>m.count),[9,9,3]);
  assert.equal(s.gl.views[0].draws,2);
  assert.equal(s.root.children[1].instanceMatrix,s.root.children[0].instanceMatrix);
  assert.notEqual(s.root.children[2].instanceMatrix,s.root.children[0].instanceMatrix);
  const shader={...ShaderLib.standard,uniforms:{}};
  s.root.children[0].material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.plantArrival.value,1);
  assert.equal(visible(layers),0);
  const start=Array.from({length:9},(_,i)=>axis(s.find("sycamore"),i));
  s.tick(155,0,300);
  assert.equal(s.find("sycamoreFar").count,12);
  assert.equal(s.find("sycamore").count,0);
  const distant=Array.from({length:12},(_,i)=>axis(s.find("sycamoreFar"),i));
  for(const m of start)assert.deepEqual(distant.find(v=>v[12]===m[12]),m);
  assert.equal(s.gl.views.length,1);
});

test("A renderer error restores the active target and retains the original plant",t=>{
  const s=scene(t),b=gardenBrush(117);
  b.tree([0,0,0],6);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.gl.render=()=>{throw Error("rendering unavailable");};
  s.replace(key,layers);
  s.requests[0].load("sycamore");
  s.tick(0,0,100);
  assert.equal(s.find("sycamore").count,1);
  assert.equal(visible(layers),0);
});

test("Every visible crossing plant has the same species, root and heading on both approaches",t=>{
  still(t);
  const s=scene(t), layers=palmCrossing();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  const plants=plantPlacements(layers);
  assert.ok(plants.length>900);
  const ranges={helios:650,datePalm:650,sycamore:650,laurel:225,oleander:225,rose:225};
  assert.ok(plants.some(p=>p.kind==="agave"));
  for(const p of plants) if(p.kind==="agave") assert.equal(gardenSpecies(p),undefined);
  for(const id in ranges)s.requests[0].load(id);
  for(let i=0;i<6;i++)s.tick(6900,14690,i*16);
  assert.equal(s.gl.views.length,6);
  const roots=new Map();
  for(const vista of ["east","trail","garden","seat","side","return","bank","crown","yield"]) {
    const [x,,z]=palmVistas[vista].eye;
    s.tick(x,z,200);
    for(const id in ranges){
      const selected=plants.filter(p=>gardenSpecies(p)===id && Math.hypot(x-p.x,z-p.z)<=ranges[id]);
      const expected=selected.map(p=>[Math.fround(p.x),Math.fround(p.z)].join()).sort();
      const seen=[];
      for(const mesh of [s.find(id),s.find(id+"Far")]) {
        if(!mesh)continue;
        const version=mesh.instanceMatrix.version;
        for(let i=0;i<mesh.count;i++) {
          const transform=axis(mesh,i),k=[transform[12],transform[14]].join();
          seen.push(k);
          assert.equal(transform[4],0);
          const signature=[id,k,transform[13]].join("/");
          if(roots.has(signature)) assert.deepEqual(transform,roots.get(signature));
          roots.set(signature,transform);
        }
        s.tick(x,z,1000);
        assert.equal(mesh.instanceMatrix.version,version);
      }
      assert.deepEqual([...new Set(seen)].sort(),[...new Set(expected)].sort(),id+" at "+vista);
      for(const mesh of [s.find(id),s.find(id+"Far")]) {
        const keys=Array.from({length:mesh.count},(_,i)=>[axis(mesh,i)[12],axis(mesh,i)[14]].join());
        assert.equal(new Set(keys).size,mesh.count);
      }
    }
  }
  assert.equal(s.gl.views.length,6);
});

test("Budget changes release old slots without flashing, duplicating roots or exceeding nine trees",t=>{
  const s=scene(t), b=gardenBrush(201);
  for(let i=0;i<18;i++)b.tree([i*3,0,0],6);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  s.replace("palm-adjacent",layers);
  s.requests[0].load("sycamore");
  s.tick(0,0,0);
  const near=s.find("sycamore"),far=s.find("sycamoreFar");
  for(let i=1;i<=22;i++){
    s.tick(51,0,40*i);
    assert.ok(near.count<=9);
    const weights=new Map();
    for(const mesh of [near,far])for(let j=0;j<mesh.count;j++) {
      const x=axis(mesh,j)[12],w=mesh.instanceColor.getX(j);
      weights.set(x,(weights.get(x)??0)+(mesh===near?w:1-w));
    }
    assert.equal(weights.size,18);
    for(const value of weights.values())assert.equal(value,1);
  }
  assert.equal(near.count,9);
  assert.equal(far.count,9);
  assert.equal(axis(near)[12],51);
});

test("Atlas queue never flashes full trees at distance and both tiers fade together",t=>{
  const s=scene(t), b=gardenBrush(81);
  b.tree([0,0,0],7);
  b.tree([240,0,0],8);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  s.requests[0].load("rose");
  s.requests[0].load("sycamore",3);
  s.tick(0,0,0);
  assert.equal(s.find("sycamore").count,0);
  s.tick(0,0,16);
  const near=s.find("sycamore"),far=s.find("sycamoreFar");
  assert.equal(near.count,1);
  assert.equal(far.count,1);
  const primitives=s.root.children.filter(m=>m.name===near.name);
  assert.equal(primitives.length,3);
  assert.equal(new Set(primitives.map(m=>m.instanceMatrix)).size,1);
  const shader=mesh=>{
    const program={...ShaderLib.standard,uniforms:{}};
    mesh.material.onBeforeCompile(program);
    assert.match(program.fragmentShader,/samplePlant >= plantArrival/);
    return program.uniforms.plantArrival;
  };
  const arrival=shader(near);
  assert.equal(shader(far),arrival);
  assert.equal(arrival.value,0);
  const version=near.instanceMatrix.version;
  s.tick(0,0,156);
  assert.equal(arrival.value,.5);
  assert.equal(near.instanceMatrix.version,version+1);
  s.tick(0,0,296);
  assert.equal(arrival.value,1);
  assert.equal(s.gl.views.length,2);
});

test("Same storm bends a tree in the same direction from two cameras and tab ages",t=>{
  const s=scene(t),b=gardenBrush(42);
  b.tree([6159,7,9164],9);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  s.requests[0].load("sycamore");
  let samples=0;
  for(let sec=0;sec<weatherPeriod*2;sec+=7){
    const wind=weatherAt(sec,6160,9168);
    if(wind.storm<.95 || wind.windMps<1)continue;
    const now=1000+sec*1000;
    s.tick(6159,9164,now,sec);
    for(let k=1;k<=6;k++)s.tick(6159,9164,now+k*50,sec);
    const near=axis(s.find("sycamore"));
    s.tick(6360,9164,now+4000,sec);
    const far=axis(s.find("sycamoreFar"));
    for(const i of [4,5,6,12,13,14])assert.equal(near[i],far[i]);
    assert.equal(far[12],6159);
    assert.equal(far[14],9164);
    assert.ok(near[4]*wind.windX+near[6]*wind.windZ>0);
    assert.ok(Math.abs(near[4]*wind.windZ-near[6]*wind.windX)<.0001);
    if(++samples===4)break;
  }
  assert.equal(samples,4);
});

test("Wind and LOD updates only queue occupied instance slots across camera moves",t=>{
  const s=scene(t), b=gardenBrush(81);
  for(const x of [0,240,310])b.tree([x,0,0],7);
  const layers=b.finish();
  t.after(()=>layers.forEach(l=>l.geometry.dispose()));
  s.replace(key,layers);
  s.requests[0].load("sycamore",3);
  s.tick(0,0,0);
  const near=s.find("sycamore"),far=s.find("sycamoreFar");
  function check(mesh,n){
    assert.equal(mesh.count,n);
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
      assert.deepEqual(attr.updateRanges,n?[{start:0,count:n*attr.itemSize}]:[]);
    }
  }
  check(near,1);
  check(far,2);
  s.tick(0,0,100);
  check(far,2);
  s.tick(120,0,150);
  s.tick(120,0,200);
  check(near,1);
  check(far,3);
  for(let now=250;now<=600;now+=50)s.tick(120,0,now);
  check(near,0);
  check(far,3);
  s.tick(925,0,700);
  check(far,1);
  s.tick(1000,0,800);
  check(far,0);
});
