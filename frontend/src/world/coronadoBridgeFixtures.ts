import {bridgeGrade} from "../worldBuilder/roads/coronadoGrades.ts";
import {bearingLimits,deck,northInset} from "../worldBuilder/roads/coronadoDeck.ts";
import {southboundMast} from "./palmSignals.ts";
import {outerJunction} from "../worldBuilder/roads/splitRampIntersection.ts";
import {type avenueBrush} from "./palmAvenue.ts";
import {signalLayers} from "./bayColors.ts";
import {exit4PlantHeight} from "./palmExit4Surface.ts";

type Brush=ReturnType<typeof avenueBrush>;
type Add=(x:number,z:number,draw:(g:Brush,full:boolean)=>void)=>void;
type P=number[];
const concrete=7,steel=8,mid=15475.615;
const lift=([x,y,z]:P,d:number)=>[x,y+d,z];

// The curb and parapet follow the native edge panel joints, including
// the changing road width on both approaches and the slope of the deck.
export function bridgeEdge(g:Brush,[a,b,c,d]:P[],full:boolean) {
  const south=(b[0]-a[0])*(c[2]-a[2])>(b[2]-a[2])*(c[0]-a[0]);
  function panel(u:P,v:P,l:P,r:P,layer=concrete){
    if(south)g.quad(layer,u,v,r,l);
    else g.quad(layer,l,r,v,u);
  }
  panel(lift(a,.009),lift(c,.009),lift(b,.009),lift(d,.009));
  panel(lift(a,-.18),a,lift(b,-.18),b);
  const bridge=a[0]>=deck.start && b[0]<=deck.end && Math.min(a[2],b[2])>15455;
  panel(c,lift(c,bridge?-1.4:-.6),d,lift(d,bridge?-1.4:-.6));
  if(!bridge)return;
  const edge=(v:P,h:number,inset=0)=>[v[0],v[1]+h,v[2]+(south?-1:1)*inset];
  panel(edge(c,0,deck.parapet),edge(c,.77,deck.parapet),edge(d,0,deck.parapet),edge(d,.77,deck.parapet));
  panel(edge(c,.77,deck.parapet),edge(c,.77),edge(d,.77,deck.parapet),edge(d,.77));
  panel(edge(c,.77),c,edge(d,.77),d);
  panel(edge(c,.97,.17),edge(c,1.06,.17),edge(d,.97,.17),edge(d,1.06,.17),steel);
  if(!full)return;
  const count=Math.ceil((d[0]-c[0])/3.1);
  for(let j=0;j<count;j++){
    const [x,y,z]=edge(c.map((v,i)=>v+(d[i]-v)*j/count),.77,.13);
    g.box(steel,x,y,z,.09,.27,.09);
  }
}

// Opposite mast arms look along the avenue. Keep their static aspects
// separate from the green bicycle pavement and the southbound exit head.
function signal(g:Brush,x:number,y:number,z:number,d:number,text:string) {
  const end=mid-d*.56;
  g.box(concrete,x,y,z,.58,.4,.58);
  g.post(steel,x,y+.36,z,.127,6.8);
  g.mastLight(x,y+7.16,z,0,-d,y);
  g.box(steel,x,y+6.96,(z+end)/2,.19,.18,Math.abs(end-z));
  for(const offset of [0,3.35,6.7]) {
    const u=mid+d*offset;
    g.box(steel,x,y+6.66,u,.12,.36,.11);
    g.box(16,x,y+5.28,u,.1,1.44,.65);
    g.box(15,x-.116*d,y+5.32,u,.22,1.35,.57);
    for(const h of [5.57,5.99,6.41]) {
      const v=x-.23*d;
      g.visor(v,y+h,u,-d,0);
      const rim=(i:number)=>[v,y+h+.164*Math.cos(i*Math.PI/6),u+.164*Math.sin(i*Math.PI/6)];
      for(let i=0;i<12;i++)g.tri(h===6.41?signalLayers.red:20,[v,y+h,u],rim(i),rim(i-d));
    }
  }
  g.sign({kind:"street",text,yaw:-d*Math.PI/2,position:[x-d*.14,y+7.47,mid+d*5],width:4.05,height:.8});
}

export function bridgeFixtures(add:Add) {
  // Both abutments are inside the measured span, independent of the
  // western street tie. Carry the road grade into each skew bearing.
  const level=bridgeGrade(11.6);
  add(7536,mid,(g,full)=>{
    // The piers follow the skew of the median. Neither opening contains a
    // column on a shoulder or in the parallel acceleration lane.
    for(const d of [-7,0,7]){
      const x=7536.5+d*.87;
      g.post(concrete,x,3.83,mid+d,.82,level(x)-1.70-3.83);
      g.box(concrete,x,level(x)-1.8,mid+d,3.9,.75,3.5);
    }
    for(const x of [7475,7597]){
      const row=(d:number,y:number)=>[x+.87*d,y,mid+d];
      const [a,b]=bearingLimits(x);
      g.quad(concrete,row(a,3),row(a,level(x+.87*a)-1.06),row(b,level(x+.87*b)-1.06),row(b,3));
    }
    // The girder soffit follows the deck. A flat beam would dip into
    // the acceleration lane or emerge through the western approach.
    for(let i=-4;i<=4;i++){
      const z=mid+i*2.36;
      const ring=(x:number)=>{
        const h=level(x)-1.44;
        return [[x,h,z-.41],[x,h,z+.41],[x,h+.35,z+.41],[x,h+.35,z-.41]];
      };
      let a=ring(7475+i*2.36*.87);
      for(let j=1;j<=25;j++){
        const b=ring(7475+i*2.36*.87+122*j/25);
        for(let k=0;k<4;k++)g.quad(concrete,a[k],b[k],b[(k+1)%4],a[(k+1)%4]);
        a=b;
      }
    }
    if(full)for(const d of [-1,1]) {
      g.sign({kind:"street",text:"CORONADO AVE",position:[7536.5+d*26,level(7536.5+d*26)-.67,mid+11.73*d+(d<0?northInset:0)],yaw:d>0?0:Math.PI,width:5.9,height:.85});
    }
  });
  for(const [x,z,d,name] of [[7723,15491,1,"OUTER RD"],
    [7700,15460,-1,"OUTER RD"]] as const){
    const y=exit4PlantHeight(x,z);
    if(y!==undefined)add(x,z,(g,full)=>{if(full)signal(g,x,y-.04,z,d,name);});
  }
  // Give approaching Outer Road traffic a far-side head for each lane.
  const base=7722,z=15495,ground=exit4PlantHeight(base,z);
  if(ground!==undefined)add(base,z,(g,full)=>{
    if(!full)return;
    southboundMast(g,base,ground-.04,z,[],outerJunction.approaching);
    g.sign({kind:"street",text:"CORONADO AVE",yaw:Math.PI,
      position:[outerJunction.doubles,ground+7.45,z-.12],width:4.35,height:.81});
  });
  for(const [x,z,d] of [[7408,15457,-1],[7686,15493,1]]){
    const y=exit4PlantHeight(x,z);
    if(y===undefined)continue;
    add(x,z,(g,full)=>{
      if(!full)return;
      g.post(steel,x,y-.12,z,.062,3.08);
      g.sign({kind:"guide",text:d<0?"I-5 SOUTH":"I-5 NORTH",arrows:1,yaw:-d*Math.PI/2,
        position:[x-.09*d,y+2.62,z],width:2.55,height:1.12});
    });
  }
}
