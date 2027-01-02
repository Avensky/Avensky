import { i5Verge } from "./i5Verge.ts";
import { coastalSites } from "./strandFixtures.ts";
import { strandFootprint } from "./strandFootprint.ts";
import { lampParts, lampSite, type LampSite } from "./bayLampInstances.ts";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import { groundAt, roadRows, type Layer, type Band } from "./bayGround.ts";
import { coastalPalmSites } from "./palmPlacements.ts";
import { strandShoulder } from "./regionalPavement.ts";
import { alongStrand, nearStrand, rainbowEnd, strandCrossing, strandSlope } from "./strandAlignment.ts";

type P = [number, number, number];
const mid = (b: Band) => (b.lo + b.hi) / 2;
const width = (b: Band) => b.hi - b.lo;

function batches(instances?:LampSite[],installed=false) {
  const emitted=new Set<string>();
  function take(x:number,y:number,z:number) {
    if(installed && strandFootprint(x,z))return false;
    const key=[x,y,z].map(n=>Math.round(n*1000)).join("/");
    if(emitted.has(key))return false;
    emitted.add(key);
    return true;
  }
  const faces = new Map<number, number[]>();
  const palms = coastalPalmSites();
  function quad(color: number, a: P, b: P, c: P, d: P) {
    let list = faces.get(color);
    if (!list) faces.set(color, list = []);
    list.push(...a,...b,...c,...a,...c,...d);
  }
  function box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const a = x-w/2, b = x+w/2, n = z-d/2, s = z+d/2, t = y+h;
    quad(color,[a,t,n],[a,t,s],[b,t,s],[b,t,n]);
    quad(color,[a,y,s],[a,y,n],[b,y,n],[b,y,s]);
    quad(color,[a,y,s],[b,y,s],[b,t,s],[a,t,s]);
    quad(color,[b,y,n],[a,y,n],[a,t,n],[b,t,n]);
    quad(color,[a,y,n],[a,y,s],[a,t,s],[a,t,n]);
    quad(color,[b,y,s],[b,y,n],[b,t,n],[b,t,s]);
  }
  // Slim galvanized streetlight with tapered outreach and a luminous lens.
  function lamp(x: number, y: number, z: number, dx: number, dz: number, coastal: boolean) {
    if(!take(x,y,z))return;
    const site=lampSite(x,y,z,dx,dz,coastal);
    if(instances)instances.push(site);
    else lampParts(site,box);
  }
  function palm(x: number, y: number, z: number, seed: number) {
    if(!take(x,y,z))return;
    palms.plant(x,y,z,6.5+(Math.abs(seed)%7)*.45+.86,2.35);
  }
  function finish() {
    return palms.bind([...faces].map(([layer, vertices]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(vertices,3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return { layer, geometry };
    }));
  }
  function fixed(x:number,z:number,range:number) {
    coastalSites(x,z,range,([u,h,v,dx,dz,coastal])=>{
      const site=lampSite(u,h,v,dx,dz,!!coastal);
      if(instances)instances.push(site);
      else lampParts(site,box);
    },([u,h,v,height,radius])=>palms.plant(u,h,v,height,radius));
  }
  return { quad, box, lamp, palm, fixed, finish };
}

