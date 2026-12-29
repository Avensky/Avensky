import assert from "node:assert/strict";
import test from "node:test";
import { copyFrame } from "../src/reviews/driveFrame.ts";
import { drawRoadView } from "../src/world/RegionalRoadView.ts";

test("the live frame is copied immediately, scaled down only, and encoded as JPEG", async () => {
  for (const [width, height, w, h] of [[2560,1440,1280,720],[640,480,640,480]]) {
    let copy;
    const target = {
      getContext: () => ({drawImage(...args) { copy = args; }}),
      toBlob(done, type) { done(new Blob(["frame"], {type})); },
    };
    const source = {width,height,ownerDocument:{createElement: () => target}};
    const saving = copyFrame(source);
    assert.deepEqual(copy, [source,0,0,w,h]);
    assert.equal(target.width, w);
    assert.equal(target.height, h);
    assert.equal((await saving).type, "image/jpeg");
  }
});

test("the regional camera draws the player before capture, and the ruler afterwards", () => {
  const calls = [];
  const pixels = {
    createImageData: (w,h) => ({width:w,data:new Uint8ClampedArray(4*w*h)}),
    putImageData() {},
  };
  const ctx = new Proxy({
    canvas:{width:640,height:480,ownerDocument:{createElement:()=>({getContext:()=>pixels})}},
    translate(){ calls.push("player"); },
    fillText(text){ calls.push(text); },
  },{get:(object,key)=>object[key]??(()=>{})});
  drawRoadView(ctx,[],{x:0,y:0,z:0,yaw:0},[],()=>calls.push("capture"));
  assert.deepEqual(calls, ["player","capture","10 m"]);
});
