import { hotelBallroom, hotelCrownRoom } from "../worldBuilder/roads/hotelDel.ts";

export type HotelVertex = [number, number, number];
type Plan = [number, number];
export type HotelFace = {color:string; vertices:HotelVertex[]};

const clapboard="#f0e7d6", trim="#fff9e9", shadow="#b6a696", stone="#9d8271";
const roof="#a44235", gable="#913727", cap="#c45a43", glass="#47626a", rail="#e7ddca";

/** Original exterior study based on HABS CA-1958, the National Register plan
 * and the 2022 NAIP roof bearing. All faces are local metres in one draw. */
export function hotelDelFaces():HotelFace[] {
  const faces:HotelFace[]=[];
  function face(color:string,...vertices:HotelVertex[]) { faces.push({color,vertices}); }
  const at=([x,z]:Plan, y:number):HotelVertex => [x,y,z];
  function skirt(lower:Plan[], floor:number, upper:Plan[], ceiling:number, color:string) {
    for(let i=0;i<lower.length;i++) {
      const j=(i+1)%lower.length;
      face(color,at(lower[i],floor),at(upper[i],ceiling),at(upper[j],ceiling),at(lower[j],floor));
    }
  }
  const rect=(x0:number,x1:number,z0:number,z1:number):Plan[]=>[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
  function box(x0:number,x1:number,z0:number,z1:number,bottom:number,top:number,color:string) {
    const outline=rect(x0,x1,z0,z1);
    skirt(outline,bottom,outline,top,color);
    face(color,...outline.slice().reverse().map(p=>at(p,top)));
  }
  function hip(x0:number,x1:number,z0:number,z1:number,base:number,peak:number) {
    const sides=rect(x0,x1,z0,z1);
    const dx=x1-x0, dz=z1-z0, midX=(x0+x1)/2, midZ=(z0+z1)/2;
    const amount=Math.min(dx,dz)*.35;
    const ridge:Plan[]=dx>dz?[[x0+amount,midZ],[x1-amount,midZ],[x1-amount,midZ],[x0+amount,midZ]]:
      [[midX,z0+amount],[midX,z0+amount],[midX,z1-amount],[midX,z1-amount]];
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      const a=at(sides[i],base),b=at(ridge[i],peak),c=at(ridge[j],peak),d=at(sides[j],base);
      if(b[0]===c[0] && b[2]===c[2])face(gable,a,b,d);
      else face(roof,a,b,c,d);
    }
  }
  function windows(outline:Plan[], floors:number, height:number) {
    for(let i=0;i<outline.length;i++) {
      const [x,z]=outline[i], [u,v]=outline[(i+1)%outline.length];
      const length=Math.hypot(u-x,v-z), vx=(u-x)/length,vz=(v-z)/length;
      const count=length>1.9 ? Math.max(1,Math.round(length/4.4)) : 0;
      const windowAt=(d:number,y:number):HotelVertex=>[x+d*vx+.055*vz,y,z+d*vz-.055*vx];
      for(let col=0;col<count;col++) {
        const station=length*(col+.5)/count;
        for(let row=0;row<floors;row++) {
          const sill=2.05+row*(height-2)/floors;
          face(glass,windowAt(station-.72,sill),windowAt(station-.72,sill+1.93),
            windowAt(station+.72,sill+1.93),windowAt(station+.72,sill));
        }
      }
    }
  }
  function wing(x0:number,x1:number,z0:number,z1:number,floors:number,eave:number,peak:number) {
    box(x0,x1,z0,z1,-3.5,1.3,stone);
    box(x0,x1,z0,z1,1.3,eave,clapboard);
    windows(rect(x0,x1,z0,z1),floors,eave);
    box(x0-.38,x1+.38,z0-.38,z1+.38,eave-.35,eave,trim);
    hip(x0-.62,x1+.62,z0-.62,z1+.62,eave,peak);
  }
  wing(-41,41,-54,-38.1,4,15.1,21.3);
  wing(-41,-22.9,-38.1,38.1,3,11.8,18.9);
  wing(22.9,41,-38.1,38.1,4,15.1,21.3);
  wing(-41,41,38.1,51,3,12.1,18.5);

  const ring=(x:number,z:number,r:number,count:number):Plan[]=>Array.from({length:count},(_,i)=>{
    const angle=(i+.5)*2*Math.PI/count;
    return [x+r*Math.cos(angle),z+r*Math.sin(angle)];
  });
  // Garden and walks inside the historic court. Keep the paths clear of the
  // exterior street. Their planting-bed edges are a fit to the open court.
  box(-22.85,22.85,-38.05,38.05,-.8,1.09,"#bcb39b");
  box(-20.9,20.9,-36.15,36.15,1.09,1.14,"#839578");
  function gardenWalk(a:Plan,b:Plan,width:number) {
    const dx=b[0]-a[0],dz=b[1]-a[1],s=width/(2*Math.hypot(dx,dz));
    const lane:Plan[]=[[a[0]-dz*s,a[1]+dx*s],[b[0]-dz*s,b[1]+dx*s],
      [b[0]+dz*s,b[1]-dx*s],[a[0]+dz*s,a[1]-dx*s]];
    face("#d9cdad",...lane.map(p=>at(p,1.17)));
  }
  gardenWalk([-21,-28],[-1,0],2.3);gardenWalk([-1,0],[16,36],2.3);
  gardenWalk([-1,0],[21,-14],1.8);
  face("#d9cdad",...ring(-1,0,4.1,16).reverse().map(p=>at(p,1.19)));
  face("#647d67",...ring(-1,0,2.5,16).reverse().map(p=>at(p,1.22)));
  function tower(x:number,z:number,profile:[number,number,string][],segments:number) {
    let low=ring(x,z,profile[0][0],segments);
    for(let i=1;i<profile.length;i++) {
      const [radius,height,color]=profile[i], top=ring(x,z,radius,segments);
      skirt(low,profile[i-1][1],top,height,color);
      low=top;
    }
    face(cap,...low.slice().reverse().map(p=>at(p,profile.at(-1)![1])));
  }
  const {x,z,radius,height}=hotelBallroom;
  tower(x,z,[[radius-1,-3.5,stone],[radius-1,1.3,stone],[radius-1,10.3,clapboard],
    [radius,10.7,trim],[radius,11.1,trim],[14,16.1,roof],[7.8,24.8,roof],
    [2.65,31.4,roof],[2.85,31.6,trim],[2.1,33.5,clapboard],[2.5,33.6,cap],
    [.23,height,roof]],32);
  windows(ring(x,z,radius-1,32),2,9.2);
  // Gabled dormers break the big red roof at its eaves.
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6, cx=Math.cos(a),cz=Math.sin(a);
    const pt=(r:number,h:number,s:number):HotelVertex=>[x+r*cx-s*cz,h,z+r*cz+s*cx];
    const l=pt(17.6,13.45,-1.35),r=pt(17.6,13.45,1.35),g=pt(17.6,15.9,0), back=pt(13.95,16.4,0);
    face(trim,l,g,r);face(gable,l,back,g);face(roof,g,back,r);
    face(glass,pt(17.66,13.6,-.53),pt(17.66,14.65,0),pt(17.66,13.6,.53));
  }

  // The Crown Room's long arched roof follows the diagonal return wing.
  const c=hotelCrownRoom, across=c.width/2, half=c.length/2;
  const cn=Math.cos(c.yaw),sn=Math.sin(c.yaw);
  const cp=(w:number,y:number,l:number):HotelVertex=>[c.x+w*cn+l*sn,y,c.z-w*sn+l*cn];
  const straight=half-across;
  const cfoot:Plan[]=[];
  for(const side of [1,-1])for(let i=0;i<=12;i++) {
    const t=Math.PI*i/12;
    const [cx,,cz]=cp(side*across*Math.cos(t),0,side*(straight+across*Math.sin(t)));
    cfoot.push([cx,cz]);
  }
  skirt(cfoot,-3.5,cfoot,10.2,clapboard);
  windows(cfoot,2,10.2);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/12,b=(i+1)*Math.PI/12;
    const arch=(angle:number,l:number)=>cp(across*Math.cos(angle),10.2+6*Math.sin(angle),l);
    face(roof,arch(a,-straight),arch(b,-straight),arch(b,straight),arch(a,straight));
    // Rounded ends follow the historic dining-room plan. The roof meets
    // the barrel at the same spring and ridge heights.
    for(const side of [1,-1]) {
      const end=(t:number,lat:number)=>cp(side*across*Math.cos(lat)*Math.cos(t),
        10.2+6*Math.sin(lat),side*(straight+across*Math.cos(lat)*Math.sin(t)));
      for(let j=0;j<6;j++) {
        const low=j*Math.PI/12, high=(j+1)*Math.PI/12;
        if(j===5)face(roof,end(a,low),end(a,high),end(b,low));
        else face(roof,end(a,low),end(a,high),end(b,high),end(b,low));
      }
    }
  }
  // Entrance porch faces southeast. Keep open bays between posts.
  box(-24,19.5,51,57,-2.6,1.4,stone);
  box(-24.6,20.1,50.8,57.5,5.4,5.8,trim);
  hip(-24.8,20.3,50.7,57.7,5.8,7.5);
  for(let col=0;col<=12;col++) {
    const sx=-23.8+col*3.55;
    box(sx-.17,sx+.17,56.5,56.88,1.4,5.4,trim);
    box(sx-.31,sx+.31,56.4,57,4.95,5.33,clapboard);
  }
  for(const [l,r] of [[-23.8,-6], [1,18.8]]) {
    box(l,r,56.55,56.82,2.24,2.36,trim);
    for(let px=l+.5;px<r;px+=.85)box(px-.075,px+.075,56.6,56.73,1.4,2.25,rail);
  }
  for(let i=0;i<6;i++)box(-6.2,1.4,57+i*.48,57.5+i*.48,-1,1.2-.19*i,shadow);
  // Open promenade and gabled attic windows along the Pacific façade.
  box(-44.8,-41,-50,34,-3,1.4,stone);
  face(roof,[-45.1,5.3,34],[-41,6.7,34],[-41,6.7,-50],[-45.1,5.3,-50]);
  for(let sz=-48;sz<34;sz+=4)box(-44.76,-44.4,sz-.18,sz+.18,1.4,5.4,trim);
  for(let sz=-31;sz<38;sz+=12) {
    const left:HotelVertex=[-39.8,12.7,sz-1.7], right:HotelVertex=[-39.8,12.7,sz+1.7];
    const apex:HotelVertex=[-39.8,16.1,sz], ridge:HotelVertex=[-35.1,16.5,sz];
    face(trim,right,apex,left);face(gable,apex,ridge,left);face(roof,right,ridge,apex);
    face(glass,[-39.85,12.8,sz+.7],[-39.85,14.3,sz],[-39.85,12.8,sz-.7]);
  }
  // Colored leaded-glass fan above the veranda. The pane arrangement is original.
  for(let i=0;i<9;i++) {
    const pane=(t:number):HotelVertex=>[-3.75+2.25*Math.cos(t),7.9+1.75*Math.sin(t),51.08];
    face(["#437b81","#ad9a65","#789b91"][i%3],[-3.75,7.9,51.08],pane(i*Math.PI/9),pane((i+1)*Math.PI/9));
  }
  for(const [cx,cz,r,eave] of [[-33,-45,7,19.3],[33,-45,5.1,19],[12,44,4.8,16.8]]) {
    tower(cx,cz,[[r,-2,stone],[r,eave,clapboard],[r+.5,eave+.4,trim],
      [.18,eave+r*1.26,roof]],8);
    windows(ring(cx,cz,r,8),4,eave);
  }
  return faces;
}
