import assert from 'node:assert/strict';
import test from 'node:test';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json' with { type: 'json' };
import { runoffFor, runoffDepth, runoffField } from '../src/world/roadWater.ts';
import { TireSprayPool } from '../src/world/tireSprayPool.ts';
import { checkWeatherGl, webGL } from './helpers/weatherGl.mjs';

const fall = runoffFor(harbor);
const points = [[-610,21,-7],[-610,0,-7],[-610,21,0],[-595,21,-7],[-640,21,-7],
  [-610,21,-4.6],[-630,21,-7],[-610,21.5,-7]];

test('the spring crosses only the overlook and sprays only a tire touching the stream', () => {
  assert.deepEqual(points.slice(0,5).map(p => runoffDepth(fall,...p)), [1,0,0,0,0]);
  assert.equal(runoffFor(null), null);
  const pool = new TireSprayPool(true);
  pool.beginSample(1,1);
  pool.emit({ speed: 21, gear: 1, position: [-610,22,-5], rotation: [0,0,0,1],
    wheels: [-7,-3].map(z => ({ position: [-610,21.4,z], radius: .4, grounded: true })) },
    0,0,0,fall);
  assert.equal(pool.drawRange.count,5);
  pool.dispose();
});

test('rendered runoff matches spray at the crossing, edges and lower level', webGL, async () => {
  const fragment = `${runoffField}
    uniform vec3 points[${points.length}];
    uniform vec4 source;
    uniform vec2 direction;
    out vec4 result;
    void main() { result = vec4(runoffDepth(points[int(gl_FragCoord.x)],source,direction)); }`;
  const pixels = await checkWeatherGl({fragment,points,fall}, ({gl,program,render},{fragment,points,fall}) => {
    const shader = program(fragment);
    gl.uniform3fv(gl.getUniformLocation(shader,'points[0]'),points.flat());
    gl.uniform4f(gl.getUniformLocation(shader,'source'),fall.x,fall.y,fall.z,fall.halfWidth);
    gl.uniform2f(gl.getUniformLocation(shader,'direction'),fall.dx,fall.dz);
    return [...render(points.length,1)];
  });
  points.forEach((p,i) => assert.ok(Math.abs(pixels[i*4]/255-runoffDepth(fall,...p)) < .005));
});
