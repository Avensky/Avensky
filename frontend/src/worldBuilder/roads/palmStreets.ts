// 1:1 working alignment in the installed coastal frame. Z increases south.
// Each cross street owns its complete intersection and joins its neighbors
// at flat lips. Vertical and horizontal pavement never stack at a stop line.
import { elevation } from "../../world/palmNorthGarden.ts";
import { samplePalm } from "../../world/palmAvenue.ts";

import rise from "./ibRoadRise.json" with {type:"json"};
import trace from "./palmGridTrace.json" with {type:"json"};
import { coastHeight } from "../../world/regionalRelief.ts";
import { centerFactor, coronadoCenter, turnsAt, type CenterLane, type TurnSite } from "./centerTurnLane.ts";
import { saturnLanes, saturnQueue, saturnSouth, saturnStop, saturnThroat } from "./saturnApproach.ts";
import { ease } from "./exitApproach.ts";
import { northExits, northLanding } from "./lotExit.ts";
import { gridCrossings, southAxis } from "./palmGridLinks.ts";

type Row = number[]; // station, transverse center, crown height, half-width, fall
type Approach = { name:string; x:number; y:number; z:number; half:number; north:number; south:number };
type Street = {
  name:string; lanes:number; rows:Row[];
  // [station, half opening, negative side, positive side, signal]
  openings:Row[];
  centerLane?:CenterLane;
  queue?:typeof saturnQueue;
  roundWalkAt?:number;
};
const round=(n:number)=>Math.round(n*10000)/10000;
const point=(s:number,c:number,y:number,w:number,fall=.013)=>[s,c,y,w,fall];

// Shape preserving cubic grades and tangents. A plateau on either side of
// a junction forces zero grade there. Each original control is retained.
export function gradeStreet(controls:Row[],spacing=12) {
  if(controls.length<2 || !(spacing>0) || !Number.isFinite(spacing)) throw Error("Street requires two stations and a finite step");
  for(const [i,p] of controls.entries()) {
    if(p.length!==5 || !p.every(Number.isFinite) || (i && p[0]<=controls[i-1][0]) ||
      p[3]<3 || p[4]<0 || p[4]>.04) throw Error("Invalid street section");
  }
  const rows=[controls[0]];
  for(let i=1;i<controls.length;i++) {
    const a=controls[i-1],b=controls[i],length=b[0]-a[0],count=Math.ceil(length/spacing);
    const slope=(j:number,k:number)=>(controls[j][k]-controls[j-1][k])/(controls[j][0]-controls[j-1][0]);
    const tangent=(j:number,k:number)=>{
      if(!j || j===controls.length-1) return slope(i,k);
      const l=slope(j,k),r=slope(j+1,k);
      return l*r<=0?0:2*l*r/(l+r);
    };
    for(let j=1;j<count;j++) {
      const t=j/count;
      rows.push(a.map((v,k)=>k===0?v+length*t :
        v+(b[k]-v)*t*t*(3-2*t)+length*t*(1-t)*((1-t)*tangent(i-1,k)-t*tangent(i,k))));
    }
    rows.push(b);
  }
  return rows;
}

