import {landSurvey} from './landSurvey.ts';
import {southBayPaintSection,southBayTerminal} from '../roads/southBayStreet.ts';
import {deckStations} from '../scene/southBayStation.ts';

const mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const up=([x,y,z],h)=>[x,y+h,z];
const group='e-street',steel='#8c999a',black='#1e292b',yellow='#ffc435';

// E Street decoration uses the current road edges. In a streamed sector
// the first or last station can be absent without moving any of the props.
export function eStreetVerge(objects,{includeBase=false}={}){
  const out=[];
  const ramps=objects.filter(o=>/^south-bay-ramp-(sr54-e-street|e-street-signal)-/.test(o.id));
  if(!ramps.length)return out;
  const ground=landSurvey(objects.filter(o=>['sand','dirt','grass'].includes(o.terrain?.surface)
    &&Math.abs(o.position[0]-313)<130+o.size[0]&&Math.abs(o.position[2]-1126)<145+o.size[2]));
  function tri(a,b,c,color,detail,part){
    out.push({shape:'triangle',points:[a,b,c],group,color,detail,part});
  }
  function face(a,b,c,d,...style){tri(a,b,c,...style);tri(a,c,d,...style)}
  function box(position,size,yaw,color,part,detail=0){
    out.push({shape:'box',group,position,size,yaw,color,detail,part});
  }
  function post(p,h,r,color,part){
    out.push({shape:'cylinder',group,position:up(p,h/2),size:[2*r,h,2*r],color,yaw:0,detail:0,part});
  }
  function prism(a,b,w,h,color,part,detail=0){
    const dx=b[0]-a[0],dz=b[2]-a[2],d=Math.hypot(dx,dz);
    if(d<.001)return;
    function cross(p){
      const side=t=>[p[0]+t*w*dz/d,p[1],p[2]-t*w*dx/d];
      const l=side(-.5),r=side(.5);
      return [l,r,up(r,h),up(l,h)];
    }
    const l=cross(a),r=cross(b);
    for(let i=0;i<4;i++)face(l[i],r[i],r[(i+1)%4],l[(i+1)%4],color,detail,part);
  }
  function fence(a,b,right){
    // The live roadside batch already supplies this concrete wall.
    if(includeBase)prism(a,b,.34,1,'#c5bfaf','parapet');
    if(!right)return;
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const row=(t,h)=>up(mix(a,b,t),h);
    const posts=Math.ceil(length/3.4);
    for(let k=0;k<posts;k++)post(row(k/posts,.98),1.19,.036,'#496359','fence-post');
    prism(row(0,2.11),row(1,2.11),.06,.06,'#547065','cap',1);
    // Both diagonals are clipped at the end of each fitted span.
    const count=Math.ceil(length/.38);
    for(let k=-1;k<count;k++)for(const s of [-1,1]){
      const wire=(t,h)=>row((k+t)/count,1.57+s*(t-1)*.53+h);
      const u=Math.max(0,-k),v=Math.min(2,count-k);
      face(wire(u,-.009),wire(v,-.009),wire(v,.009),wire(u,.009),'#60736a',2,'chain-link');
    }
  }
  function frame(a,b){
    const d=Math.hypot(b[0]-a[0],b[2]-a[2]),x=(b[0]-a[0])/d,z=(b[2]-a[2])/d;
    return {d,yaw:-Math.atan2(z,x),
      at:(u,h=0,v=0)=>[a[0]+u*x+v*z,a[1]+h,a[2]+u*z-v*x]};
  }
  function marker({at,yaw},warning){
    post(at(.47),2.54,.045,steel,'marker-post');
    const p=(x,y)=>at(.47+x,2.55+y,-.062);
    if(warning){
      for(const [r,color,d] of [[.82,black,-.033],[.76,yellow,-.05]]){
        const q=(x,y)=>at(.47+x,2.55+y,d);
        face(q(0,r),q(r,0),q(0,-r),q(-r,0),color,0,'curve-warning');
      }
      face(p(-.2,-.37),p(-.08,-.37),p(-.08,.13),p(-.2,.13),black,0,'curve-arrow');
      face(p(-.2,.13),p(.13,.13),p(.13,.25),p(-.2,.25),black,0,'curve-arrow');
      tri(p(.1,-.02),p(.38,.19),p(.1,.39),black,0,'curve-arrow');
    }else{
      box(at(.47,2.55),[.86,1.15,.07],yaw,black,'chevron');
      box(at(.47,2.55,-.043),[.8,1.08,.015],yaw,yellow,'reflector');
      for(const s of [-1,1])face(p(-.38,.49*s),p(-.09,.49*s),p(.38,0),p(.08,0),black,0,'arrow');
    }
  }
  // Static scenery only. This junction has no server signal program.
  function signal({at,d,yaw}){
    const x=d-.49;
    post(at(x),5.88,.145,steel,'signal-mast');
    post(at(x),.91,.27,'#bab5a8','footing');
    const p=t=>at(x-9.3*t,5.72+1.48*(1-(1-t)**4));
    for(let i=0;i<12;i++)prism(p(i/12),p((i+1)/12),.16,.16,steel,'mast-arm');
    for(const lane of [-1,1]){
      const u=d/2+lane*1.825;
      box(at(u,6.54),[.77,1.77,.14],yaw,'#efb535','signal-frame');
      box(at(u,6.54,-.103),[.67,1.65,.14],yaw,black,'signal-head');
      for(const [j,tint] of ['#ff3728','#57402c','#234440'].entries()){
        const h=7.04-.5*j;
        box(at(u,h+.201,-.27),[.43,.054,.27],yaw,'#151d20','visor',1);
        const lens=t=>at(u+.164*Math.cos(t),h+.164*Math.sin(t),-.19);
        for(let i=0;i<12;i++)tri(at(u,h,-.19),lens(i*Math.PI/6),lens((i+1)*Math.PI/6),tint,0,'signal-lens');
      }
    }
  }
  function bank({d,at},station){
    for(let i=0;i<5;i++){
      const phase=station*.74+i*3.82;
      const [x,y,z]=at(d+1.9+i*1.14+.57*Math.sin(phase),0,Math.cos(phase)*1.3);
      const g=ground(x,z);
      if(g===undefined||g<.1||g>y-.08)continue;
      const root=[x,g-.05,z],shrub=i%2===0,r=shrub?.56:.34;
      const ring=Array.from({length:6},(_,k)=>{
        const a=phase+k*Math.PI/3;
        return [x+Math.cos(a)*r,g+.14+.08*Math.sin(a),z+Math.sin(a)*r];
      });
      for(let k=0;k<6;k++){
        const a=ring[k],b=ring[(k+1)%6];
        tri(a,b,root,shrub?'#455b32':'#bdafa0',1,'bank');
        tri(b,a,up(root,shrub?.79:.42),shrub?['#64753c','#7f894d','#536936'][k%3]:'#e0d8c7',1,'bank');
      }
    }
  }
  for(const o of ramps){
    const s=southBayPaintSection(o);
    if(!s||o.yaw)continue;
    const branch=s.roadId==='ramp-sr54-e-street',end=southBayTerminal(s);
    const width=branch?[43,end-41]:[17,end-25],rows=deckStations(o,s);
    const pts=o.terrain.points.map(p=>p.map((v,k)=>o.position[k]+o.size[k]*v));
    for(let i=1;i<rows.length;i++){
      const lo=rows[i-1].station,hi=rows[i].station;
      if(hi-lo<.02)continue;
      const here=t=>frame(...[0,1].map(j=>mix(pts[2*i-2+j],pts[2*i+j],(t-lo)/(hi-lo))));
      const from=Math.max(lo,width[0]),to=Math.min(hi,width[1]);
      if(to>from+.01){
        const a=here(from),b=here(to);
        fence(a.at(a.d-.2),b.at(b.d-.2),true);
        if(includeBase)fence(a.at(.2),b.at(.2),false);
      }
      if(branch){
        for(const k of [102,153,166,179])if(lo<k&&k<=hi)marker(here(k),k===102);
        for(let k=48;k<end-13;k+=4)if(lo<k&&k<=hi)bank(here(k),k);
      }else if(lo<end-15&&hi>=end-15)signal(here(end-15));
    }
  }
  return out;
}
