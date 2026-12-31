import { pavilionFrame, pavilionPiers } from "../worldBuilder/roads/trolleyBenches.ts";
import type { avenueBrush } from "./palmAvenue.ts";
import { stationLayers } from "./bayColors.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Point = [number,number,number];
type Section = [Point,Point,Point,Point];
const steel=8,blue=9,timber=13,dark=15,gold=16,silver=17,warm=21;
const {aqua,solar}=stationLayers;

// Centre this on a 12 x 5.4 m paved island. Seats, piers and vending stay on
// the centreline, leaving both long sides open to the pedestrian circuit.
export function stationPavilion(g:Brush,x:number,y:number,z:number,yaw:number) {
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const p=(u:number,h:number,v:number):Point=>[x+c*u+s*v,y+h,z-s*u+c*v];
  const section=(u:number,h:number,v:number,w:number,d:number):Section=>[
    p(u-w/2,h,v-d/2),p(u-w/2,h,v+d/2),p(u+w/2,h,v+d/2),p(u+w/2,h,v-d/2)
  ];
  function join(layer:number,a:Section,b:Section) {
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      g.quad(layer,a[i],a[j],b[j],b[i]);
    }
    g.quad(layer,a[3],a[2],a[1],a[0]);
    g.quad(layer,...b);
  }
  const box=(layer:number,u:number,h:number,v:number,w:number,rise:number,d:number)=>
    join(layer,section(u,h,v,w,d),section(u,h+rise,v,w,d));

  // The butterfly roof curls up at the ends. Each pair of louvres spans
  // the same two sampled ribs as its fascia, including at the round tips.
  const {half,n,bays}=pavilionFrame;
  function rib(u:number) {
    const t=u/half, wave=Math.sin(t*Math.PI);
    const z0=.12*wave, height=3.08+.52*t*t-.13*wave;
    const reach=1.74*Math.sqrt(Math.max(0,1-t**6));
    return (side:number,f:number,dy=0)=>
      p(u,height+reach*f*(.27+.065*side)+dy,z0+side*(.62+reach*f));
  }
  const mix=(a:Point,b:Point,t:number):Point=>[
    a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])
  ];
  const ribs=Array.from({length:n+1},(_,i)=>rib(half*(2*i/n-1)));
  for(let i=0;i<n;i++) {
    const a=ribs[i],b=ribs[i+1];
    // A slim solar collector shades the seats. Warm light underneath.
    const glass=(side:number,t:number)=>mix(a(side*.92,0),b(side*.92,0),t);
    const seam=i%4===0?.1:0;
    if(seam) g.quad(steel,glass(-1,0),glass(1,0),glass(1,seam),glass(-1,seam));
    g.quad(solar,glass(-1,seam),glass(1,seam),glass(1,1),glass(-1,1));
    g.quad(warm,a(-.11,0,-.22),b(-.11,0,-.22),b(.11,0,-.22),a(.11,0,-.22));
    for(const side of [-1,1]) {
      const band=(layer:number,f:number,top:number,bottom:number)=>
        g.quad(layer,a(side,f,top),b(side,f,top),b(side,f,bottom),a(side,f,bottom));
      g.quad(steel,a(side,0),b(side,0),glass(side,1),glass(side,0));
      g.quad(silver,a(side,0,-.22),b(side,0,-.22),b(side*.11,0,-.22),a(side*.11,0,-.22));
      // Silver return tapers into the centre beam at either end.
      if(i>0) g.tri(silver,a(side,.94),a(side,1),b(side,1));
      if(i<n-1) g.tri(silver,a(side,.94),b(side,1),b(side,.94));
      band(dark,0,0,-.22);
      band(silver,1,0,-.145);
      band(aqua,1,-.145,-.195);
      const blade=(t:number):Section=>{
        const corner=(f:number,h:number)=>mix(a(side,f,h),b(side,f,h),t);
        return [corner(0,-.025),corner(1,-.025),corner(1,-.17),corner(0,-.17)];
      };
      const left=blade(.12),right=blade(.88);
      // The end grain is enclosed by the eave and collector.
      g.quad(timber,...left);
      g.quad(timber,...right);
      g.quad(timber,left[0],right[0],right[1],left[1]);
      g.quad(timber,left[2],right[2],right[3],left[3]);
    }
  }
  for(const end of [ribs[0],ribs[n]]) {
    g.quad(silver,end(-1,0),end(1,0),end(1,0,-.145),end(-1,0,-.145));
    g.quad(aqua,end(-1,0,-.145),end(1,0,-.145),end(1,0,-.22),end(-1,0,-.22));
  }

  // Tapered wishbones rise to the centres of three louvre pairs.
  const piers=pavilionPiers();
  for(const [k,u] of piers.entries()) {
    box(dark,u,0,0,.49,.16,.59);
    join(silver,section(u,.16,0,.26,.32),section(u,2.3,0,.32,.47));
    for(const side of [-1,1]) {
      const i=bays[k];
      const tip=mix(ribs[i](side,.78,-.13),ribs[i+1](side,.78,-.13),.5);
      const v=s*(tip[0]-x)+c*(tip[2]-z);
      join(silver,section(u,2.12,.12*side,.27,.18),section(u,tip[1]-y,v,.17,.32));
      join(aqua,section(u,.33,.17*side,.046,.03),section(u,2.09,.234*side,.046,.03));
    }
  }

  // Back-to-back benches with raked backs and a timber waterfall edge.
  for(let k=0;k<2;k++) {
    const u=(piers[k]+piers[k+1])/2,w=piers[k+1]-piers[k]-.77;
    for(const offset of [-.37,.37]) box(steel,u+w*offset,0,0,.11,.4,1.01);
    box(dark,u,.37,0,w-.06,.066,1.18);
    for(const side of [-1,1]) {
      for(let j=0;j<4;j++) box(timber,u,.436,side*(.198+.139*j),w,.062,.126);
      join(timber,section(u,.403,.674*side,w,.047),section(u,.493,.648*side,w,.051));
      join(blue,section(u,.49,.164*side,w,.079),section(u,.965,.056*side,w,.079));
      box(timber,u,.965,.056*side,w,.053,.091);
      for(const end of [-1,1]) {
        const q=u+end*(w/2-.06);
        box(steel,q,.498,.48*side,.058,.177,.079);
        box(silver,q,.675,.375*side,.08,.051,.446);
      }
    }
  }

  // Two-sided visual pay station. All screen and reader details batch
  // into the existing material layers. Only the header needs a text face.
  const pay=4.27;
  box(dark,pay,0,0,1.15,.17,.83);
  join(silver,section(pay,.17,0,.9,.56),section(pay,2.05,0,1.05,.56));
  box(aqua,pay,2.05,0,1.09,.063,.6);
  box(dark,pay,2.113,0,1.63,.43,.63);
  box(silver,pay,2.543,0,1.69,.06,.68);
  for(const side of [-1,1]) {
    g.sign({kind:"street",text:"PAY STATION",position:p(pay,2.33,side*.326),
      width:1.55,height:.37,yaw:yaw+(side===1?0:Math.PI)});
    const face=(u:number,h:number,d:number)=>p(pay+side*u,h,side*d);
    function panel(layer:number,u:number,h:number,w:number,rise:number,d:number) {
      g.quad(layer,face(u-w/2,h,d),face(u+w/2,h,d),face(u+w/2,h+rise,d),face(u-w/2,h+rise,d));
    }
    panel(solar,0,.73,.84,1.21,.285);
    panel(blue,0,1.33,.712,.47,.291);
    panel(aqua,0,1.725,.71,.066,.297);
    for(let i=0;i<3;i++) {
      panel(silver,-.14,1.61-i*.1,.32-i*.052,.029,.297);
      panel(aqua,.22,1.6-i*.1,.135,.044,.297);
    }
    panel(steel,-.137,1.094,.416,.115,.292);
    panel(dark,-.137,1.126,.36,.044,.299);
    panel(gold,-.137,1.192,.376,.017,.299);
    panel(silver,0,.836,.542,.057,.292);
    panel(dark,0,.854,.508,.022,.3);
    // Recessed tap target with three contactless arcs.
    panel(dark,.239,1.019,.238,.236,.292);
    const arc=(i:number,r:number)=>{
      const t=(i-2)*.46;
      return face(.187+Math.cos(t)*r,1.135+Math.sin(t)*r,.3);
    };
    for(const r of [.048,.081,.114]) for(let i=0;i<4;i++)
      g.quad(aqua,arc(i,r),arc(i+1,r),arc(i+1,r+.013),arc(i,r+.013));
  }
}
