import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { pondGarden } from "./parkPond.ts";

type Section = { center: V3; a: number };
const first = 31, last = 34;
// In the radial terrain grid, columns 9 and 11 enclose the garden cut.
const near = 9, far = 11, pondZ = 23, gardenRadius = 9;

export function lakeOverlook(route: Section[], rows: V3[][]) {
  const a = route[32].center, b = route[33].center;
  const length = Math.hypot(b[0]-a[0],b[2]-a[2]);
  const s = (b[2]-a[2])/length, c = (a[0]-b[0])/length;
  const yaw = Math.atan2(s,c)*180/Math.PI, level = (a[1]+b[1])/2;
  const world = (x:number,y:number,z:number):V3 =>
    [(a[0]+b[0])/2+c*x+s*z, level+y, (a[2]+b[2])/2-s*x+c*z];
  for (let i=first-1;i<=last+1;i++) {
    const x = gardenRadius*(1-2*(i-first)/(last-first));
    // Match all four sides of the freestanding basin. The neighboring
    // terrain starts at the rim, so no underlying faces can plug the pond.
    for (const [j,z] of [[near,pondZ-gardenRadius],[near+1,pondZ],[far,pondZ+gardenRadius],[far+1,pondZ+13]]) {
      rows[i][j]=world(x,0,z);
    }
    rows[i][near-1]=world(x,0,9);
  }
  const plot = pondGarden("duck").map(o=>({...o, id:"aster-"+o.id,
    position:world(o.position[0],o.position[1],pondZ+o.position[2]),yaw:o.yaw+yaw}));
  const apronRows:V3[][] = [];
  for (let i=first-1;i<=last+1;i++) {
    const x = gardenRadius*(1-2*(i-first)/(last-first));
    // Feather the apron into the solid road shoulder at the road's grade.
    const edge = rows[i][7];
    apronRows.push([[edge[0],edge[1]+.24,edge[2]],world(x,.016,7),world(x,.016,9),world(x,.016,pondZ-gardenRadius)]);
  }
  const apron = terrainPatch("aster-overlook-gravel","Overlook · gravel pull-off",apronRows,"#9a927a","terrain-grid","dirt");
  const bay = colliderBox("aster-overlook","parking-bay",world(0,.019,7.4),[3.2,.02,5.8],"#eee7d4",yaw,false);
  bay.name="Lake Aster Overlook";
  bay.parts[0].position=[0,.5,.435];
  bay.parts[0].size=[.63,1,.022];
  return [apron,bay,...plot];
}

// Relative heights along the far shore: a narrow western spire, a saddle,
// then the higher main summit with a broken shoulder stretching east.
const crestProfile = [
  [0,0],[.09,.18],[.15,.14],[.22,.56],[.255,.23],[.31,.28],[.36,.91],
  [.392,.50],[.414,.57],[.47,.21],[.54,.25],[.57,.37],[.61,1],
  [.636,.75],[.666,.76],[.72,.54],[.81,.30],[.85,.37],[.89,.55],[1,0],
];
function crestAt(t:number) {
  const i=crestProfile.findIndex(([angle])=>angle>=t);
  if (i<=0) return 0;
  const [lo,a]=crestProfile[i-1], [hi,b]=crestProfile[i];
  return a+(b-a)*(t-lo)/(hi-lo);
}

export function lakeTerrain(rows:V3[][], route:Section[], high:boolean, phase:number) {
  // Sculpt the horizon on the opposite bank. All crests remain inside
  // the landscape's original footprint so adjacent district links stay short.
  for(let i=72;i<144;i++) {
    const {a}=route[i], t=(i-72)/72, sweep=Math.sin(Math.PI*t);
    const silhouette=.52+.28*Math.cos(a*13+phase)+.20*Math.sin(a*7-phase);
    const crest=crestAt(t+.011*sweep*Math.sin(5*a+phase));
    const front=(high?1:.66)*(40+35*silhouette);
    const rear=(high?1:.67)*(37+115*crest+4*Math.sin(a*27+phase));
    for (const [j,h] of [[14,front],[15,front*.68],[16,rear*.67],[17,rear]]) {
      const vertex=rows[i][j];
      vertex[1]+=(h-vertex[1])*sweep;
    }
  }
  // The deep bank and continuous shoulder need fewer radial samples.
  // Retaining the plotted pond rim and the road edges keeps wheel and
  // foot contacts exact while leaving room for the pond in composed maps.
  const sparse=rows.map(row=>row.filter((_,j)=>j!==1 && j!==5 && j!==10));
  const cutNear=near-2, cutFar=far-3;

  const terrain:LayoutObject[]=[];
  for(let i=0;i<rows.length-1;i+=24) {
    const sector=sparse.slice(i,i+25), id="aster-hills-"+i, name="Lakeshore · sector "+(i/24+1);
    const patch=(part:string, grid:V3[][], color="#608044", surface:"grass"|"firm"="grass")=>
      terrain.push(terrainPatch(id+part,name,grid,color,"terrain-grid",surface));
    if (i<first && first<i+24) {
      patch("", sparse.slice(i,first+1));
      const middle=sparse.slice(first,last+1);
      patch("-roadside",middle.map(row=>row.slice(0,cutNear+1)));
      patch("-hillside",middle.map(row=>row.slice(cutFar)));
      patch("-beyond",sparse.slice(last,i+25));
    } else if(i>=72) {
      patch("",sector.map(row=>row.slice(0,12)));
      patch("-foothills",sector.map(row=>row.slice(11,14)),"#647d71","firm");
      patch("-summits",sector.map(row=>row.slice(13)),"#8192a2","firm");
    } else patch("",sector);
  }
  return terrain;
}
