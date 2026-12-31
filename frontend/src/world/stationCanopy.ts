import { platformSeat } from "../worldBuilder/roads/trolleyBenches.ts";
import type { avenueBrush } from "./palmAvenue.ts";
import { stationLayers } from "./bayColors.ts";

type Brush = ReturnType<typeof avenueBrush>;
const white=3, yellow=4, steel=8, blue=9, dark=15, gold=16, silver=17, warm=21;
const {aqua,solar}=stationLayers;

// Distances u run from the boarding edge to the back of either platform.
// Leave a continuous walking path between the edge strip and rear seats.
export function stationCanopy(g:Brush,[west,east,start,end,y]:number[],side:1|-1) {
  const x=(u:number)=>(side===1?west:east)+side*u;
  const mid=(start+end)/2, length=end-start;
  const box=(layer:number,u:number,h:number,v:number,w:number,height:number,span:number)=>
    g.box(layer,x(u),y+h,v,w,height,span);
  box(white,.74,.014,mid,.085,.01,length);
  for(let v=start;v<end;v+=1.5) {
    const a=v+.012,b=Math.min(v+1.5,end)-.012;
    g.quad(yellow,[x(.05),y+.024,a],[x(.05),y+.024,b],
      [x(.63),y+.024,b],[x(.63),y+.024,a]);
  }

  // Segmented solar skin over a continuous brushed soffit. The lip sweeps
  // up and back around each end. All ribs meet the same surface.
  function wing(v:number) {
    const point=(u:number,t:number,dy=0)=>{
      const inset=Math.max(0,(Math.abs(t)-.72)/.28)**2;
      const reach=.2+u*4.62+inset*(.66-1.17*u);
      const arch=3.82-.46*u+.48*Math.sin(u*Math.PI);
      return [x(reach),y+arch+inset*.46+dy,v+t*13.4];
    };
    const m=8,n=16;
    for(let i=0;i<m;i++) for(let j=0;j<n;j++) {
      const a=i/m,b=(i+1)/m,c=2*j/n-1,d=2*(j+1)/n-1;
      function tile(layer:number,h:number,pad=0) {
        g.quad(layer,point(a+pad,c+pad,h),point(a+pad,d-pad,h),
          point(b-pad,d-pad,h),point(b-pad,c+pad,h));
      }
      tile(steel,0);
      tile(i===0 || i===m-1?silver:solar,.024,.004);
      tile(silver,-.19);
      if(j===0 || j===n-1) {
        const t=j===0?c:d;
        g.quad(dark,point(a,t),point(b,t),point(b,t,-.19),point(a,t,-.19));
        g.quad(aqua,point(a,t,-.19),point(b,t,-.19),point(b,t,-.245),point(a,t,-.245));
      }
      if(i===0 || i===m-1) {
        const u=i===0?a:b;
        g.quad(silver,point(u,c),point(u,d),point(u,d,-.12),point(u,c,-.12));
        g.quad(aqua,point(u,c,-.12),point(u,d,-.12),point(u,d,-.2),point(u,c,-.2));
      }
      if(j%2===0) {
        g.quad(steel,point(a,c,-.19),point(b,c,-.19),point(b,c,-.28),point(a,c,-.28));
        g.quad(steel,point(a,c,-.28),point(b,c,-.28),point(b,c+.007,-.28),point(a,c+.007,-.28));
      }
    }
    // Forked piers and a luminous runner over the seats.
    for(const k of [-1,0,1]) {
      const q=v+k*6.7;
      box(dark,4.35,0,q,.4,.19,.46);
      box(silver,4.35,.19,q,.22,2.24,.3);
      box(aqua,4.229,.32,q,.028,1.84,.062);
      for(const u of [.26,.93]) {
        const [ax,ay]=point(u,k*.5,-.2);
        const p=(a:number,b:number,d:number)=>[a,b,q+d*.115];
        const foot=x(4.35),h=y+2.09;
        for(const d of [-1,1]) {
          g.quad(silver,p(foot,h,d),p(foot,h+.31,d),p(ax,ay,d),p(ax,ay-.14,d));
          const low=d===1?0:.31,high=d===1?-.14:0;
          g.quad(steel,p(foot,h+low,-1),p(foot,h+low,1),p(ax,ay+high,1),p(ax,ay+high,-1));
        }
      }
    }
    box(dark,3.5,3.31,v,.23,.19,19.2);
    box(warm,3.5,3.285,v,.145,.029,18.85);
    for(const k of [-1,1]) {
      const seat=v+k*platformSeat.pair;
      for(const j of [-1,1]) box(steel,platformSeat.depth,0,seat+1.27*j,.44,.4,.09);
      box(dark,platformSeat.depth,.38,seat,.55,.09,3.4);
      for(let i=-2;i<=2;i++) {
        box(blue,platformSeat.depth,.47,seat+platformSeat.spacing*i,.52,.065,.644);
        box(blue,4.191,.54,seat+platformSeat.spacing*i,.067,.47,.644);
      }
      for(const j of [-1,0,1]) box(silver,platformSeat.depth,platformSeat.top,seat+1.675*j,.46,.144,.05);
    }
    const name=side===1?"01":"02";
    box(dark,1.47,2.48,v,.12,.76,4.94);
    box(aqua,1.47,3.24,v,.13,.05,4.94);
    for(const k of [-1,1]) box(steel,1.47,3.29,v+k*2,.06,.58,.05);
    for(const dir of [-1,1]) g.sign({kind:"street",text:name+"   PALM AVENUE",
      position:[x(1.47)+dir*.079,y+2.86,v],yaw:dir*Math.PI/2,width:4.81,height:.64});
  }
  for(const k of [-1,0,1]) wing(mid+k*length*platformSeat.wing);

  // Backlit fare totems face the path. Keep the ramp and tactile band clear.
  for(const v of [mid+14.6,mid-14.6]) {
    box(dark,4.46,0,v,.68,.15,1.25);
    box(silver,4.46,.15,v,.49,2.08,1.07);
    box(solar,4.2,.78,v,.073,1.41,.98);
    box(aqua,4.46,2.23,v,.51,.082,1.1);
    box(blue,4.15,1.22,v,.035,.56,.82);
    for(const k of [-1,0,1]) box(k===1?gold:aqua,4.12,1.48+k*.14,v,.027,.032,k===0?.44:.62);
    box(steel,4.13,.92,v,.18,.086,.44);
    g.sign({kind:"street",text:"FARES",position:[x(4.14),y+1.985,v],
      yaw:-side*Math.PI/2,width:.86,height:.27});
  }
  box(dark,2.5,2.39,end-1.4,4.37,.81,.136);
  box(aqua,2.5,3.2,end-1.4,4.37,.07,.14);
  for(const dir of [-1,1]) g.sign({kind:"street",text:"PALM AVE STATION",
    position:[x(2.5),y+2.79,end-1.4+dir*.083],yaw:dir>0?0:Math.PI,width:4.17,height:.7});
  for(const u of [.97,4.16]) g.post(steel,x(u),y,end-1.4,.072,2.43);
}
