// Rounded game alignment. The V52 road/ground profile supplies the rolling
// grades. Seat both ends and the 9th Street outlet on the installed room.
// Street sequence and approaches adapted from SanGIS via San Diego County.
import { delaware, delawareAccess } from "./channelizedAccess.ts";
import { northExits, throatStations } from "./lotExit.ts";
import { saturnQueue } from "./saturnApproach.ts";
import { palmSection } from "./streetSection.ts";
import { avenueGrade, avenueLanes, samplePalm } from "../../world/palmAvenue.ts";
type Point=number[];
type Mesh=Point[][];
const round=(n:number)=>Math.round(n*10000)/10000;
const ease=(x:number,a:number,b:number)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};
const start=4215.635, seam=6515.635;
const controls=[
  [start,6.197,14591.754],[4255,6.35,14606.2],[4276,6.3,14612.6],[4317,6.04,14622.6],
  [4375,5.38,14633],[4432,4.51,14640.3],[4496,3.76,14645.6],[4548,3.60,14646.7],
  [4600,3.78,14648.3],[4663,4.39,14650.1],[4715,5.12,14650.7],[4778,6.15,14650.3],
  [4825,6.53,14650.8],[4895,5.8,14652],[4945,5.31,14652.2],[5010,5.81,14652.3],
  [5075,6.47,14652.5],[5126,6.98,14652.8],[5176,7.54,14653],[5240,7.86,14653.1],
  [5295,7.5,14653.7],[5358,6.55,14655.3],[5416,5.03,14657.8],[5473,3.51,14658.9],
  [5536,2.62,14659.2],[5596,2.67,14659.4],[5656,2.84,14659.7],[5716,3.34,14660.2],
  [5776,4.48,14660.6],[5836,5.4,14660.9],[5896,5.49,14661],[5937,5.45,14661],
  [6016,5.29,14661.3],[6076,5.2,14661.7],[6135,5.06,14662],[6171,4.69,14662.2],
  [6216,3.99,14662.4],[6256,3.72,14662.5],[6316,3.1,14662.7],[6372,2.4,14662.9],
  [6436,2.06,14663.3],[6478,1.99,14664.2],[6506,2.05,14664.75],[seam,2.09,14664.8],
];
// Cubic Hermite with slope sign guards keeps the crest between observations.
function curve(x:number,k:number) {
  const i=Math.max(1,controls.findIndex(p=>p[0]>=x)), a=controls[i-1], b=controls[i];
  const span=b[0]-a[0],t=(x-a[0])/span;
  const slope=(j:number)=>(controls[j][k]-controls[j-1][k])/(controls[j][0]-controls[j-1][0]);
  function tangent(j:number) {
    if(j===0 || j===controls.length-1) return slope(i);
    const p=slope(j),q=slope(j+1);
    return p*q<=0 ? 0 : 2*p*q/(p+q);
  }
  return a[k]+(b[k]-a[k])*t*t*(3-2*t)+span*t*(1-t)*((1-t)*tangent(i-1)-t*tangent(i));
}
// N/S are the lengths of the first connected blocks. A missing side stays
// closed. A level-separated crossing in the wetland gets no turn pocket.
const streets:[string,number,number,number,number][]=[
  ["Delaware",delaware.x,delaware.north,0,delaware.half],["8th",4432,30,0,5],["9th",4548,68,68,9],
  ["Emory",4663,32,32,5],["10th",4778,35,36,5],["11th",4895,51,64,7],
  ["Florida",5010,32,34,5],["12th",5126,36,35,5],["Florence",5240,35,35,5],
  ["13th",5358,56,72,7],["Georgia",5473,0,38,5],["16th",5937,0,58,7],
  ["Thermal",6171,0,60,7],["18th",6372,0,37,5],["Saturn",6506,51,47,9],
];
const surface=(row:Point,z:number)=>[row[0],row[1]-Math.abs(z-row[2])*row[7],z];
// Keep the three westbound lanes and cycle buffer together through the
// Saturn approach. Only the pavement outside the bike lane changes width.
export const westShift=(x:number)=>3.6*ease(x,6400,6500);
export const westHalfWidth=palmSection.half;
export const westBayWidth=palmSection.side(-1).depth;
// Game design at the 16th Street T. Through lanes and the bike stripe
// keep their alignment. The right pocket ends inside the open south arm.
export const palmTurn={start:5811.0526, full:5858.6316, lip:5930, end:5944};
export function eastTurnWidth(x:number) {
  const {start,full,lip,end}=palmTurn;
  return palmSection.laneWidth*ease(x,start,full)*(1-ease(x,lip,end));
}
function curbSpace(x:number) {
  // Travel toward decreasing x. Hold full width past 16th for both stops,
  // narrow to half, then keep the long section approaching 13th clear.
  // Extend past 9th just far enough for its far-side bus and loading bays.
  return westBayWidth*(ease(x,4449,4471)-ease(x,5365,5387)
    +.5*(ease(x,5704,5727)+ease(x,5835,5858)));
}
function quad(mesh:Mesh,a:Point,b:Point,c:Point,d:Point) {
  for(const [p,q,r] of [[a,b,c],[a,c,d]]) {
    const normal=(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]);
    if(Math.abs(normal)>.0001) mesh.push(normal>0?[p,q,r]:[p,r,q]);
  }
}
export function buildPalmWest(first:Point) {
  const junctions=streets.map(([name,x,north,south,half])=>({
    name,x,y:curve(x,1),z:curve(x,2),north,south,half,
    ...(name==="Delaware"?{rightOnly:true}:{}),
  }));
  // Sample exactly at every side street lip. Match the same two diagonals
  // on the visual surface and in the native 10 m collision pages.
  const stops=new Set([start,seam,4268,4276,4284,4292,4300,4308,4317,6486,6497,6515]);
  for(const {x,half} of junctions) for(const u of [x-half,x+half]) stops.add(u);
  const sections:Point[]=[];
  let last=start;
  for(const end of [...stops].sort((a,b)=>a-b)) {
    const count=Math.max(1,Math.ceil((end-last)/12));
    for(let j=1;j<=count;j++) {
      const x=round(last+(end-last)*j/count), c=curve(x,2);
      const width=westHalfWidth+1.422*ease(x,4300,start);
      const taper=ease(x,6420,6497), pad=ease(x,6486,6497);
      const n=c-width-Math.max(5.7*taper+6.113*pad,westShift(x)+curbSpace(x));
      const s=c+width+2.987*pad+eastTurnWidth(x);
      const fall=(.011-.00267*ease(x,4290,start))*(1-ease(x,6440,6497));
      const median=palmSection.median/2-2.9*taper;
      sections.push(x===seam ? first : [x,curve(x,1),c,n,s,c-median,c+median-.05*taper,fall]);
    }
    last=end;
  }
  const at=(x:number)=>samplePalm(sections,x);
  const cut=[[start,seam,14555.387,14715.387],[seam,6525.635,14605.387,14715.387]];
  const armCuts:Point[]=[], deck:Mesh=[],soil:Mesh=[];
  const lower=([x,y,z]:Point,d:number,dx=0,dz=0)=>[x+dx,y-d,z+dz];
  function link(a:Point,b:Point,c:Point,d:Point) {
    quad(deck,a,b,c,d);
    quad(soil,...[a,b,c,d].map(p=>lower(p,.62)) as [Point,Point,Point,Point]);
  }
  for(const junction of junctions) {
    const {x,y,z,half,north,south,name}=junction;
    for(const dir of [-1,1]) {
      const length=dir<0?north:south;
      if(!length) continue;
      const tie=name==="9th" && dir>0, end=tie?14715.387:z+dir*length;
      const edge=dir<0?3:4;
      const lip=sections.filter(p=>Math.abs(p[0]-x)<=half).map(p=>surface(p,p[edge]));
      const distance=Math.abs(end-z);
      if(name==="Delaware") {
        const {rows,guides}=delawareAccess(sections);
        const approachGuides=guides((side,s)=>{
          const row=at(x+side*(half+s));
          // Swing wider around the acute return, then settle into the
          // middle of the marked shoulder before merging westbound.
          const swing=side<0?.725*(1-ease(s,6,20)):0;
          return surface(row,row[3]+palmSection.shoulder/2+swing);
        });
        Object.assign(junction,{approachGuides});
        for(let j=1;j<rows.length;j++) {
          const a=rows[j-1],b=rows[j];
          for(let i=1;i<a.length;i++)link(a[i-1],a[i],b[i],b[i-1]);
          for(const d of [-1,1]) {
            const k=d<0?0:a.length-1;
            quad(soil,lower(a[k],.09),lower(b[k],.09),lower(b[k],.38,d*4),lower(a[k],.38,d*4));
          }
        }
        armCuts.push([x-half-2,x+half+2,end-1,z+1,y-1.25]);
        continue;
      }
      const across=(k:number,t:number)=>{
        const p=lip[k], dx=(p[0]-x)/half;
        // Keep the Palm crosswalk endpoints. Saturn widens beyond the
        // crossing to carry the six visible lanes instead of pinching to 16 m.
        const reach=name==="Saturn"?saturnQueue.lipHalf:half>6?half-1:half-.65;
        const outlet=tie ? [4548.34+9.352*dx,3.74-Math.abs(dx)*(dx<0?.32:.11),end] :
          [x+dx*reach,y-.14-.009*distance-.075*Math.abs(dx),end];
        return p.map((v,j)=>v+(outlet[j]-v)*t);
      };
      const steps=Math.ceil((distance-14)/15);
      for(let j=0;j<steps;j++) {
        const row=(k:number)=>across(k,j/steps),next=(k:number)=>across(k,(j+1)/steps);
        for(let i=1;i<lip.length;i++) link(row(i-1),row(i),next(i),next(i-1));
        for(const d of [-1,1]) {
          const i=d<0?0:lip.length-1,a=row(i),b=next(i);
          quad(soil,lower(a,.09),lower(b,.09),lower(b,.38,d*4),lower(a,.38,d*4));
        }
      }
      armCuts.push([x-half-2,x+half+2,Math.min(z,end)-1,Math.max(z,end)+1,y-1.25]);
    }
  }
  // The beach lane leaves the inside of westbound Palm, crossing the
  // eastbound lanes. Widen the south edge first, then open the grass gore.
  const beach:Point[]=[];
  for(const [x,center,h] of [[4199,14649,6.08],[4216,14648,6.12],[4234,14646,6.16],
      [4252,14642.5,6.19],[4268,14638.6,6.18],[4276,14636.5,6.14],
      [4284,14634.5,6.12],[4292,14632,6.08],[4300,14630,6.04],[4308,14627,6.02],[4317,14622.6,6.04]]) {
    const s=at(Math.max(start,x)),lip=surface(s,s[4]);
    const n=x>=4276?lip:[x,h-.04,center-3.3];
    const outer=x===4317?lip:[x,h-.04,x<4276?center+3.3:Math.max(center+3.3,n[2]+(4317-x)*.17)];
    beach.push([x,n[1],n[2],outer[1],outer[2]]);
  }
  for(let j=1;j<beach.length;j++) {
    const pts=([x,y,n,h,s]:Point)=>[[x,y,n],[x,h,s]];
    const [a,b]=pts(beach[j-1]),[d,c]=pts(beach[j]);
    link(a,b,c,d);
    quad(soil,lower(b,.11),lower(c,.11),lower(c,.4,0,8),lower(b,.4,0,8));
    if(a[0]<4276) quad(soil,lower(a,.11),lower(d,.11),lower(d,.4,0,-8),lower(a,.4,0,-8));
  }
  armCuts.push([4195,4317,14625,14655,5.41]);
  // Carry the second eastbound lane between the two sets of Saturn stripes.
  // Fit the shift inside the signal opening, then follow the same lane as
  // it becomes the outer Palm lane at the I-5 split.
  const saturn=junctions.find(j=>j.name==="Saturn")!;
  const stop=saturn.x-saturn.half-5.5, exit=saturn.x+saturn.half+9;
  const target=avenueLanes(exit).eb[1].center;
  function eastGuide(x:number,center=first[2]) {
    if(x>=exit)return avenueLanes(x).eb[1].center;
    const from=center+8.55;
    return from+(target-from)*ease(x,stop,exit);
  }
  function guide(east:boolean) {
    const path:Point[]=[];
    for(const s of sections) if(s[0]>=4250) {
      const x=s[0];
      path.push(surface(s,east?eastGuide(x,s[2]):s[2]-8.6-westShift(x)));
    }
    for(let x=6520;x<=7110;x+=5) {
      const z=east?eastGuide(x):samplePalm(
        [[6520,14652.6],[6560,14652.6],[6610,14653.6],[6660,14654.6],[6935,14654.4],[6970,14656],[7035,14655.5],[7110,14655.5]],x)[1];
      path.push([x,avenueGrade(x,z),z]);
    }
    return east ? path : path.reverse();
  }
  const east=guide(true),west=guide(false);
  const strand=west.filter(p=>p[0]<4450);
  const turn:Point[]=[];
  for(const [x,z] of [[4410,14632.8],[4380,14629],[4350,14625.6],[4330,14623.3],[4323,14623.1],[4317,14623.4],[4312,14624.1],
      [4308,14625],[4300,14628],[4292,14631],[4284,14634],[4276,14636.5],
      [4268,14638.6],[4252,14642.5],[4234,14646],[4216,14648],[4205,14648.7]]) {
    const s=at(Math.max(start,x));
    const [,h,n,b,e]=samplePalm(beach,Math.min(x,4317));
    turn.push(x>=start && z<=s[4]?surface(s,z):[x,h+(b-h)*(z-n)/(e-n),z]);
  }
  const routes={east,west,strand,beach:turn};
  // The public walk and the north edge of Palm share every tangent
  // vertex. Splitting the whole profile would perturb the opposite curb,
  // turn guides and median. Only subdivide the north triangle.
  const stations=new Set(sections.map(row=>row[0]));
  const curb=sections.map(r=>{
    const [x,y,c,n,,,,fall]=r.map(round);
    return [x,round(y-(c-n)*fall),n];
  });
  const northSplits=northExits.flatMap(throatStations).filter(x=>!stations.has(x))
    .sort((a,b)=>a-b).map(x=>samplePalm(curb,x));
  return JSON.parse(JSON.stringify({junctions,sections,northSplits,cut,armCuts,deck,soil,beach,routes},
    (_,v)=>typeof v==="number"?round(v):v));
}
