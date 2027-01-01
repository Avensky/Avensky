import assert from "node:assert/strict";
import test from "node:test";
import exit from "../../avenlab-server/src/world/palmExit4.json" with {type:"json"};

function checkWidth(data,assert){
  // Probe unmarked asphalt at 3 m beyond the outer stripe. Only count
  // triangles on the freeway level. Keep the return ramp out of the test.
  const faces=data.road.filter(f=>f.every(([,,z])=>z>=15140 && z<=15390));
  function support(x,y,z){
    for (const [[a,h,b],[c,j,d],[e,k,f]] of faces){
      const area=(c-a)*(f-b)-(e-a)*(d-b);
      if(!area)continue;
      const u=((x-a)*(f-b)-(z-b)*(e-a))/area;
      const v=((c-a)*(z-b)-(d-b)*(x-a))/area;
      if(u>=-1e-6 && v>=-1e-6 && u+v<=1.000001 && Math.abs(h+(j-h)*u+(k-h)*v-y)<.08)return true;
    }
    return false;
  }
  const list=data.routes.northToPalm;
  let count=0;
  for(let i=1;i<list.length-1;i++){
    const [x,y,z]=list[i];
    if(z<15180 || z>15242)continue;
    const dx=list[i-1][0]-list[i+1][0],dz=list[i-1][2]-list[i+1][2];
    const offset=(1.825+3)/Math.hypot(dx,dz);
    assert.ok(support(x+dz*offset,y,z-dx*offset),"NB shoulder "+z);
    count++;
  }
  assert.ok(count>15);
  // Check known pavement control rows directly so a narrowed bake fails.
  for(const [x,y,z] of [
    [7327.9901,9.1624,15268.1],
    [7333.9001,9.1301,15275],
    [7339.8916,9.0895,15282],
    [7345.9519,9.0373,15289],
    [7352.0906,8.9757,15296],
    [7358.2866,8.9015,15303],
    [7364.519,8.821,15310],
    [7370.7666,8.742,15317],
    [7377.0082,8.6579,15324],
    [7383.2222,8.5611,15331],
    [7389.3769,8.4548,15338],
    [7395.4519,8.3425,15345]
  ]) assert.ok(support(x,y,z),"SB shoulder "+z);
}

test("Both I-5 bend shoulders carry a tire three metres outside the stripe",()=>checkWidth(exit,assert));
