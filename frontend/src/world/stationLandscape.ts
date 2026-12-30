import type { avenueBrush } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Rail = { x:number; y:number; z:number };
type Lot = {
  west:number; east:number; plaza:{ north:number; south:number; level:number };
  pitch:number; aisleHalf:number; depth:number;
  extension:{ first:number; count:number; aisles:number[] };
};
const concrete=7, sand=10, gravel=20;

// Low bevels at each end let drivers see past the island as they turn.
// Keep the soil and the curb in the same opaque batch as the station.
function planter(g:Brush,l:number,r:number,y:number,z:number,w:number) {
  function rim(inset:number,h:number) {
    const a=l+inset,b=r-inset,n=z-w+inset,s=z+w-inset,k=.36-inset*.5;
    return [[a,n+k],[a,s-k],[a+k,s],[b-k,s],[b,s-k],[b,n+k],[b-k,n],[a+k,n]]
      .map(([u,v])=>[u,y+h,v]);
  }
  const base=rim(0,0), lip=rim(.035,.145), bed=rim(.18,.115);
  for(let i=0;i<base.length;i++) {
    const j=(i+1)%base.length;
    g.quad(concrete,base[i],base[j],lip[j],lip[i]);
    g.quad(concrete,lip[i],lip[j],bed[j],bed[i]);
    g.tri(gravel,bed[i],bed[j],[(l+r)/2,y+.115,z]);
  }
}

export function stationLandscape(g:Brush,rail:Rail,lot:Lot) {
  const garden=gardenBrush(74107,true);
  const {palm,bush,agave,mound,random}=garden;
  const {x,y,z}=rail;
  // Plant from the centre of the west verge, away from the wire supports.
  // Keep the crossing and both ends of the platform free of tall foliage.
  for(let i=0;i<8;i++) {
    const u=x-12.42, v=z-31-11*i, soil=y-.04;
    palm([u,soil,v],(i%3===1?6.7:9.1)+random()*1.3);
    for(const d of [-1,1]) {
      bush([u+d*1.06,soil,v+d*1.48],.64+random()*.32,(i+d)%3===0);
      agave([u-d*1.19,soil,v+d*2.28],.55+random()*.3);
      mound([u+d*.41,soil,v+d*3.1],.43,.29,concrete,sand);
    }
  }

  // Only the gaps between paired rows belong to the islands. Splitting
  // long runs leaves a gap for people walking between parked cars.
  const {extension:{first,count,aisles},pitch,aisleHalf,depth}=lot;
  const span=count*pitch, pieces=Math.max(1,Math.round(span/25));
  for(let i=1;i<aisles.length;i++) {
    const v=(aisles[i]+aisles[i-1])/2;
    const half=(aisles[i]-aisles[i-1])/2-aisleHalf-depth-.12;
    if(half<.78) continue;
    for(let j=0;j<pieces;j++) {
      const l=first+j*span/pieces+.9,r=first+(j+1)*span/pieces-.9;
      if(r-l<8) continue;
      const mid=(l+r)/2, soil=y+.115;
      planter(g,l,r,y,v,half);
      g.post(concrete,mid,soil,v,.33,.16);
      g.lamp(mid,soil+.16,v,0,(j+i)%2?1:-1);
      for(const d of [-1,1]) {
        const root=mid+d*(r-l)*.32;
        if(r-l>=15) palm([root,soil,v],(i%2===0?6.6:9.3)+random());
        for(let u=1.4;u<(r-l)/2-.85;u+=1.55) {
          const a=mid+d*u;
          if(Math.abs(a-root)<1.03) continue;
          const b=v+(random()-.5)*.16;
          if(random()<.55) agave([a,soil,b],.36+random()*.15);
          else bush([a,soil,b],.4+random()*.09,random()>.4);
        }
      }
    }
  }
  // Frame the forecourt with palms. Keep the bus link, both ends of
  // the bay rows and the path beside the east platform unobstructed.
  const {west,east,plaza:{north,south,level}}=lot;
  const mid=(west+east)/2;
  for(const v of [north+3.1,south-3.1]) {
    for(const [l,r] of [[west+2.1,mid-3.4],[mid+3.4,east-2.1]]) {
      if(r-l<4) continue;
      const u=(l+r)/2,soil=level+.115;
      planter(g,l,r,level,v,1.23);
      palm([u,soil,v],7.2+random()*2.4);
      for(const d of [-1,1]) {
        bush([u+1.44*d,soil,v+.19*d],.79,true);
        agave([u+2.4*d,soil,v-.32*d],.53);
      }
      const seat=v+(v<north+5?1.65:-1.65);
      g.box(8,u,level,seat,2.36,.38,.27);
      g.box(17,u,level+.38,seat,2.82,.1,.58);
    }
  }
  // Two ranks of steel hoops with an open passage to the platform.
  const line=(south+north)/2;
  for(const d of [-1,1]) for(let i=0;i<6;i++) {
    const u=mid+d*(4.7+i*1.18);
    for(const k of [-1,1]) g.post(8,u,level,line+k*.49,.037,.82);
    g.box(17,u,level+.8,line,.074,.067,1.05);
  }
  g.post(8,mid+11.92,level,line,.066,2.65);
  g.sign({kind:"street",text:"BIKES",position:[mid+11.92,level+2.49,line],
    yaw:0,width:1.65,height:.5,both:true});
  // Preserve the plant placement tags for the shared near/far renderer.
  return garden.finish();
}
