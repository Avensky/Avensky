import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { drawRoadView } from "../src/world/RegionalRoadView.ts";

function band(layer, x1, x2, z1, z2, y) {
  const geometry = new BufferGeometry();
  const pos = [x1,y,z1, x2,y,z1, x2,y,z2, x1,y,z2];
  geometry.setAttribute("position", new Float32BufferAttribute(pos,3));
  geometry.setIndex([0,1,2,0,2,3]);
  return {layer,geometry};
}

// Inspect just the rasterized surfaces before the car and scale are drawn.
function raster(layers) {
  let image;
  const calls = [];
  const pixels = {
    createImageData: (w,h) => ({width:w,data:new Uint8ClampedArray(4*w*h)}),
    putImageData(value) { image = value; },
  };
  const ctx = new Proxy({
    canvas: { width:600,height:450,ownerDocument:{createElement:()=>({getContext:()=>pixels})} },
    translate(x,y) { calls.push([x,y]); },
  },{get:(obj,k)=>obj[k]??(()=>{})});
  drawRoadView(ctx,[layers],{x:0,y:.5,z:0,yaw:0},[{x:-12,z:0,yaw:0}]);
  assert.ok(calls[0][0] > calls[1][0], "native right steer must appear on the right");
  return (x,y) => image.data[4*(y*image.width+x)];
}

test("a higher road covers lower markings only across its own deck, regardless of load order",()=>{
  const layers = [
    band(2,-30,30,-25,60,0), band(4,-2,2,-25,60,.03), band(2,-25,25,16,24,7),
  ];
  for (const stack of [layers,layers.slice().reverse()]) {
    const red = raster(stack);
    assert.ok(red(300,245)>210);
    assert.ok(red(300,190)<100);
    assert.ok(red(300,120)>210);
  }
});

test("The software road camera skips hidden plant faces in mixed batches",async()=>{
  const {plantRecorder}=await import("../src/world/palmPlacements.ts");
  const base=band(2,-30,30,-25,60,0);
  const points=[],plants=plantRecorder(new Map([[4,points]]));
  const rect=x=>points.push(x-2,.03,-25,x+2,.03,-25,x+2,.03,60,x-2,.03,-25,x+2,.03,60,x-2,.03,60);
  plants.draw("palm",[0,0,0],()=>rect(0));
  rect(10);
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(points,3));
  plants.tag(4,geometry);
  const red=raster([base,{geometry,layer:4}]);
  assert.ok(red(300,245)<100);
  assert.equal(geometry.drawRange.count,6);
  assert.ok(Array.from({length:600},(_,x)=>red(x,245)).some(v=>v>210));
});
