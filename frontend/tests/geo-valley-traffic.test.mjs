import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { startTrafficAudio, trafficStreet, trafficVoice } from "../src/audio/valleyTraffic.ts";

const map = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
const street = trafficStreet(JSON.parse(readFileSync(map)).authored_layout.objects);

test("street-level passing traffic follows the actual arterial beneath the Mission Valley span", () => {
  assert.equal(trafficStreet([]), undefined);
  assert.ok(Math.abs(street.origin.x + 426.6) < .2 && Math.abs(street.origin.z + 707.5) < .2);
  assert.ok(Math.abs(street.dx-1) < .01 && Math.abs(street.origin.y-2.95) < .01);
  const eye = { ...street.origin, y: 4 };
  const right = {x: 1,z: 0};
  const hear = (ear, facing = right, sunset = 0, volume = 1, stereo = true) =>
    trafficVoice(street, ear, facing, 5.4, 0, sunset, volume, stereo);
  const near = hear(eye), deck = hear({...eye,y:12});
  assert.ok(near.gain > .035 && deck.gain < near.gain*.65);
  assert.ok(deck.filter < near.filter);
  assert.ok(near.pan > 0 && Math.abs(hear(eye,{x:-1,z:0}).pan+near.pan) < 1e-8);
  assert.equal(hear(eye, right, 0, 1, false).pan, 0);
  assert.ok(Math.abs(hear(eye, right, 1).gain - near.gain*.53) < 1e-8);
  assert.equal(hear(eye, right, 0, 0).gain, 0);
  assert.equal(hear({...eye,x:eye.x+100}).gain, 0);
  assert.equal(hear({...eye,y:80}).gain, 0);
});

test("a traffic voice runs through the shared master, crossfades before stopping and releases every node", () => {
  const nodes = [];
  const parameter = () => ({value:0,cancelScheduledValues(){},setValueAtTime(){},setTargetAtTime(v){this.value=v;}});
  const node = () => {
    const track = { connect(target){this.target=target;return target;},disconnect(){this.disconnected=true;} };
    nodes.push(track);return track;
  };
  const sources=[], output={};
  const context = {currentTime:8,state:"running",createBuffer(_channels,size){return {getChannelData:()=>new Float32Array(size)};},
    createBufferSource(){const source=Object.assign(node(),{playbackRate:parameter(),start(){this.started=true;},stop(t){assert.ok(t>8);this.onended();}});sources.push(source);return source;},
    createBiquadFilter(){return Object.assign(node(),{Q:parameter(),frequency:parameter()});},
    createGain(){return Object.assign(node(),{gain:parameter()});},
    createStereoPanner(){return Object.assign(node(),{pan:parameter()});}};
  const audio = startTrafficAudio({context,output});
  assert.equal(sources.length,2);
  const voices=[{gain:.06,pan:.8,filter:1420},{gain:.02,pan:-.2,filter:800}];
  audio.update(voices);
  for(const [i,source] of sources.entries()){
    assert.equal(source.started,true);
    assert.equal(source.target.target.gain.value,voices[i].gain);
    assert.equal(source.target.target.target.target,output);
  }
  audio.dispose();audio.dispose();
  assert.ok(nodes.every(n=>n.disconnected));
});