// Metric corridor windows restrict dressing to the loop. Within them every
// placement follows the installed cross sections, including curved edges.
// A gap or a bridge must not become land just because scenery is requested.
export function bayStreetFurniture(x:number, z:number, sectors:readonly Layer[][], distant:boolean,instances?:LampSite[],installed=false): Layer[] {
  if (x < -2400 || x > 8090 || z < 800 || z > 16000) return [];
  const layers = sectors.flat();
  const earth = layers.filter(l=>l.layer===1).map(l=>l.geometry);
  const brush = batches(instances,installed), range = distant ? 235 : 122;
  if(installed)brush.fixed(x,z,range);
  if(!earth.length)return brush.finish();
  const north = roadRows(sectors,false);
  if(!north.size)return brush.finish();
  const ground = (u:number,v:number) => groundAt(earth,u,v);
  const visible = (u:number,v:number) => Math.abs(u-x)<range && Math.abs(v-z)<range;
  // Reject *all* levels, not just the one that supplied the planting site.
  function clear(u:number,v:number,w:number,d=w) {
    for (let i=Math.floor(v-d); i<=Math.ceil(v+d); i++)
      if (north.get(i)?.some(b=>b.hi>=u-w && b.lo<=u+w)) return false;
    return true;
  }
  const branch=layers.find(l=>l.layer===2 && rainbowEnd.has(l.geometry));
  const landing=branch && rainbowEnd.get(branch.geometry);
  const endZ=landing ? (landing[0][2]+landing[1][2])/2 : Infinity;
  const offsets=[-1.5,-1.4,-.06,.06,1.4,1.5];
  type Path = { row:number; east:boolean; cz:number; points:P[] };
  const trail:Path[]=[];
  function cycle(a:Path,b:Path) {
    if ((a.east===b.east && a.row+1!==b.row) || a.points.some(([u,h,v],i)=>
      Math.abs(h-b.points[i][1])>.24 || Math.abs(u-b.points[i][0])>1.3 || Math.abs(v-b.points[i][2])>1.3)) return;
    // The trail stays off the carriageway. It is not an extra traffic lane
    // or routing edge. Leave daylight at native cross streets and trail gaps.
    for (let i=0; i<5; i++) {
      const color = i===0 || i===4 || (i===2 && (a.row%6+6)%6<2) ? 17 : 18;
      brush.quad(color,a.points[i],b.points[i],b.points[i+1],a.points[i+1]);
    }
  }

  // Only the Strand needs metre cuts. Other regions keep the sparse
  // furniture pass, including the initial Palm / trolley station window.
  const sampleTrail=nearStrand(x,z,range);
  for (const east of [false,true]) {
    const rows = east ? roadRows(sectors,true) : north;
    const start = Math.floor((east ? x : z)-range), end=start+range*2;
    for (let row=start;row<=end;row++) {
      const bands = rows.get(row);
      if (!bands || (!sampleTrail && row%8!==0)) continue;
      for (const a of bands) {
        const u=mid(a), cx=east?row:u, cz=east?u:row;
        if (a.overlap || !visible(cx,cz) || width(a)<5.4 || width(a)>43) continue;
        const reference=sampleTrail ? strandSlope(cx,cz) : null;
        if ((reference===null && row%8!==0) || strandCrossing(cx,cz)) continue;
        // The hand-placed signal masts, palms and cycle crossings account
        // for all new turn pockets here. Keep procedural lamps out of lanes.
        if (cx >= 6480 && cx <= 7238 && cz > 14630 && cz < 14699 &&
            sectors.some(group=>group.some(p=>p.layer===2 && !p.geometry.index))) continue;
        const match = (delta:number) => rows.get(row+delta)?.find(b=>!b.overlap &&
          Math.abs(mid(b)-u)<4.6 && Math.abs(width(b)-width(a))<.55 && Math.abs(b.left-a.left)<1);
        const prev=match(-4), next=match(4);
        if (!prev || !next) continue;
        const slope=(mid(next)-mid(prev))/8;
        // Same tie break as pavement paint. The 45° cut belongs to Z.
        if ((east ? Math.abs(slope)>=1 : Math.abs(slope)>1) || Math.abs(mid(prev)+mid(next)-2*u)>.65) continue;
        const scale=Math.hypot(1,slope), w=width(a)/scale;
        const shoulder=reference!==null && alongStrand(reference,east,slope) ? strandShoulder(w) : null;
        const strand=shoulder!==null;
        const baySide=east?-1:1;
        const palm=east && cx>2600 && cx<7500 && Math.abs(cz-14680)<425;
        const village=cx<1800 && cz>1750 && cz<4900;
        const freeway=!east && cx>2450 && cz>1800 && cz<15150 && w>10;
        const city=(cx>1800 && cx<3800 && cz<2900) || village || (cx>2500 && cx<4850 && cz>14000);
        if (!(strand || palm || freeway || city)) continue;
        // The continuous parallel two-way Strand path needs an unambiguous
        // main deck, clear dry ground and no other native trail beside it.
        if (shoulder !== null && cz<=endZ &&
            !bands.some(b=>b!==a && (east ? b.hi<a.lo && a.lo-b.hi<18 : b.lo>a.hi && b.lo-a.hi<18))) {
          // Offset perpendicular to the measured tangent, so switching
          // axes at a bend cannot shift a whole path width along the road.
          const distance=w/2+3.1+bayLaneProfiles.strand.shoulder-shoulder;
          let dx=(east?slope:1)/scale, dz=-(east?1:slope)/scale;
          let tx=cx+dx*distance, tz=cz+dz*distance;
          // Ease onto the final four-metre section of the resident bike
          // branch only where dry ground follows the whole transition.
          if (landing && !east && row>endZ-72) {
            const [left,right]=landing, f=1-(endZ-row)/72, t=f*f*(3-2*f);
            const ex=(right[0]-left[0])/3, ez=(right[2]-left[2])/3;
            tx+=t*((left[0]+right[0])/2-(row-endZ)*ez/ex-tx);
            tz+=t*(row-tz);
            dx+=t*(ex-dx);
            dz+=t*(ez-dz);
          }
          if (clear(tx,tz,1.5*Math.abs(dx)+.18,1.5*Math.abs(dz)+.18)) {
            const points=offsets.map((d):P=>{
              const sx=tx+d*dx, sz=tz+d*dz;
              return [sx,ground(sx,sz),sz];
            });
            const level=east?a.left:a.right;
            if (points.every(([,h])=>h>.15 && Math.abs(h-level)<1.5 && Math.abs(h-points[2][1])<.55 &&
              (!landing || row!==endZ || Math.abs(h-landing[0][1])<.2))) {
              for (const p of points) p[1]+=.035;
              trail.push({row,east,cz,points});
            }
          }
        }
        if (row%8!==0) continue;
        // Plant only physical median gaps on nearly parallel carriageways.
        // No trees on a painted divider, bridge, intersection or split.
        if (!strand && (freeway || palm) && row%16===0) {
          const b=bands.find(b=>!b.overlap && b.lo-a.hi>5.6*scale && b.lo-a.hi<13*scale &&
            Math.abs(b.left-a.right)<(freeway ? 1.35 : .5) && Math.abs(width(b)-width(a))<2);
          if (b && [-4,4].every(k=>rows.get(row+k)?.some(c=>Math.abs(c.lo-b.lo-k*slope)<.45 &&
            Math.abs(width(c)-width(b))<.6 && Math.abs(c.left-b.left)<.75))) {
            const m=(a.hi+b.lo)/2, mx=east?row:m, mz=east?m:row;
            const h=ground(mx,mz);
            const tolerance = freeway ? 1.4 : .85;
            if (h>.15 && Math.max(Math.abs(h-a.right),Math.abs(h-b.left))<tolerance && clear(mx,mz,2.5)) brush.palm(mx,h,mz,row);
          }
        }
        for (const side of [-1,1]) {
          const edge=side<0?a.lo:a.hi, level=side<0?a.left:a.right;
          const phase=row+(side>0?16:0);
          const isLamp=phase%(freeway || strand ? 64 : 32)===0;
          if (!isLamp && (phase%24 || (freeway && !palm && !city))) continue;
          // Keep the bay-side bike corridor free of trunks and lamp posts.
          if (strand && side===baySide && cz>=endZ-80) continue;
          const offset=strand && side===baySide ? 12 : isLamp ? 2.1 : 4.1;
          const anchor=edge+side*offset*scale, sx=east?row:anchor, sz=east?anchor:row;
          if (!clear(sx,sz,isLamp ? 1.1 : 2.55) || !visible(sx,sz)) continue;
          const h=ground(sx,sz);
          if (!(h>.15 && Math.abs(h-level)<(isLamp ? 1.2 : 2.8))) continue;
          if (isLamp) brush.lamp(sx,h,sz,east?0:-side,east?-side:0,strand);
          else brush.palm(sx,h,sz,phase);
        }
      }
    }
  }
  // The registered line is monotone in Z even where X cuts are more
  // stable. Combine their sections once, leaving unsupported spans open.
  trail.sort((a,b)=>a.cz-b.cz);
  for(let i=1;i<trail.length;i++) cycle(trail[i-1],trail[i]);
  // Beach plaza near the Seacoast / Evergreen district pin. Stylized
  // coloured tubes are grounded separately and keep the frontage open.
  if (visible(2928,15070)) {
    for (const offset of [0,-9,9,-18,18]) {
      const cx=2928+offset, cz=15070;
      if (!clear(cx,cz,9,5)) continue;
      const levels=Array.from({length:7},(_,i)=>ground(cx+(i-3)*1.72,cz));
      if (!levels.every(h=>h>.2 && Math.abs(h-levels[3])<1)) continue;
      for (const [i,color] of [24,9,23,18,16,11,22].entries()) {
        const h=7.6-Math.abs(3-i)*1.1, u=cx+(i-3)*1.72;
        const tip:P=[u+(i-3)*.45,levels[i]+h,cz+.65];
        function ring(j:number,t:number):P {
          const a=j*Math.PI/5;
          return [u+(tip[0]-u)*t+.42*Math.cos(a),levels[i]-.25+t*h,cz+.65*t+.42*Math.sin(a)];
        }
        for (let j=0;j<10;j++) {
          brush.quad(color,ring(j,0),ring(j,.97),ring(j+1,.97),ring(j+1,0));
          brush.quad(17,ring(j,.97),ring(j,1),ring(j+1,1),ring(j+1,.97));
        }
      }
      break;
    }
  }
  const layersOut=brush.finish();
  return distant ? i5Verge(layersOut,x,z,north,earth) : layersOut;
}
