import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  clearAnalogSources, handbrakeAtSend, releaseDeviceAnalog, resetSteering,
  steeringAtSend, updateDeviceAnalog,
} from "../src/store/input/deviceAnalog.ts";
import { encodePackedInput } from "../src/net/packedInput.ts";
import { InputSendGate } from "../src/net/inputSendGate.ts";

const car = {kind:"vehicle", vehicle_id:"brz", speed:19};
const near = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-6, actual+" vs "+expected);
beforeEach(clearAnalogSources);

for (const source of ["keyboard", "touch-steering"]) for (const hz of [30,60,120]) {
  test(source+" small corrections, sustained turns and reversal at "+hz+" Hz", () => {
    for (const side of [-1,1]) {
      const gate = new InputSendGate();
      const dt = 1000/hz;
      const raw = clearAnalogSources();
      let n=0, previous;
      function sample() {
        const now=n*dt;
        const steer=steeringAtSend(raw,car,now);
        const buf=encodePackedInput({...raw,steer,seq:n++,dt:1/hz,vehicleMask:97,playerMask:0});
        const wire=new DataView(buf).getFloat32(16,true);
        if (wire!==previous) assert.ok(gate.shouldSend(buf,now));
        if (gate.shouldSend(buf,now)) gate.sent(buf,now);
        previous=wire;
        return side*wire;
      }
      near(sample(),0);
      updateDeviceAnalog(source,{steer:side},0);
      for(let i=1;i<=hz*0.3;i++) {
        const time=i/hz;
        const travel=time<=.08 ? time : time<=.16 ? .08+8*(time-.08) : .72+3.5*(time-.16);
        near(sample(),Math.min(1,travel));
      }
      assert.equal(raw.steer,side);
      updateDeviceAnalog(source,{steer:-side});
      let last=1;
      for(let i=1;i<=Math.round(.4*hz);i++) {
        const next=sample();
        assert.ok(next<=last && last-next<=12/hz+1e-6);
        if(i===hz/10) near(next,-1/60);
        last=next;
      }
      near(last,-1);
      releaseDeviceAnalog(source);
      near(sample(),0);
      updateDeviceAnalog(source,{steer:side});
      near(sample(),1/hz);
      updateDeviceAnalog(source,{steer:0});
      near(sample(),0);
    }
  });
}

test("the short cable tap stays buffered while steering crosses the drift threshold", () => {
  for(const side of [-1,1]) {
    const raw=clearAnalogSources();
    steeringAtSend(raw,car,0);
    updateDeviceAnalog("keyboard",{steer:side,handbrake:1},1);
    updateDeviceAnalog("keyboard",{handbrake:0},8);
    for(let tick=1;tick<=4;tick++) {
      const now=tick*1000/60;
      const turn=steeringAtSend(raw,car,now);
      near(turn,side*3*(now-1)/1000);
      assert.equal(handbrakeAtSend(raw,car,now),tick<4?1:0);
      if(tick===4) assert.ok(Math.abs(turn)>.14);
    }
    updateDeviceAnalog("keyboard",{steer:0});
    near(steeringAtSend(raw,car,80),0);
  }
});

test("small drags follow the finger, and source changes discard previous travel", () => {
  const raw=updateDeviceAnalog("gamepad",{steer:-.68,throttle:.7});
  assert.equal(steeringAtSend(raw,car,0),-.68);
  updateDeviceAnalog("touch-steering",{steer:.035});
  near(steeringAtSend(raw,car,20),.020);
  updateDeviceAnalog("touch-steering",{steer:.8});
  near(steeringAtSend(raw,car,40),.040);
  updateDeviceAnalog("keyboard",{steer:-1});
  near(steeringAtSend(raw,car,60),-.020);
  releaseDeviceAnalog("keyboard");
  near(steeringAtSend(raw,car,80),.020);
  releaseDeviceAnalog("touch-steering");
  assert.equal(steeringAtSend(raw,car,100),-.68);
  assert.equal(raw.throttle,.7);
  releaseDeviceAnalog("gamepad");
  assert.equal(steeringAtSend(raw,car,120),0);
});

