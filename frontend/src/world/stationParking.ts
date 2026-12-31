import type { avenueBrush } from "./palmAvenue.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; y:number; z:number };
type Lot = typeof import("../../../avenlab-server/src/world/palmStation.json").lot;
const white=3, steel=8, blue=9, dark=15, silver=17, light=21, red=22;

// Street-side shelter on the north walk. Keep the bench and posts at
// the back so the full 1.5 m passage past the stop remains clear.
function shelter(g:Brush,rail:Rail) {
  const x=rail.x+22.5, {y,z}=rail;
  const back=z-14;
  for(const d of [-1,1]) {
    const post=x+d*2.45;
    g.post(steel,post,y-.04,back,.076,2.8);
    g.box(steel,post,y+2.65,back+.79,.12,.1,1.76);
    g.box(steel,x+d*1.34,y+.09,back+.22,.09,.46,.41);
  }
  g.box(steel,x,y+.54,back+.22,3.74,.075,.47);
  for(const d of [-1,1]) g.box(steel,x+d*1.34,y+.6,back,.065,.32,.065);
  g.box(silver,x,y+.7,back,3.74,.37,.07);
  g.box(dark,x,y+2.73,back+.87,5.85,.09,2);
  g.box(red,x,y+2.7,back+1.87,5.9,.14,.08);
  g.box(light,x,y+2.699,back+.83,3.95,.03,.1);
  for(const d of [-1,1]) g.box(steel,x+1.94+d*.45,y+2.6,back+1.872,.042,.13,.042);
  g.sign({kind:"street",text:"BUS",position:[x+1.94,y+2.45,back+1.872],
    yaw:0,width:1.32,height:.46,both:true});
  const marker=x+5.8;
  for(const d of [-1,1]) g.post(dark,marker,y-.43,back+d*.65-1,.075,4.02);
  g.box(blue,marker,y+1.26,back-1,.17,2.42,1.47);
  g.box(red,marker,y+3.06,back-1,.18,.63,1.48);
  for(const d of [-1,1]) for(const [line,name] of ["PALM AVE","STATION"].entries())
    g.sign({kind:"street",text:name,position:[marker+d*.095,y+2.6-line*.48,back-1],
      yaw:d*Math.PI/2,width:1.46,height:.43});
}

export function stationParking(g:Brush,rail:Rail,lot:Lot) {
  const {y,z}=rail;
  const {plaza:{east},spine}=lot;
  function paint(layer:number,x:number,v:number,w:number,b:number,yaw=0,h=y+.026) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const p=(i:number,j:number)=>[x+w*i*c+b*j*s,h,v-w*i*s+b*j*c];
    g.quad(layer,p(-.5,-.5),p(-.5,.5),p(.5,.5),p(.5,-.5));
  }
  for(const {x,z:v,yaw,count,depth,pitch,back} of lot.rows) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    for(let i=0;i<=count;i++) {
      const u=(i-.5)*pitch;
      paint(white,x+c*u,v-s*u,.094,depth-.06,yaw);
    }
    const d=back*(depth/2-.05), u=(count-1)*pitch/2;
    paint(white,x+c*u+s*d,v-s*u+c*d,pitch*count,.1,yaw);
  }

  // A line of inset pavers connects each pair of ranks. Leave the
  // crossings flush and keep the two branches clear of parked cars.
  for(const v of [96,118,140,162,184,203]) {
    const count=v===203?4:10;
    for(let i=0;i<count;i++) {
      const a=z-v+(i-(count-1)/2)*1.28;
      paint(7,spine,a,3.22,1.24);
      for(const d of [-1,1]) paint(14,spine+d*1.73,a,.14,1.24);
    }
    if(v!==203) for(let i=0;i<8;i++) paint(white,spine,z-v-7.4-i*1.12,2.45,.35);
  }
  for(const v of lot.links) {
    for(let x=lot.plaza.west+6.56;x<spine-2.1;x+=.95) paint(white,x,v,.36,1.94);
  }

  // Short diagonal buffer marks along the exposed edge of each
  // rounded end island distinguish it from a vacant stall.
  for(const b of lot.beds) {
    if(b.y!==y || b.d!==2.56) continue;
    const d=b.x<rail.x+30?-1:1;
    for(let a=1;a<b.w-.5;a+=.9)
      paint(white,b.x+d*1.72,b.z-b.w/2+a,.084,.84,d*.75);
  }
  // Cut stone bands extend around the seating, with a brass guide
  // down the centre of the approach from the bus shelter.
  const p=lot.pavilions[0];
  for(const d of [-1,1]) {
    for(let i=0;i<5;i++)
      paint(10,p.x,p.z+d*(2.82+i*.33),13.5,.23,0,p.y+.009);
    paint(16,p.x+d*1.04,p.z+4.84,.06,4.08,0,p.y+.015);
  }

  // Sweep a continuous concrete curb along the outer drive. Extrude
  // to the fill so there is no daylight under the asphalt at the bend.
  function rim(i:number,w:number,h:number) {
    const [x,v]=lot.edge[i], a=lot.edge[Math.max(0,i-1)], b=lot.edge[Math.min(i+1,lot.edge.length-1)];
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    return [x-dz*w/len,y+h,v+dx*w/len];
  }
  for(let i=1;i<lot.edge.length;i++) {
    for(const [a,h,b,k] of [[0,-.42,0,.13],[0,.13,.25,.13],[.25,.13,.25,-.42]])
      g.quad(7,rim(i-1,a,h),rim(i,a,h),rim(i,b,k),rim(i-1,b,k));
    g.quad(white,rim(i-1,-.38,.025),rim(i,-.38,.025),rim(i,-.48,.025),rim(i-1,-.48,.025));
  }
  shelter(g,rail);
  // The low rail ends before the first access aisle.
  const railX=east-.14;
  for(let i=0;i<=10;i++) g.post(steel,railX,y-.42,z-23-i*2,.04,1.45);
  for(const h of [.5,1]) g.box(steel,railX,y+h,z-33,.065,.065,20);
  g.lamp(east+.35,y+.13,z-34,1,0);
  const signX=railX-.65;
  g.post(steel,signX,y-.42,z-42,.061,2.94);
  g.sign({kind:"street",text:"PARKING",position:[signX,y+2.66,z-42],yaw:0,width:2.35,height:.58,both:true});
}
