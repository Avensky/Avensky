import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildShoreBreak, shoreBreakField, shoreBreakFragment, shoreSeaState, shoresBreak } from "../src/world/shoreBreak.ts";
import { isRegionalLand, isRegionalWater } from "../src/world/regionalSurfaceGeometry.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { checkWeatherGl, webGL } from "./helpers/weatherGl.mjs";

const url = new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json", import.meta.url);
const { objects } = JSON.parse(readFileSync(url,"utf8")).authored_layout;

test("the surf follows the installed beach slope within the exposed Pacific transects", () => {
  const { geometry, level } = buildShoreBreak(objects);
  const terrain = landSurvey(objects.filter(isRegionalLand));
  const v = geometry.getAttribute("position"), b = geometry.getAttribute("beach");
  assert.equal(level, 0);
  assert.ok(geometry.index.count > 30_000 && geometry.index.count < 50_000);
  let nearShore = 0, dry = 0, wet = 0;
  for (let i=0; i<v.count; i+=7) {
    const x = v.getX(i), y = v.getY(i), z = v.getZ(i), d = b.getX(i);
    assert.ok(z>=shoresBreak.north && z<=shoresBreak.south);
    assert.ok(Math.abs(y-terrain(x,z))<.003);
    if (Math.abs(d)<.3) { nearShore++; assert.ok(Math.abs(y)<.06); }
    if (d< -1) { dry++; assert.ok(y>=0); }
    if (d>15) { wet++; assert.ok(y<0); }
  }
  assert.ok(nearShore && dry && wet);
  assert.equal(buildShoreBreak(objects.filter(o=>!isRegionalWater(o))).geometry.index.count,0);
  assert.equal(buildShoreBreak(objects.filter(o=>!isRegionalLand(o))).geometry.index.count,0);
  geometry.dispose();
});

test("the breaking face and swash respond to the local sea state", () => {
  const clear=shoreSeaState(1140), front=shoreSeaState(270), storm=shoreSeaState(1000);
  assert.ok(clear.amplitude>.4 && front.amplitude>2*clear.amplitude && storm.amplitude>=front.amplitude);
  assert.ok(clear.runup>1.5 && front.runup>2*clear.runup && storm.runup<4);
});

test("native foam shader resolves separate moving breakers and advances crests toward the physical beach", webGL, async () => {
  // Run the production colour/coverage fragment on a slice along the surf normal. Three's fog and display
  // conversion are disabled to measure the material's linear colour and coverage before blending.
  const fragment = 'out vec4 result;\n'+shoreBreakFragment.replace(/#include <[^>]+>/g,'')
    .replaceAll('varying ','in ').replace('gl_FragColor','result');
  const vertex = `out vec2 coast; out vec3 surfPosition; out float groundHeight;
    void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
    coast=vec2(-5.+(p.x+1.)*24.,65.+(p.y+1.)*3.); surfPosition=vec3(-coast.x,0.,coast.y); groundHeight=0.; gl_Position=vec4(p,0.,1.);}`;
  const phase = `${shoreBreakField}
    out vec4 result;
    void main(){float d=-5.+gl_FragCoord.x*.2;
      float crest=pow(.5+.5*cos(6.283185*waveCycle(vec2(d,68.))),18.);
      result=vec4(crest,(reach(vec2(d,68.))+5.)/10.,0.,1.);}`;
  const captures = await checkWeatherGl({fragment,vertex,phase},({gl,program,render},data)=>{
    function sample(code, vertex, times) {
      const shader=program(code, vertex);
      const uniform=(name,value)=>gl.uniform1f(gl.getUniformLocation(shader,name),value);
      uniform('amplitude',1.1); uniform('runup',3.5); uniform('light',1);
      gl.uniform3f(gl.getUniformLocation(shader,'horizon'),.4,.6,.7);
      return times.map(t=>{
        uniform('surfTime',t); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
        return Array.from(render(240,1));
      });
    }
    return {foam:sample(data.fragment,data.vertex,[0,1.4]),wave:sample(data.phase,undefined,[0,1.4,4.1])};
  });
  const peaks = row => {
    const p=[];
    for(let i=2;i<239;i++) if(row[4*i]>180 && row[4*i]>=row[4*(i-1)] && row[4*i]>row[4*(i+1)]) p.push(-5+.2*(i+.5));
    return p;
  };
  const first=peaks(captures.wave[0]), later=peaks(captures.wave[1]);
  assert.ok(first.length>=3 && later.length>=3);
  for(const crest of first.filter(d=>d>8&&d<34)) assert.ok(later.some(d=>crest-d>1.6&&crest-d<3.2));
  assert.ok(Math.abs(captures.wave[0][1]-captures.wave[2][1])>20);
  const whites = captures.foam[0].filter((v,i)=>i%4===0 && v>105).length;
  assert.ok(whites>=8 && whites<130);
  assert.ok(captures.foam[0].filter((v,i)=>i%4===3 && Math.abs(v-captures.foam[1][i])>36).length>30);
});