test("no held steer across clear, clock reset, reconnect, vehicle change or menu neutral", () => {
  const raw=updateDeviceAnalog("keyboard",{steer:1});
  near(steeringAtSend(raw,car,0),1/60);
  near(steeringAtSend(raw,car,1000),.05);
  near(steeringAtSend(raw,car,1000),.05);
  near(steeringAtSend(raw,car,200),1/60);
  near(steeringAtSend({steer:0},car,220),0);
  near(steeringAtSend(raw,car,240),.020);
  resetSteering();
  near(steeringAtSend(raw,car,260),1/60);
  near(steeringAtSend(raw,{...car,vehicle_id:"frs"},280),1/60);
  clearAnalogSources();
  assert.equal(steeringAtSend(raw,car,300),0);
});

test("keep other vehicles, direct writers and gamepad axes unchanged", () => {
  const raw=updateDeviceAnalog("keyboard",{steer:-1});
  for(const id of ["tank","hawaii-rescue","louisiana","unknown"]) {
    assert.equal(steeringAtSend(raw,{...car,vehicle_id:id},100),-1);
  }
  assert.equal(steeringAtSend({steer:.7},car,120),.7);
  near(steeringAtSend(raw,{kind:"car",speed:19},140),-1/60);
  assert.equal(steeringAtSend(raw,{kind:"player",speed:19},160),-1);
});

test("a tap uses only its held time and never leaves a pending steering packet", () => {
  for (const source of ["keyboard","touch-steering"]) for (const side of [-1,1]) {
    const raw=clearAnalogSources();
    steeringAtSend(raw,car,0);
    updateDeviceAnalog(source,{steer:side},15);
    near(steeringAtSend(raw,car,16),side*.001);
    // A pedal change must not restart the steering clock.
    updateDeviceAnalog(source,{throttle:.5,steer:side},28);
    near(steeringAtSend(raw,car,32),side*.017);
    releaseDeviceAnalog(source);
    near(steeringAtSend(raw,car,48),0);
    updateDeviceAnalog(source,{steer:side},50);
    updateDeviceAnalog(source,{steer:0},55);
    near(steeringAtSend(raw,car,64),0);
  }
});

test("opposite 75 ms taps stay balanced across the 60 Hz packet clock", () => {
  const dt=1000/60;
  for (const source of ["keyboard","touch-steering"]) for (const side of [-1,1]) {
    for (let phase=0;phase<50;phase++) {
      const raw=clearAnalogSources();
      const at=(phase+.5)*dt/50;
      const edges=[[at,side],[at+75,0],[at+125,-side],[at+200,0]];
      let sum=0,positive=0,negative=0;
      for(let tick=0;tick<=14;tick++) {
        const now=tick*dt;
        while(edges.length && edges[0][0]<=now) {
          const [time,steer]=edges.shift();
          updateDeviceAnalog(source,{steer},time);
        }
        const angle=steeringAtSend(raw,car,now);
        if (!raw.steer) assert.equal(angle,0);
        if (angle>0) positive++;
        if (angle<0) negative++;
        sum+=angle;
      }
      // One direction gets an extra sample. Previously its excess was 0.25.
      assert.equal(Math.abs(positive-negative),1);
      assert.ok(Math.abs(sum)<.05);
    }
  }
});

test("a mobile drag crossing between events uses the same center time as a sampled zero", () => {
  for (const side of [-1,1]) for (const sampled of [true,false]) {
    const raw=clearAnalogSources();
    steeringAtSend(raw,car,0);
    updateDeviceAnalog("touch-steering",{steer:side},1);
    for(let t=10;t<=100;t+=10) steeringAtSend(raw,car,t);
    updateDeviceAnalog("touch-steering",{steer:side*.3},105);
    if (sampled) updateDeviceAnalog("touch-steering",{steer:0},120);
    updateDeviceAnalog("touch-steering",{steer:-side*.3},135);
    near(steeringAtSend(raw,car,140),-side*.02);
    releaseDeviceAnalog("touch-steering");
    updateDeviceAnalog("touch-steering",{steer:side},149);
    near(steeringAtSend(raw,car,150),side*.001);
  }
});
