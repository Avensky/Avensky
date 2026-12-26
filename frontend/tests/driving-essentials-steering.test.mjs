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
        near(sample(),Math.min(1,time<=.1 ? 3*time : .3+5*(time-.1)));
      }
      assert.equal(raw.steer,side);
      updateDeviceAnalog(source,{steer:-side});
      let last=1;
      for(let i=1;i<=Math.round(.4*hz);i++) {
        const next=sample();
        assert.ok(next<=last && last-next<=12/hz+1e-6);
        if(i===hz/10) near(next,-.05);
        last=next;
      }
      near(last,-1);
      releaseDeviceAnalog(source);
      near(sample(),0);
      updateDeviceAnalog(source,{steer:side});
      near(sample(),3/hz);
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
      near(turn,side*.05*tick);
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
  near(steeringAtSend(raw,car,20),.035);
  updateDeviceAnalog("touch-steering",{steer:.8});
  near(steeringAtSend(raw,car,40),.095);
  updateDeviceAnalog("keyboard",{steer:-1});
  near(steeringAtSend(raw,car,60),-.06);
  releaseDeviceAnalog("keyboard");
  near(steeringAtSend(raw,car,80),.06);
  releaseDeviceAnalog("touch-steering");
  assert.equal(steeringAtSend(raw,car,100),-.68);
  assert.equal(raw.throttle,.7);
  releaseDeviceAnalog("gamepad");
  assert.equal(steeringAtSend(raw,car,120),0);
});

test("no held steer across clear, clock reset, reconnect, vehicle change or menu neutral", () => {
  const raw=updateDeviceAnalog("keyboard",{steer:1});
  near(steeringAtSend(raw,car,0),.05);
  near(steeringAtSend(raw,car,1000),.15);
  near(steeringAtSend(raw,car,1000),.15);
  near(steeringAtSend(raw,car,200),.05);
  near(steeringAtSend({steer:0},car,220),0);
  near(steeringAtSend(raw,car,240),.06);
  resetSteering();
  near(steeringAtSend(raw,car,260),.05);
  near(steeringAtSend(raw,{...car,vehicle_id:"frs"},280),.05);
  clearAnalogSources();
  assert.equal(steeringAtSend(raw,car,300),0);
});

test("keep other vehicles, direct writers and gamepad axes unchanged", () => {
  const raw=updateDeviceAnalog("keyboard",{steer:-1});
  for(const id of ["tank","hawaii-rescue","louisiana","unknown"]) {
    assert.equal(steeringAtSend(raw,{...car,vehicle_id:id},100),-1);
  }
  assert.equal(steeringAtSend({steer:.7},car,120),.7);
  near(steeringAtSend(raw,{kind:"car",speed:19},140),-.05);
  assert.equal(steeringAtSend(raw,{kind:"player",speed:19},160),-1);
});
