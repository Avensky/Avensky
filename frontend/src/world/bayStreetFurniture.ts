import { BufferGeometry, Float32BufferAttribute } from "three";
import { bayLaneProfiles } from "../worldBuilder/roads/bayLaneProfiles.ts";
import { groundAt, roadRows, type Layer, type Band } from "./bayGround.ts";
import { onStrand, strandShoulder } from "./regionalPavement.ts";

type P = [number, number, number];
const mid = (b: Band) => (b.lo + b.hi) / 2;
const width = (b: Band) => b.hi - b.lo;

function batches() {
  const faces = new Map<number, number[]>();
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
    if (coastal) {
      box(8,x,y-.17,z,.18,5.87,.18);
      box(21,x,y+5.605,z,.55,.19,.55);
      return;
    }
    const t = y+7.4;
    box(7,x,y-.22,z,.38,.7,.38);
    box(8,x,y+.45,z,.135,7,.135);
    box(8,x+dx*.9,t-.07,z+dz*.9,.14+Math.abs(dx)*1.8,.13,.14+Math.abs(dz)*1.8);
    box(15,x+dx*1.9,t-.1,z+dz*1.9,.41,.18,.41);
    box(21,x+dx*1.9,t-.16,z+dz*1.9,.36,.07,.36);
  }
  function palm(x: number, y: number, z: number, seed: number) {
    const h = 6.5 + (Math.abs(seed)%7)*.45, t = y+h;
    box(13,x,y-.32,z,.33,h+.32,.33);
    for (let j=0; j<10; j++) {
      const angle = j*2.4 + seed;
      const u=Math.sin(angle), v=Math.cos(angle), k=j%2;
      const point = (r:number, dy:number, w=0):P => [x+u*r-v*w, t+dy, z+v*r+u*w];
      quad(k ? 12 : 19, point(0,-.1), point(.9,.38+k*.48,.38), point(2.35-k*.5,-.8+k*1.27), point(.9,.38+k*.48,-.38));
    }
  }
  function finish() {
    return [...faces].map(([layer, vertices]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(vertices,3));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return { layer, geometry };
    });
  }
  return { quad, box, lamp, palm, finish };
}

// Metric corridor windows restrict dressing to the loop. Within them every
// placement follows the installed cross sections, including curved edges.
// A gap or a bridge must not become land just because scenery is requested.
export function bayStreetFurniture(x:number, z:number, sectors:readonly Layer[][], distant:boolean): Layer[] {
  if (x < -2400 || x > 8090 || z < 800 || z > 16000) return [];
  const earth = sectors.flat().filter(l=>l.layer===1).map(l=>l.geometry);
  if (!earth.length) return [];
  const north = roadRows(sectors,false);
  if (!north.size) return [];
  const brush = batches(), range = distant ? 235 : 122;
  const ground = (u:number,v:number) => groundAt(earth,u,v);
  const visible = (u:number,v:number) => Math.abs(u-x)<range && Math.abs(v-z)<range;
  // Reject *all* levels, not just the one that supplied the planting site.
  function clear(u:number,v:number,w:number,d=w) {
    for (let i=Math.floor(v-d); i<=Math.ceil(v+d); i++)
      if (north.get(i)?.some(b=>b.hi>=u-w && b.lo<=u+w)) return false;
    return true;
  }
  type Path = { row:number; x:number; heights:number[]; scale:number };
  function cycle(a:Path,b:Path) {
    if (a.row+1!==b.row || Math.abs(a.x-b.x)>1.3 || a.heights.some((h,i)=>Math.abs(h-b.heights[i])>.24)) return;
    function edge(site:Path, i:number, lift:number):P {
      const offset = [-1.5,-1.4,-.06,.06,1.4,1.5][i];
      return [site.x + offset*site.scale,site.heights[i]+lift,site.row];
    }
    // The trail stays off the carriageway. It is not an extra traffic lane
    // or routing edge. Leave daylight at native cross streets and trail gaps.
    for (let i=0; i<5; i++) {
      const color = i===0 || i===4 ? 17 : i===2 && a.row%6<2 ? 17 : 18;
      brush.quad(color,edge(a,i,.035),edge(b,i,.035),edge(b,i+1,.035),edge(a,i+1,.035));
    }
  }

  for (const east of [false,true]) {
    const rows = east ? roadRows(sectors,true) : north;
    let trail:Path|undefined;
    const start = Math.floor((east ? x : z)-range), end=start+range*2;
    for (let row=start;row<=end;row++) {
      const bands = rows.get(row);
      if (!bands || ((east || row<4700 || row>14500) && row%8!==0)) continue;
      for (const a of bands) {
        const u=mid(a), cx=east?row:u, cz=east?u:row;
        if (a.overlap || !visible(cx,cz) || width(a)<5.4 || width(a)>43) continue;
        // The hand-placed signal masts, palms and cycle crossings account
        // for all new turn pockets here. Keep procedural lamps out of lanes.
        if (cx >= 6480 && cx <= 7238 && cz > 14630 && cz < 14699 &&
            sectors.some(group=>group.some(p=>p.layer===2 && !p.geometry.index))) continue;
        const match = (delta:number) => rows.get(row+delta)?.find(b=>!b.overlap &&
          Math.abs(mid(b)-u)<4.6 && Math.abs(width(b)-width(a))<.55 && Math.abs(b.left-a.left)<1);
        const prev=match(-4), next=match(4);
        if (!prev || !next) continue;
        const slope=(mid(next)-mid(prev))/8;
        if (Math.abs(slope)>(east ? .99 : 1) || Math.abs(mid(prev)+mid(next)-2*u)>.65) continue;
        const scale=Math.hypot(1,slope), w=width(a)/scale;
        const strand=!east && onStrand(cx,cz);
        const palm=east && cx>2600 && cx<7500 && Math.abs(cz-14680)<425;
        const village=cx<1800 && cz>1750 && cz<4900;
        const freeway=!east && cx>2450 && cz>1800 && cz<15150 && w>10;
        const city=(cx>1800 && cx<3800 && cz<2900) || village || (cx>2500 && cx<4850 && cz>14000);
        if (!(strand || palm || freeway || city)) continue;
        // The continuous parallel two-way Strand path needs an unambiguous
        // main deck, clear dry ground and no other native trail beside it.
        const shoulder = strand ? strandShoulder(w) : null;
        if (shoulder !== null) {
          // Reuse strandPathLayout at 9559a36d. The 3 m path begins 1.6 m
          // beyond the shoulder, on a perpendicular to the local tangent.
          // Keep the same centreline offset on the narrower installed deck.
          const tx=a.hi+(3.1+bayLaneProfiles.strand.shoulder-shoulder)*scale;
          if (clear(tx,row,1.65*scale,1) && !bands.some(b=>b!==a && b.lo>a.hi && b.lo-a.hi<18)) {
            const heights=[-1.5,-1.4,-.06,.06,1.4,1.5].map(t=>ground(tx+t*scale,row));
            if (heights.every(h=>h>.15 && Math.abs(h-a.right)<1.5 && Math.abs(h-heights[2])<.55)) {
              const site={row,x:tx,heights,scale};
              if (trail) cycle(trail,site);
              trail=site;
            }
          }
        }
        if (row%8!==0) continue;
        // Plant only physical median gaps on nearly parallel carriageways.
        // No trees on a painted divider, bridge, intersection or split.
        if ((freeway || palm) && row%16===0) {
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
          const offset=strand && side>0 ? 12 : isLamp ? 2.1 : 4.1;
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
  return brush.finish();
}