export function buildPalmStreets(west:{junctions:Approach[];sections:Row[];deck:Row[][]}) {
  const roads:Street[]=[],links:Street[]=[];
  // The installed 9th Street corridor is kept intact between these two
  // surveyed cell boundaries. Reopen just the two junctions on its east.
  const cut=[
    [4535.635,4565.635,14795.387,14835.387],
    [4515.635,4565.635,15435.387,15475.387],
  ];
  function street(target:Street[],name:string,lanes:number,controls:Row[],openings:Row[]=[]) {
    const r:Street={name,lanes,rows:gradeStreet(controls),openings};
    target.push(r);
    return r;
  }
  // Read the actual triangles at each lip, so changing an upstream crown
  // or width cannot silently leave a step where the approach was extended.
  function lip(name:string,d=1) {
    const j=west.junctions.find(c=>c.name===name)!;
    const z=j.z+d*(d>0?j.south:j.north);
    const vertices=west.deck.flat().filter(p=>Math.abs(p[2]-z)<.001 && Math.abs(p[0]-j.x)<=j.half+1);
    const c=vertices.find(p=>p[0]===j.x),edge=vertices.find(p=>p[0]<j.x);
    // Short local arms have one flat edge with no centre vertex.
    if(!c && edge) {
      const other=vertices.find(p=>p[0]>j.x);
      if(other && Math.abs(other[1]-edge[1])<.001 && Math.abs(other[0]+edge[0]-2*j.x)<.001)
        return point(z,j.x,edge[1],j.x-edge[0],0);
    }
    if(!c || !edge) throw Error("Missing Palm lip for "+name);
    const w=j.x-edge[0];
    return point(z,c[0],c[1],w,(c[1]-edge[1])/w);
  }
  // [X, Z, elevation, street half width, cross street half width].
  // The native 9th Street apron pins the vertical reference. Use the
  // measured rise from that apron, independent of the local water plane.
  const ninth=[4546.55,15462.2,3.09,6.65,6.35];
  const crossings=gridCrossings();
  const saturnSite=crossings.find(c=>c.name==="Saturn");
  if(!saturnSite?.south) throw Error("Missing Saturn / Coronado junction");
  const [saturnX,saturnZ]=saturnSite.south;
  const [donaxX,donaxZ]=saturnSite.donax;
  const donax=[
    [4546.8,14815.387,4.36,6.8,5.2],[4894,14817,5.62,6,5.2],
    [5354,14820,6.21,6,5.2],[5932,14848,5.26,6,5.2],
    [6152,14850,4.96,6.3,5.2],[donaxX,donaxZ,ninth[2]+rise.saturn[0][1],8.2,5.2],
  ];
  // Keep one flat, shared landing per crossing. Using the displacement of
  // a Palm approach here would carry that displacement into the next road.
  const junctions=new Map<string,Row>();
  const sourceAxis=southAxis.slice().reverse();
  const widths=[[ninth[0],ninth[4]],[4712,7.25],[4893.83,7.25],[5355.05,7.4],
    [5520,8.7],[5736,10.5],[saturnX,10.5]];
  for(const {name,south} of crossings) {
    if(!south) continue;
    if(name==="9th") {junctions.set(name,ninth);continue;}
    const [x,z]=south;
    const tie=rise.boulevard.find(([s])=>Math.abs(s-x)<.4);
    if(!tie) throw Error("Missing IB grade tie at "+name);
    const half=name==="Saturn"?8.2:name==="Thermal"?6.3:["11th","13th"].includes(name)?6:5;
    junctions.set(name,[x,z,ninth[2]+tie[1],half,samplePalm(widths,x)[1]]);
  }
  const ib=["9th","11th","13th","Thermal","Saturn"].map(name=>junctions.get(name)!);
  const pad=([x,z,y,w,h]:Row)=>[point(x-w,z,y,h,0),point(x+w,z,y,h,0)];
  const end=([x,z,y,w,h]:Row,d:number)=>point(z+d*h,x,y,w,0);
  const plaza=[6514,14466,1.97,10.5,6.4];
  // Saturn carries a center turning lane south of Donax. The divided
  // boulevard north of Palm loses a lane and then narrows past the plaza.
  const carol=[6443,14388,1.88,5,4.5], westSaturn=[6515,14406,1.93,8.3,4.5];
  const dorisSaturn=[6511,14519,1.87,10.5,4];
  const opening=(j:Row,side:number)=>[j[1],j[4],+(side<0),+(side>0),0];
  const north=street(roads,"Saturn",4,[
    point(trace.saturnNorth[0][1],6517,1.61,5.3),point(14262,6517,1.61,5.3),
    point(14299,6516,1.63,5.35),point(14343,6516,1.75,5.55),
    point(14392,6515,1.88,7.6),end(westSaturn,-1),end(westSaturn,1),point(14434,6514,1.96,9.65),
    end(plaza,-1),end(plaza,1),end(dorisSaturn,-1),end(dorisSaturn,1),
    point(14568,6506,1.53,10.1),lip("Saturn",-1),
  ],[opening(westSaturn,-1),[plaza[1],plaza[4],0,1,1],opening(dorisSaturn,-1)]);
  north.queue=saturnQueue;
  // Transition from the installed Palm bridge throat to the measured
  // Donax node. South of Donax, follow the surveyed axis and hill.
  const saturnAxis=trace.saturn.map(([x,z])=>[z,x]);
  const southRows=rise.saturn.filter(([z])=>z>donaxZ+18 && z<saturnZ-58)
    .map(([z,dy])=>point(z,samplePalm(saturnAxis,z)[1],ninth[2]+dy,8.4));
  const saturn=street(roads,"Saturn",3,[
    lip("Saturn"),point(saturnSouth.full,6510,1.71,10.4),
    point(saturnSouth.start,6542,2.43,9.9),point(14830,6566,2.68,9.1),
    end(donax[5],-1),end(donax[5],1),...southRows,
    point(saturnZ-27,saturnX,ib[4][2],8.2,0),end(ib[4],-1),
  ],[[donaxZ,donax[5][4],1,0,0]]);
  saturn.queue=saturnSouth;
  street(links,"Southland Plaza",2,[
    point(plaza[0]+plaza[3],plaza[1],plaza[2],plaza[4],0),
    point(6570,14466,2.16,6),point(6629,14467,2.33,5.7),
    // Estimated, level 20 m return at the back of the plaza.
    point(6650,14467,2.38,5.7),point(6670,14467,2.41,10,0),point(6690,14467,2.41,10,0),
  ]);
  const thermal=street(roads,"Thermal",2,[lip("Thermal"),point(14769,6166,4.36,6),end(donax[4],-1)]);
  street(roads,"16th",2,[lip("16th"),point(14765,5934,4.91,6),end(donax[3],-1)]);
  const cypress13=[5356,14301,3.01,5.5,4.5],calla13=[5358,14477,4.87,6,4.5];
  street(roads,"13th",2,[point(trace.street13North[0][1],5356,2.65,5.3),
    end(cypress13,-1),end(cypress13,1),point(14345,5356,3.12,5.6),
    end(calla13,-1),end(calla13,1),point(14563,5358,5.83,6),lip("13th",-1)],
    [opening(cypress13,-1),opening(calla13,-1)]);
  street(roads,"13th",2,[lip("13th"),point(14757,5357,5.84,6),end(donax[2],-1)]);
  street(roads,"11th",2,[lip("11th"),point(14749,4895,5.17,6),end(donax[1],-1)]);
  for(const [name,i,k] of [["Thermal",4,3],["13th",2,2],["11th",1,1]] as const) {
    const [x,,y,w]=donax[i], [u,,v]=ib[k];
    street(roads,name,2,[end(donax[i],1),point(14994,x-2,y+.46,w),
      point(15133,(x+u)*.5,y+.75,w),point(15285,u,v-.48,w),end(ib[k],-1)]);
  }
  street(roads,"9th",2,[point(14795.387,4546.88,4.27,6.83,.017),end(donax[0],-1)]);
  street(roads,"9th",2,[end(donax[0],1),point(14835.387,4546.68,4.47,6.7,.015)]);
  street(roads,"9th",2,[point(15435.387,4546.56,3.39,6.6,.023),end(ib[0],-1)]);
  const donaxRoad=street(links,"Donax",2,[
    ...pad(donax[0]),point(4690,14816,5.06,5.2),...pad(donax[1]),
    point(5148,14818,6.51,5.2),...pad(donax[2]),point(5520,14821,4.42,5.2),
    point(5674,14823,3.45,5.2),point(5785,14827,4.46,5.2),point(5863,14846,5.11,5.2),
    ...pad(donax[3]),...pad(donax[4]),point(6370,14851,4.05,5.2),
    point(donaxX-26,donaxZ,donax[5][2],5.2,0),pad(donax[5])[0],
  ],donax.slice(0,-1).map(([x,,,w],i)=>[x,w,1,+(i!==3),+(i===2)]));
  const landingRows=[...junctions.values()];
  const signals=new Set(["9th","13th","Thermal","Saturn"].map(name=>junctions.get(name)![0]));
  const stations=landingRows.flatMap(pad);
  // Keep an entire vehicle on the Saturn stop apron before the crosswalk.
  const stopX=saturnX-ib[4][3]-7.5;
  stations.push(point(stopX-4,saturnZ,ib[4][2],10.5,0));
  for(const [x,dy] of rise.boulevard) {
    if(x>=stopX-18 || landingRows.some(([s,,,w])=>Math.abs(s-x)<w+12))continue;
    stations.push(point(x,samplePalm(sourceAxis,x)[1],ninth[2]+dy,samplePalm(widths,x)[1]));
  }
  const boulevard=street(links,"Imperial Beach / Coronado",4,[
    // Ease out of the surveyed west seam. The level apron holds the BRZ at rest.
    point(4515.635,15462.16,2.86,5.82,.021),
    point(4520,15462.17,2.93,5.94,0),point(4529,15462.19,2.93,6.16,0),
    ...stations.sort((a,b)=>a[0]-b[0]),
  ],landingRows.map(([x,,,w])=>[x,w,1,0,+signals.has(x)]));

  // End one intersection half-width short of the Exit 4 southbound
  // terminal. Neither the ramp nor the grade-separated I-5 crossing is a
  // continuation of this surface. Follow the mapped centerline directly.
  // Ease only the grade from the level junction into the coastal relief.
  const endX=trace.exitCoronadoSB.at(-1)![0]-10;
  const source=trace.coronadoWest.slice().reverse();
  const start=boulevard.rows.at(-1)!;
  const controls=[start];
  const gradeBlend=(x:number)=>{
    const u=Math.min(1,(x-start[0])/470);
    return u*u*(3-2*u);
  };
  for(let x=start[0]+58;x<endX-32;x+=58) {
    const t=gradeBlend(x), z=samplePalm(source,x)[1];
    controls.push(point(x,z,start[2]+t*(coastHeight(x,z)-start[2]),10.5));
  }
  const terminal=samplePalm(source,endX)[1], height=coastHeight(endX,terminal);
  controls.push(point(endX-25,terminal,height,10.5,0),point(endX,terminal,height,10.5,0));
  boulevard.rows.push(...gradeStreet(controls).slice(1));

  // Reuse the hand-fitted intersections above as fixed controls. Add
  // remaining blocks from their actual Palm lips, adjusting source offsets
  // locally. Junctions own both surfaces up to the edge of each curb.
  function insert(street:Street,x:number,through:boolean) {
    const [,z,y,across]=samplePalm(street.rows,x);
    const half=5;
    if(street.openings.some(([s,w])=>Math.abs(s-x)<w+half+12))
      throw Error("Street too close to another junction on "+street.name);
    const j=[x,z,y,half,across];
    const before=street.rows.filter(r=>r[0]<x-half-7);
    const after=street.rows.filter(r=>r[0]>x+half+7);
    const [left,right]=pad(j);
    const apron=gradeStreet([before.at(-1)!,left,right,after[0]]);
    street.rows=[...before,...apron.slice(1,-1),...after];
    street.openings.push([x,half,1,+through,0]);
    street.openings.sort((a,b)=>a[0]-b[0]);
    return j;
  }
  for(const {name,palm,donax:middle,south} of crossings) {
    if(roads.some(r=>r.name===name)) continue;
    const first=lip(name);
    const fit=(p:number[])=>round(first[1]+p[0]-palm[0]);
    const mid=insert(donaxRoad,fit(middle),!!south);
    street(roads,name,2,[first,end(mid,-1)]);
    if(!south) continue;
    const last=junctions.get(name)!;
    const a=end(mid,1), b=end(last,-1);
    street(roads,name,2,[a,point((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,5),b]);
  }
  // Two separate curb mouths at each junction. A staggered signal
  // must not create one broad void in both sidewalks.
  const band=coronadoCenter();
  boulevard.centerLane=band;
  function access(site:TurnSite) {
    const {x,z,north,northHalf,southHalf,name,signal}=site;
    const [,,h,w]=samplePalm(boulevard.rows,x);
    const lips=[...new Set([north-northHalf,north+northHalf,x-southHalf,x+southHalf])].sort((a,b)=>a-b);
    const before=boulevard.rows.filter(r=>r[0]<lips[0]-9);
    const after=boulevard.rows.filter(r=>r[0]>lips.at(-1)!+9);
    const apron=gradeStreet([before.at(-1)!,...lips.map(k=>point(k,z,h,w,0)),after[0]]);
    boulevard.rows=[...before,...apron.slice(1,-1),...after];
    boulevard.openings.push([north,northHalf,1,0,0],[x,southHalf,0,1,0]);
    const entry=point(z-w,north,h,northHalf,0);
    // Match the short side-street grade to a level vehicle-length
    // landing for the next block. Preserve both sides of the seam.
    const [endZ,endX,level]=signal?[15524.38,6978.49,h-.17]:[15521.73,7253.31,h-.13];
    const side=street(roads,name,2,[
      point(z+w,x,h,southHalf,0),point(z+w+9,x,h,southHalf,0),
      point(endZ-15,endX,level,southHalf,0),point(endZ-3,endX,level,southHalf,0),
      point(endZ,endX,level,southHalf,.002),
    ]);
    // Project the curved north access onto constant-Z sections.
    const curve=Array.from({length:8},(_,i)=>{
      const a=(8-i)*Math.PI/24;
      return point(z-w-10-17*Math.sin(a),north-17*(1-Math.cos(a)),h,northHalf/Math.cos(a),.002);
    });
    const approach=street(roads,name+" access",2,signal?[...curve,point(z-w-10,north,h,northHalf,0),entry]:
      [point(z-w-33,north,h-.07,4.25),point(z-w-9,north,h,4.25,0),entry]);
    // Only the remote ends of these two branches terminate in open land.
    side.roundWalkAt=endZ;
    approach.roundWalkAt=approach.rows[0][0];
    return side;
  }
  const [greenBay,nestor]=band.sites.map(access);
  // Keep each surveyed north street on the north carriageway. Preserve
  // their topology even where the fitted Saturn junction shortens Doris.
  // Centerline offsets, grades, turn rights and widths are gameplay fits.
  const cypressF=[5245,14299,3.26,5,4.5],callaF=[5243,14478,5.86,5,4.5];
  street(roads,"Florence",2,[point(trace.florenceNorth[0][1],5247,2.92,5),
    end(cypressF,-1),end(cypressF,1),end(callaF,-1),end(callaF,1),lip("Florence",-1)],
    [opening(cypressF,1),opening(callaF,1)]);
  for(const [name,a,b] of [["Cypress",cypressF,cypress13],["Calla",callaF,calla13],
      ["Carol",carol,westSaturn]] as const) {
    street(links,name,2,[pad(a)[1],pad(b)[0]]);
  }
  const doris:Row[]=[];
  for(const exit of northExits) {
    const landing=northLanding(west.sections,exit);
    const [z,x,y,w]=landing;
    const approach=point(z-13,x,y,w,0);
    if(exit.name==="Thermal") {
      const axis=trace.thermalNorth.map(([x,z])=>[z,x]);
      const section=(s:number,h:number)=>point(s,samplePalm(axis,s)[1]-1.21,h,w);
      street(roads,exit.name,2,[section(axis[0][0],1.73),section(14352,1.83),
        end(carol,-1),end(carol,1),section(14428,1.91),section(14470,1.98),
        section(14506,2.04),section(14547,2.04),approach,landing],[opening(carol,1)]);
    } else if(exit.name==="15th" || exit.name==="16th") {
      const traceLine=exit.name==="15th"?trace.street15North:trace.street16North;
      street(roads,exit.name,2,[point(traceLine[0][1],x,y-.04,w),approach,landing]);
    } else {
      const top=[x,14518,2.1-(x-6420)*.003,w,4];
      doris.push(top);
      street(roads,exit.name,2,[end(top,1),approach,landing]);
    }
  }
  street(links,"Doris",2,[...doris.flatMap(pad),pad(dorisSaturn)[0]],
    doris.map(([x,,,w])=>[x,w,0,1,0]));

  // The terminal avenue supplies the Exit 4 ramp lip.
  links.push(...links.splice(links.indexOf(boulevard),1));

  // Begin on the inside westbound lane, cross the broken yellow at
  // the pocket entrance and finish in the southbound receiving lane.
  function leftTurn(site:TurnSite,side:Street) {
    const {z}=site,{to}=turnsAt(site);
    const [,center,h,w]=side.rows[0];
    // Stay on the graded centerline up to the curb opening. The
    // turn reaches the south street perpendicular to its first row.
    const depth=side.rows[0][0]-z, target=center-w/2;
    const begin=Math.min(target+depth,site.x+site.southHalf);
    const guide:Row[]=[];
    for(let s=to+38;s>begin;s-=2) {
      const [,c,y,,fall]=samplePalm(boulevard.rows,s);
      const d=-band.width*ease(to-1,to+23,s);
      guide.push([s,y+fall*d,c+d]);
    }
    for(let k=0;k<=14;k++) {
      const a=k*Math.PI/28;
      guide.push([begin-(begin-target)*Math.sin(a),h,z+depth*(1-Math.cos(a))]);
    }
    for(let s=side.rows[0][0]+2;s<side.rows.at(-1)![0]-5;s+=2) {
      const [,c,y,width,fall]=samplePalm(side.rows,s);
      guide.push([c-width/2,y-width/2*fall,s]);
    }
    return guide;
  }

  // Derive the drive guides from the same stations as the pavement.
  // End short of the terminal seams so the car can settle under braking.
  const line=(r:Street,start:number,stop:number,offset:number | ((s:number)=>number))=>{
    const count=Math.ceil(Math.abs(stop-start)/9);
    return Array.from({length:count+1},(_,i)=>{
      const s=start+(stop-start)*i/count,[,c,h,,g]=samplePalm(r.rows,s);
      const d=typeof offset==="number"?offset:offset(s);
      return links.includes(r)?[s,h-Math.abs(d)*g,c+d]:[c+d,h-Math.abs(d)*g,s];
    });
  };
  const palm=(x:number,z:number)=>{
    const [,h,c,n,s,,,g]=samplePalm(west.sections,x);
    return [x,z<n || z>s?elevation(west.deck,x,z):h-Math.abs(z-c)*g,z];
  };
  // Enter the outer southbound lane from eastbound Palm, then merge
  // before Donax where Saturn returns to a two-way center turn lane.
  const entry=6506+saturnStop(saturnSouth)[5],radius=10;
  const approach=Array.from({length:10},(_,i)=>palm(entry-radius-81+9*i,14677.6));
  const turn=Array.from({length:12},(_,i)=>{
    const a=(i+1)*Math.PI/24;
    return palm(entry-radius+radius*Math.sin(a),14677.6+radius*(1-Math.cos(a)));
  });
  const saturnLip=saturn.rows.at(-1)![0];
  const northOffset=(z:number)=>{
    const half=samplePalm(north.rows,z)[3];
    return z<saturnQueue.start?2.55:saturnLanes(z,half,saturnQueue).centers[4];
  };
  const southOffset=(index:number)=>(z:number)=>{
    const {start,limit}=saturnSouth,base=index===5?-3.5:3.5;
    if(z>=limit) return base;
    const half=samplePalm(saturn.rows,z)[3];
    const lane=-saturnLanes(z,half,saturnSouth).centers[index];
    return lane+(base-lane)*ease(start,limit,z);
  };
  const routes={
    saturnSouth:[...approach,...turn,palm(entry,14701),...line(saturn,saturnSouth.lip,saturnLip-11.5,southOffset(5))],
    saturnNorth:[...line(saturn,saturnLip-12.5,saturnSouth.lip,southOffset(1)),
      ...Array.from({length:11},(_,i)=>{
        const z=14704-i*8;
        const q=z>saturnSouth.curb?saturnSouth:saturnQueue;
        const half=saturnThroat(q.dir>0?Math.min(z,q.curb):z,q);
        const offset=q.dir*saturnLanes(z,half,q).centers[q.dir>0?4:1];
        return palm(6506+offset,z);
      }),...line(north,saturnQueue.lip,14312,northOffset)],
    donaxEast:line(donaxRoad,4543,donaxX-14,1.75),
    coronadoEast:line(boulevard,4524,stopX,2.1),
    coronadoWest:line(boulevard,saturnX-1,4521,-2.1),
    coronadoApproach:line(boulevard,endX-11,4521,s=>{
      // Exit 4 lands in the curb lane. Move to the inside through lane
      // on the dashed section before reaching the Nestor pocket.
      const inner=2.1+(band.width-2.1)*centerFactor(band,s);
      return -inner-band.width*ease(7295,7340,s);
    }),
    greenBayLeft:leftTurn(band.sites[0],greenBay),
    nestorLeft:leftTurn(band.sites[1],nestor),
    thermal:line(thermal,14725,14841,-2),
  };
  return JSON.parse(JSON.stringify({roads,links,cut,routes},(_,v)=>typeof v==="number"?round(v):v));
}
