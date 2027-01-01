import plan from "../../../avenlab-server/src/world/palmExit4.json" with {type:"json"};

// The board and its driver-height inspection view follow the dedicated
// exit lane, even after the freeway changes heading and grade.
export function exit4Axis(z=15095) {
  const route=plan.routes.exit4West;
  const i=route.findIndex(p=>p[2]>=z);
  if(i<1) throw Error("Missing Exit 4 lane at "+z);
  const a=route[i-1],b=route[i],t=(z-a[2])/(b[2]-a[2]);
  const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
  return {x,y,z,dx:(b[0]-a[0])/length,dz:(b[2]-a[2])/length};
}
