// Authored game-metres, inside the existing Sweetwater river frame.
// A smooth, low, independent bicycle path, not a motor-traffic lane.
import {terrainPatch} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';
import {channelFoot,southBankBikeIdPrefix} from './sweetwaterGirders.mjs';

export const southBikePrefix=southBankBikeIdPrefix;
const width=3.7,half=width/2;
const run=(a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const ease=t=>(t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));

// The branch joins the *actual* outer edge of the Bayside ribbon. Use
// the straight edge leaving the existing south landing at z=1020, rather
// than attaching to a nearby centreline at a different height.
export function southBikeJunction(bayRows){
  const i=bayRows.findIndex(([a,b])=>Math.abs((a[2]+b[2])/2-1020)<.02);
  if(i<0||i===bayRows.length-1)throw Error('Missing Bayside south bike junction');
  const a=bayRows[i][1],b=bayRows[i+1][1],d=run(a,b);
  if(d<8)throw Error('Bayside bike junction is too short');
  const t=4/d;
  return [mix(a,b,t-half/d),mix(a,b,t+half/d)];
}

// Pin the tangent and crossfall at the shared edge. Horizontal Hermite
// spans have matching derivatives at every knot. A monotone Hermite
// elevation derivative prevents oscillations and surprise steep dips.
export function southBikeAlignment(seam){
  const start=mix(seam[0],seam[1],.5),[a,b]=seam,d=run(a,b);
  const controls=[start,[318,3.45,1018],[331,2.92,1009],[344,2.28,994],
    [355,1.94,981],[368,1.87,970],[382,1.87,959],[396,1.5,950],
    [405,1.4,945],[420,1.4,938],[435,1.35,931],[450,1.3,919],
    [465,1.25,910],[480,1.2,901],[495,1.15,891],[510,1.1,881],
    [525,1.1,870],[540,1.1,859],[555,1.1,846],[570,1.1,834],
    [585,1.1,823],[600,1.1,811],[615,1.1,798],[630,1.1,786],
    [645,1.1,777],[660,1.1,767]];
  const lengths=controls.slice(1).map((p,i)=>run(controls[i],p));
  const slopes=lengths.map((v,i)=>(controls[i+1][1]-controls[i][1])/v);
  const vertical=controls.map((_,i)=>{
    if(!i||i===controls.length-1)return 0;
    const a=slopes[i-1],b=slopes[i];
    if(a*b<=0)return 0;
    // Harmonic blend, weighted by the neighbouring runs.
    const h=lengths[i-1],k=lengths[i];
    return (3*(h+k))/((2*k+h)/a+(k+2*h)/b);
  });
  const tangents=controls.map((p,i)=>{
    if(!i)return [(b[2]-a[2])/d,vertical[0],-(b[0]-a[0])/d];
    const l=controls[Math.max(i-1,0)],r=controls[Math.min(i+1,controls.length-1)];
    const h=run(l,p)+run(p,r);
    return [(r[0]-l[0])/h,vertical[i],(r[2]-l[2])/h];
  });
  const samples=[];
  let station=0;
  for(let i=1;i<controls.length;i++){
    const a=controls[i-1],b=controls[i],d=lengths[i-1],n=Math.ceil(d/1.8);
    for(let j=i===1?0:1;j<=n;j++){
      const t=j/n,u=1-t;
      const point=a.map((v,k)=>v*(1+2*t)*u*u+b[k]*t*t*(3-2*t)+
        d*t*u*(u*tangents[i-1][k]-t*tangents[i][k]));
      const axis=a.map((v,k)=>6*t*u*(b[k]-v)+
        d*(u*(1-3*t)*tangents[i-1][k]+t*(3*t-2)*tangents[i][k]));
      const l=Math.hypot(axis[0],axis[2]);
      if(samples.length)station+=run(samples.at(-1).point,point);
      const normal=[-axis[2]/l,0,axis[0]/l];
      const bank=(seam[1][1]-seam[0][1])*.5*(1-ease(station/8));
      const row=[-1,1].map(sign=>[point[0]+sign*half*normal[0],point[1]+sign*bank,point[2]+sign*half*normal[2]]);
      samples.push({point,normal,station,row});
    }
  }
  // Both endpoints of the T are identical to the existing path boundary.
  samples[0].row=seam.map(p=>p.slice());
  return samples;
}

