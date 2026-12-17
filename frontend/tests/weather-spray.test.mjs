import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { checkWeatherGl, webGL } from './helpers/weatherGl.mjs';
import { fragmentShader, vertexShader } from '../src/world/tireParticleShader.ts';
import { TireSprayPool, sprayCandidates } from '../src/world/tireSprayPool.ts';

const vessel = { id: 'ship', vehicle_id: 'hawaii-rescue' };
const car = {
  id: 'player', vehicle_id: 'frs', speed: 21, gear: 1, position: [0, .8, 0], rotation: [0, 0, 0, 1],
  wheels: [
    { id: 'fl', position: [-1, .4, 1.5], radius: .4, grounded: true },
    { id: 'rl', position: [-1, .4, -1.5], radius: .4, grounded: true, tire_contact: [-1, .02, -1.55, 0, 1, 0, .6] },
    { id: 'fr', position: [1, .6, 1.5], radius: .4, grounded: false },
  ],
};

test('spray selects nearby moving road cars, skipping stationary, distant, defeated and non-road entities', () => {
  const fleet = [vessel, { id:'tank', vehicle_id:'tank' }, { id:'stopped', speed: 0 },
    { id:'out', position:[0, 0, 56] }, { id:'down', health:{ defeated:true } },
    { id:'farther', position:[15, 1, 0] }, { id:'close', position:[6, 1, 0] }, car];
  const chosen = sprayCandidates(fleet.map(entity => ({ ...car, ...entity })), new Vector3(), 2);
  assert.deepEqual(chosen.map(c => c.id), ['player', 'close']);
});

test('world-space spray uses rolling hub or actual skid contact and skips airborne wheels and dry pavement', () => {
  const pool = new TireSprayPool(true);
  assert.equal(pool.beginSample(1, 10), true);
  pool.emit(car, 0, 0, 0);
  pool.emit({ ...car, speed: 1 }, 1, 0, 0);
  assert.equal(pool.drawRange.count, 0);
  pool.emit(car, 1, 0, 0);
  const n = pool.perWheel;
  assert.equal(pool.drawRange.count, 2 * n);
  const { position, velocity, birth } = pool.attributes;
  assert.ok(Math.abs(position.getY(0) - .05) < 1e-5);
  assert.ok(Math.abs(position.getY(n) - .07) < 1e-5);
  assert.ok(Math.abs(position.getZ(n) + 1.55) < 1e-5);
  assert.ok(velocity.getZ(0) < 0 && velocity.getX(0) < 0 && velocity.getY(0) > 0);
  assert.ok(birth.getY(0) < birth.getY(n));
  pool.beginSample(1, 10.1);
  pool.emit({ ...car, gear:-1 }, .5, 0, 0);
  assert.ok(velocity.getZ(2 * n) > 0 && birth.getY(2 * n) > birth.getY(3 * n));
  assert.equal(position.getZ(0), 1.5);
  assert.ok(position.getZ(1) < position.getZ(0) && birth.getX(1) < birth.getX(0));
  assert.ok(position.getZ(2 * n + 1) > position.getZ(2 * n));
  assert.equal(pool.active(10.25), true);
  assert.equal(pool.active(10.6), false);
});

test('wind advects the plume and the bounded buffer resets on room change or clock rewind', () => {
  const left = new TireSprayPool(true), right = new TireSprayPool(true);
  for (let i = 0; i < 150; i++) {
    for (const pool of [left, right]) {
      assert.ok(pool.beginSample(7, 22 + i / 30));
      assert.ok(!pool.beginSample(7, 22 + i / 30 + .001));
      pool.emit(car, 1, pool === left ? -10 : 10, 0);
    }
  }
  assert.ok(left.attributes.velocity.getX(2) < right.attributes.velocity.getX(2));
  assert.equal(left.drawRange.count, left.attributes.position.count);
  left.beginSample(8, 27);
  right.beginSample(7, 0);
  assert.equal(left.drawRange.count, 0);
  assert.equal(right.drawRange.count, 0);
  assert.equal(right.active(0), false);
});

test('only sustained dry overspeed with skid evidence smokes, including a slow burnout', () => {
  const pool = new TireSprayPool(true);
  const pose = { ...car, speed: .5, wheels: [{...car.wheels[1],wheel_speed: 35}] };
  assert.equal(sprayCandidates([pose],new Vector3(),1).length,1);
  const sample = (tick, entity, wet=0) => {
    assert.ok(pool.beginSample(1,tick/30));
    pool.emit(entity,wet,4,0);
  };
  for (let i=0;i<6;i++) sample(i,pose);
  assert.equal(pool.drawRange.count,0);
  sample(6,pose);
  assert.equal(pool.drawRange.count,pool.perWheel);
  assert.ok(pool.attributes.birth.getY(0)<0);
  let tick = 7;
  for (const wheel of [{grounded:false},{wheel_speed:0},{tire_contact:null},{wheel_speed:NaN}]) {
    sample(tick++,{...pose,wheels:[{...pose.wheels[0],...wheel}]});
  }
  assert.equal(pool.drawRange.count,pool.perWheel);
  sample(12,pose);
  assert.equal(pool.drawRange.count,pool.perWheel);
  sample(13,{...pose,speed:6},1);
  assert.ok(pool.attributes.birth.getY(pool.perWheel)>0);
  pool.beginSample(2,1);
  assert.equal(pool.drawRange.count,0);
  pool.dispose();
});

test('smoke expands above the contact, wet particles fall, and both expire', webGL, async () => {
  const samples = await checkWeatherGl({ vertexShader, fragmentShader }, ({ gl, program }, source) => {
    const vertex = `#define attribute in
      #define varying out
      const mat4 viewMatrix = mat4(1.);
      const mat4 projectionMatrix = mat4(1.,0.,0.,0., 0.,1.,0.,0., 0.,0.,.1,0., 0.,0.,0.,1.);
      in vec3 position;
      ${source.vertexShader}`;
    const fragment = `#define varying in
      out vec4 color;
      #define gl_FragColor color
      ${source.fragmentShader.replace('#include <colorspace_fragment>', '')}`;
    const shader = program(fragment,vertex);
    const attr = key => gl.getAttribLocation(shader,key);
    const uniform = (key,value) => gl.uniform1f(gl.getUniformLocation(shader,key),value);
    gl.viewport(0,0,64,64);
    gl.vertexAttrib3f(attr('position'),0,0,-4);
    gl.vertexAttrib3f(attr('velocity'),0,1,0);
    uniform('pixels',64);
    uniform('light',1);
    function sample(age,strength) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      uniform('seconds',age);
      gl.vertexAttrib2f(attr('birth'),0,strength);
      gl.drawArrays(gl.POINTS,1,1);
      const data=new Uint8Array(64*64*4);
      gl.readPixels(0,0,64,64,gl.RGBA,gl.UNSIGNED_BYTE,data);
      let count=0, y=0;
      for (let i=0;i<data.length;i+=4) if (data[i]>0) {
        count++;
        y+=Math.floor(i/256);
      }
      return [count,y/Math.max(1,count)];
    }
    return [sample(0,-1),sample(.25,-1),sample(.25,1),sample(.5,1),sample(.5,-1)];
  });
  const [start,smoke,spray,oldWater,oldSmoke] = samples;
  assert.ok(smoke[0]>start[0] && start[0]>0);
  assert.ok(smoke[1]>32 && spray[1]<32 && spray[0]>0);
  assert.equal(oldWater[0]+oldSmoke[0],0);
});
