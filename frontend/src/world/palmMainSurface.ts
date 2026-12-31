import main from "../../../avenlab-server/src/world/palmMain.json" with { type:"json" };

const {rows,route,cut}=main;
const north=rows[0][0],south=rows[rows.length-1][0];
const [first,last]=main.bridge.map(Math.fround);
const within=(x:number,z:number)=>x>=6880 && x<=7100 && z>=Math.fround(north) && z<=Math.max(south,Math.fround(south));

// Match the signed face-centroid cut exactly in the road and paint workers.
export function supersededMain(x:number,_y:number,z:number) {
  if(x<6880 || x>7100 || z<north || z>=south) return false;
  const [w,e,n,s]=cut[Math.min(cut.length-1,Math.floor((z-north)/10))];
  return x>=w && x<e && z>=n && z<s;
}

// Row order: Z, main edges and level, exit edges and level, main axis.
// The last column returned here follows the exit lane, including the
// still-joined portion where there is no separate painted inner edge.
export function mainSection(z:number) {
  const i=Math.max(1,Math.min(rows.length-1,Math.ceil((z-north)/5)));
  const a=rows[i-1],b=rows[i];
  const t=Math.max(0,Math.min(1,(z-a[0])/(b[0]-a[0])));
  const u=route[route.length-i][0],v=route[route.length-1-i][0];
  return [...a.map((val,j)=>val+(b[j]-val)*t),u+(v-u)*t];
}

export function mainEarth(x:number,y:number,z:number) {
  if(!within(x,z)) return y;
  const [,l,,h,,e]=mainSection(z);
  if(x<l-2 || x>e+2) return y;
  // Recess the old bank beneath the 1.1 m slab and its sloped seats.
  const d=Math.min(z-first,last-z,main.tie);
  return Math.min(y,h-(d<0 ? .4 : main.slab+.2+.55*d));
}

export function onPalmMain(x:number,z:number) {
  if(!within(x,z)) return false;
  const [,l,r,,w,e]=mainSection(z);
  return (x>=l-.001 && x<=r+.001) || (x>=w-.001 && x<=e+.001);
}
