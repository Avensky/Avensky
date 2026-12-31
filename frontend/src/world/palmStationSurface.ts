import plan from "../../../avenlab-server/src/world/palmStation.json" with {type:"json"};

// Match the server's half-open face cuts and inclusive vertex bands.
export function supersededStation(x:number,z:number) {
  return x>=7210 && plan.cut.some(([w,e,n,s])=>x>=w && x<e && z>=n && z<s);
}

export function stationEarth(x:number,y:number,z:number) {
  if(x>=7210 && x<=7610 && z>=14400 && z<=14820)
    for(const [w,e,n,s,h] of plan.bank) if(x>=w && x<=e && z>=n && z<=s) y=Math.min(y,h);
  return y;
}

export function onPalmStation(x:number,z:number) {
  if(x<7238 || x>7580 || z<14410 || z>14790) return false;
  const inside=([a,b,c]:number[][])=>{
    const side=(p:number[],q:number[])=>(q[2]-p[2])*(x-p[0])-(q[0]-p[0])*(z-p[2]);
    return side(a,b)>=-.0001 && side(b,c)>=-.0001 && side(c,a)>=-.0001;
  };
  return plan.deck.some(inside) || plan.walks.some(inside);
}