// Fit the smooth source to a bounded collision mesh. Pin the junction,
// both edge positions and the terminal. The fit screens the entire curve,
// not just its centre: 4.5 cm horizontal and 1.2 cm vertical deviation
// maximum on the riding ribbon, with no long or sharp corner chords.
export function packBikeSamples(samples,{plan=.045,height=.012,maxSpan=9,maxTurn=.10}={}){
  const kept=[samples[0]];
  function fit(i,j){
    if(j===i+1){kept.push(samples[j]);return;}
    const a=samples[i],b=samples[j],ds=b.station-a.station;
    const turn=Math.acos(Math.max(-1,Math.min(1,a.normal[0]*b.normal[0]+a.normal[2]*b.normal[2])));
    let score=Math.max(ds/maxSpan,turn/maxTurn),split=Math.floor((i+j)/2);
    for(let k=i+1;k<j;k++){
      const p=samples[k],t=(p.station-a.station)/ds;
      for(let side=0;side<2;side++){
        const q=mix(a.row[side],b.row[side],t),r=p.row[side];
        const error=Math.max(run(q,r)/plan,Math.abs(q[1]-r[1])/height);
        if(error>score){score=error;split=k}
      }
    }
    if(score>1){fit(i,split);fit(split,j)}else kept.push(b);
  }
  fit(0,samples.length-1);
  return kept;
}

// A solid continuous riding ribbon and the concrete edge faces share
// the very same stations. Separate decorative skirts never enter physics.
export function southBankBikeObjects(bayRows,existing){
  const samples=southBikeAlignment(southBikeJunction(bayRows));
  const packed=packBikeSamples(samples),rows=packed.map(s=>s.row);
  const result=[terrainPatch(southBikePrefix+'0','Sweetwater · south riverbank bike trail',rows,
    '#bbb9ac','terrain-grid','firm')];
  for(const [side,index] of [['river',0],['inland',1]]){
    // Only the elevated inlet approach needs a visible underside.
    const strip=packed.filter(s=>s.point[0]<360).map(s=>s.row).map(row=>{const [x,y,z]=row[index];return [[x,y-.04,z],[x,y-.34,z]]});
    const edge=terrainPatch('south-bay-coast-cycle-south-fascia-'+side,'South bank cycleway · concrete edge',
      strip,'#9c978b','terrain-grid','firm');
    edge.solid=false;
    result.push(edge);
  }
  const bed=landSurvey(existing.filter(o=>['grass','sand','dirt'].includes(o.terrain?.surface)));
  // Leave the inlet and the western undercrossing on a short deck.
  // At the dry bank the trail rests on its own low, narrow gravel bench.
  // Its inner toe never intrudes into the 20 m navigation fairway.
  const bank=packBikeSamples(samples.filter(s=>s.point[0]>=356),{plan:.13,height:.025,maxSpan:14,maxTurn:.16});
  const bench=bank.map(({row,normal})=>{
    return [-1,1].flatMap((sign,i)=>{
      const p=row[i],h=p[1]-.095;
      let reach=2.4;
      if(channelFoot(p[0],p[2]).distance<25)reach=1.2;
      const x=p[0]+sign*normal[0]*reach,z=p[2]+sign*normal[2]*reach;
      const floor=Math.min(h-.10,(bed(x,z)??-3)-.08);
      const toe=[x,floor,z],crest=[p[0]+sign*normal[0]*.16,h,p[2]+sign*normal[2]*.16];
      return sign<0?[toe,crest]:[crest,toe];
    });
  });
  // A level continuation socket, with a short gentle terrain runout
  // instead of leaving a drop at the eastern end of this local segment.
  if(bench.length){
    const last=bank.at(-1),r=bench.at(-1),axis=[last.normal[2],0,-last.normal[0]];
    for(const step of [1.5,4]){
      bench.push(r.map((p,i)=>{
        const x=p[0]+axis[0]*step,z=p[2]+axis[2]*step;
        return [x,step===4?Math.min(p[1],(bed(x,z)??p[1])-.05):p[1],z];
      }));
    }
    result.push(terrainPatch('south-bay-coast-cycle-south-bank','South bank cycleway · graded gravel bench',
      bench,'#a49b80','terrain-grid','dirt'));
  }
  // Sparse structural supports under the dry-side inlet approach, not
  // at every sample. Leave the existing freeway and rail bents alone.
  for(const s of [12,28,44,60]){
    const p=samples.reduce((a,b)=>Math.abs(a.station-s)<Math.abs(b.station-s)?a:b);
    const [x,y,z]=p.point,base=Math.min(y-.5,(bed(x,z)??-4)-.12);
    if(y-base<.8)continue;
    const yaw=Math.atan2(-p.normal[0],p.normal[2])*180/Math.PI;
    result.push({id:'south-bay-coast-cycle-south-bent-'+s,name:'South bank cycleway · pier',
      piece:'bridge-support',position:[x,base,z],size:[1.0,y-.36-base,2.6],yaw,
      color:'#9a988d',solid:true,locked:false,parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid:true}]});
  }
  return result;
}
