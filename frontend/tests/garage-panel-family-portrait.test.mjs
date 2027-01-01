import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { capturePatrolPortrait, portraitModel } from "../src/game/preview/patrolPortrait.ts";
import { usePatrolPortrait } from "../src/game/preview/patrolPortraitStore.ts";

const id="review-gr86-zn8-xeno-rz";

test("strip player plates without changing the live model or disposing shared paint", () => {
  const root=new Group(), geometry=new BoxGeometry(), map=new Texture();
  const paint=new MeshStandardMaterial({color:0x704242});
  const plate=new MeshStandardMaterial({map,emissiveMap:map,alphaTest:.5,emissiveIntensity:.42});
  plate.userData.playerRegistration=true;
  const rear=new Mesh(geometry,plate), body=new Mesh(geometry,[paint,plate]);
  root.add(body,rear);
  for (const vehicle of [id,"stage-supra-1998","review-w09-trx-recovery","stage-silverado-ambulance"]) {
    const {clone,dispose}=portraitModel(root,vehicle);
    const [finish,clean]=clone.children[0].material;
    if(vehicle!=="stage-silverado-ambulance")assert.equal(finish,paint);
    assert.equal(clean,clone.children[1].material);
    assert.notEqual(clean,plate);
    assert.equal(clean.map,null);
    assert.equal(clean.emissiveMap,null);
    assert.equal(clean.emissiveIntensity,0);
    let released=0;
    clean.addEventListener("dispose",()=>released++);
    dispose();
    assert.equal(released,1);
    assert.equal(plate.map,map);
    assert.equal(plate.emissiveMap,map);
    assert.equal(rear.material,plate);
    assert.equal(body.material[0],paint);
  }
  geometry.dispose();paint.dispose();plate.dispose();map.dispose();
});

test("a warm family photo skips rendering, stays independent of a copy and ignores canceled readbacks", async () => {
  const old=Object.getOwnPropertyDescriptor(globalThis,"document");
  const state=usePatrolPortrait.getState(), model=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  let renders=0,target=null,alpha=.7,scissor=true,finish;
  const gl={
    xr:{isPresenting:false},getRenderTarget:()=>target,setRenderTarget:value=>{target=value;},
    getClearAlpha:()=>alpha,setClearAlpha:value=>{alpha=value;},
    getScissorTest:()=>scissor,setScissorTest:value=>{scissor=value;},
    clear(){},render(){renders++;},
    readRenderTargetPixelsAsync(_target,_x,_y,_w,_h,pixels){
      pixels.fill(255);
      return new Promise(resolve=>{finish=resolve;});
    },
  };
  const canvas={getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}),
    toDataURL:()=>"test-image-"+renders};
  const capture=(key,signal,family=true)=>capturePatrolPortrait(gl,model,null,id,key,signal,family);
  try {
    Object.defineProperty(globalThis,"document",{value:{createElement:()=>canvas},configurable:true});
    const first=capture("revision-1");
    assert.deepEqual([target,alpha,scissor],[null,.7,true]);
    finish();await first;
    await capture("revision-1");
    assert.equal(renders,1);
    const copy=capture("copy-red",undefined,false);
    finish();await copy;
    assert.equal(usePatrolPortrait.getState().fleet[id],"test-image-2");
    assert.deepEqual(usePatrolPortrait.getState().family[id],{revision:"revision-1",src:"test-image-1"});
    const abandoned=new AbortController();
    const late=capture("revision-2",abandoned.signal);
    const completeLate=finish;
    abandoned.abort();
    const current=capture("revision-3");
    finish();await current;
    completeLate();await late;
    assert.equal(renders,4);
    assert.deepEqual(usePatrolPortrait.getState().family[id],{revision:"revision-3",src:"test-image-4"});
    assert.equal(usePatrolPortrait.getState().keys[id],"copy-red");
    assert.equal(usePatrolPortrait.getState().fleet[id],"test-image-2");
  } finally {
    usePatrolPortrait.setState(state,true);
    if(old)Object.defineProperty(globalThis,"document",old);
    else delete globalThis.document;
    model.geometry.dispose();model.material.dispose();
  }
});
