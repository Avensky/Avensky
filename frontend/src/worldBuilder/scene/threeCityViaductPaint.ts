import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { viaductRoadForPiece } from "../generation/threeCityViaductIds.ts";

type Mesh = {white:number[];yellow:number[];concrete:number[]};
const quad=(out:number[],a:V3,b:V3,c:V3,d:V3)=>out.push(...a,...b,...c,...c,...b,...d);
function down(p:V3,under:number):V3 { return [p[0],under,p[2]]; }

/** Read the saved, editable road mesh, including bank, rather than rebuilding the plan
 * from nominal coordinates. Paint and deck fascia share the city's batched draw. */
export function viaductPaint(objects:LayoutObject[]):Mesh {
  const mesh:Mesh={white:[],yellow:[],concrete:[]};
  for(const item of objects) {
    if (!viaductRoadForPiece(item.id) || item.terrain?.columns!==4) continue;
    const yaw=item.yaw*Math.PI/180, c=Math.cos(yaw),s=Math.sin(yaw);
    const points=item.terrain.points.map(([u,v,w]):V3=>{
      const x=u*item.size[0],z=w*item.size[2];
      return [item.position[0]+x*c+z*s,item.position[1]+v*item.size[1],item.position[2]-x*s+z*c];
    });
    let station=0;
    for(let i=0;i+7<points.length;i+=4) {
      const [ra,r,l,la,rb,br,bl,lb]=points.slice(i,i+8);
      const len=Math.hypot((br[0]+bl[0]-r[0]-l[0])/2,(br[2]+bl[2]-r[2]-l[2])/2);
      const roadPoint=(t:number,f:number):V3 => {
        // The diagonal is r->br->l, then l->br->bl. Projection stays on the
        // physical plane even where one end of a bank transition is level.
        const blend=(axis:number)=> t+f<=1 ? r[axis]+t*(br[axis]-r[axis])+f*(l[axis]-r[axis])
          : bl[axis]+(1-t)*(l[axis]-bl[axis])+(1-f)*(br[axis]-bl[axis]);
        return [blend(0),blend(1)+.025,blend(2)];
      };
      const stripe=(out:number[],from:number,to:number,offset:number,width:number)=>{
        const lo=(offset-width/2)/17.1+.5,hi=(offset+width/2)/17.1+.5;
        const a=from/len,b=to/len;
        // Split long paint where it crosses the mesh diagonal, which matters on a
        // bank transition. A straight, level slab needs only one quad per stripe.
        const warp=Math.abs(r[1]+bl[1]-l[1]-br[1]);
        const cuts=[a,...(warp>.012 ? [1-hi,1-lo].filter(t=>t>a && t<b) : []),b];
        for(let j=1;j<cuts.length;j++)
          quad(out,roadPoint(cuts[j-1],lo),roadPoint(cuts[j],lo),roadPoint(cuts[j-1],hi),roadPoint(cuts[j],hi));
      };
      // Gates span the two lanes travelling in circuit order. The saved panel
      // midpoint is also the start/checkpoint plane used by the lap timer.
      if(item.id.includes("-ring-") && i/4===Math.floor((points.length/4-1)/2)) {
        if(item.id.endsWith("ring-0")) {
          for(let row=0;row<2;row++)for(let col=row;col<8;col+=2) {
            const lo=col/16,hi=(col+1)/16,a=.5+(row-1)*.85/len,b=.5+row*.85/len;
            quad(mesh.white,roadPoint(a,lo),roadPoint(b,lo),roadPoint(a,hi),roadPoint(b,hi));
          }
        } else {
          for(const offset of [-7.5,-5.35,-3.2,-1.05])
            stripe(mesh.white,len/2-.14,len/2+.14,offset,1.25);
        }
      }
      // Both portals have an open shoulder. Interrupt the longitudinal paint
      // through these spaces so the four-way merge can be read from the wheel.
      const raisedA=(ra[1]-r[1]+la[1]-l[1])/2,raisedB=(rb[1]-br[1]+lb[1]-bl[1])/2;
      if(Math.max(raisedA,raisedB)>.18) {
        const crossing=len*(.18-raisedA)/(raisedB-raisedA);
        const start=raisedA>.18 ? 0 : crossing, end=raisedB>.18 ? len : crossing;
        for(const offset of [-.16,.16]) stripe(mesh.yellow,start,end,offset,.13);
        for(const offset of [-7.83,7.83]) stripe(mesh.white,start,end,offset,.15);
        for(let d=Math.floor((station+start)/12)*12-station; d<end; d+=12) {
          if(d+5<=start) continue;
          for(const offset of [-3.9,3.9]) stripe(mesh.white,Math.max(d,start),Math.min(end,d+5),offset,.16);
        }
      }
      const ar=down(ra,r[1]-1), al=down(la,l[1]-1), er=down(rb,br[1]-1),el=down(lb,bl[1]-1);
      quad(mesh.concrete,ra,rb,ar,er);
      quad(mesh.concrete,la,al,lb,el);
      quad(mesh.concrete,ar,er,al,el);
      if(raisedA>.04 || raisedB>.04) {
        quad(mesh.concrete,ra,rb,r,br);
        quad(mesh.concrete,l,bl,la,lb);
      }
      station+=len;
    }
  }
  return mesh;
}
