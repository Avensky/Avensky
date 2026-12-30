import type { avenueBrush } from "./palmAvenue.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; y:number; z:number };
type Bank = {
  west:number; east:number; aisles:number[]; first:number; count:number;
};
type Lot = Bank & {
  aisleHalf:number; depth:number; pitch:number; extension:Bank;
};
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
  const {east,aisleHalf,depth,pitch}=lot;
  const stripe=(x:number,v:number,w:number,b:number)=>{
    const l=x-w/2,r=x+w/2,a=v-b/2,c=v+b/2,h=y+.026;
    g.quad(white,[l,h,a],[l,h,c],[r,h,c],[r,h,a]);
  };
  for(const row of [lot,lot.extension]) {
    const {first,count,aisles}=row;
    const dir=row===lot?1:-1,lip=dir===1?row.east:row.west;
    for(const v of aisles) {
      for(const d of [-1,1]) {
        const centre=v+d*(aisleHalf+depth/2);
        for(let i=0;i<=count;i++) stripe(first+i*pitch,centre,.1,depth-.1);
        stripe(first+count*pitch/2,v+d*(aisleHalf+depth),count*pitch+.1,.1);
      }
      // Each return lane stays open behind the last stripe.
      stripe(lip-dir*.39,v+dir*aisleHalf/2,.27,aisleHalf-.3);
      for(let k=-4;k<=4;k++) stripe(lip+dir*1.075,v+k*.95,1.85,.34);
    }
  }
  // Link the two banks at their shared mouth, between the marked bays.
  const v=lot.aisles[0];
  for(let u=lot.east+2.6;u<lot.extension.west-2.15;u+=.94) stripe(u,v,.36,1.8);
  shelter(g,rail);
  // The low rail ends before the first access aisle.
  const railX=east-.14;
  for(let i=0;i<=10;i++) g.post(steel,railX,y-.42,z-23-i*2,.04,1.45);
  for(const h of [.5,1]) g.box(steel,railX,y+h,z-33,.065,.065,20);
  g.lamp(east+.35,y+.13,z-34,1,0);
  g.lamp(east+.35,y+.13,z-65,1,0);
  const signX=railX-.65;
  g.post(steel,signX,y-.42,z-42,.061,2.94);
  g.sign({kind:"street",text:"PARKING",position:[signX,y+2.66,z-42],yaw:0,width:2.35,height:.58,both:true});
}
