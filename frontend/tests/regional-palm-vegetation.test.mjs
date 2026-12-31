import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Color, Group, MeshStandardMaterial, ShaderLib, Texture } from "three";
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
      assert.equal(new Set(batch.children.map(b=>b.rotation.y)).size,8);
      const overhead=batch.children.filter(b=>b.rotation.x===Math.PI/2);
      assert.equal(overhead.length,batch.children.length/9);
      for(const mesh of overhead) {
        assert.ok(mesh.position.x>0 && mesh.position.y>0);
        assert.equal(mesh.scale.z,mesh.position.y/mesh.position.x);
        assert.equal(mesh.position.z,-1);
      }
      views.push({target:this.target,draws:batch.children.length});
    },
  };
  t.after(()=>{life.abort();shape.dispose();mat.map.dispose();mat.dispose();});
  const find = id=>root.getObjectByName("palm-avenue-"+id);
  const tick=(x,z,now)=>{
    const before=views.length;
    const change=planting.tick(x,z,now,gl);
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
  s.tick(305,4,600);
  assert.equal(far.count,1);
  s.tick(690,4,700);
  assert.equal(mesh.visible,false);
  assert.equal(far.visible,false);
  assert.equal(visible(layers),0);
  s.tick(2,4,800);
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
  s.tick(2,4,900);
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
  assert.equal(s.gl.views[0].draws,18);
  assert.deepEqual(s.root.children[1].instanceMatrix.array,s.root.children[0].instanceMatrix.array);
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
      assert.deepEqual(seen.sort(),expected,id+" at "+vista);
    }
  }
  assert.equal(s.gl.views.length,6);
});
