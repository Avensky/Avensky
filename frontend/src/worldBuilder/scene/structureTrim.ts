import { hasAquariumHalls, aquariumTrim } from "../generation/birchAquarium.ts";
import { hillsideDetails } from "../generation/laJollaHomes.ts";
import type { LayoutObject, LayoutPart, V3 } from "../document/layoutDocument.ts";

// The kit pier is a normalized, centred unit box. Only substitute complete
// supports. An edited opening, offset footing or composite keeps its own mesh.
const piers = new Set(["bridge-pier", "viaduct-pier", "harbor-column", "highway-support-pier"]);
export function fittedPier(o: LayoutObject) {
  const p = o.parts[0];
  return piers.has(o.piece) && o.size[1] >= .9 && o.solid && !o.model && o.parts.length === 1 &&
    p.shape === "box" && p.solid !== false && !p.rise &&
    p.position.every((n,i) => n === (i===1 ? .5 : 0)) && p.size.every(n => n===1);
}

export function bridgeDeck(o: LayoutObject) {
  return o.piece === "coastal-bridge" || o.piece === "coastal-broken-bridge" ||
    o.piece === "bridge-span" || (o.piece === "exchange-ramp" && o.id.startsWith("viaduct-ramp-")) ||
    (o.piece === "excavated-road" &&
      (o.id.startsWith("high-bridge-") || o.id.startsWith("skyway-road-") || /^(Bridge|Viaduct) · \d+$/.test(o.name) ||
        (o.id.startsWith("airfield-road-") && o.position[1] > .5)));
}

// Keep the full owner ID for neighboring deck checks. Two regional
// garages may both own a garage-0-aisle in the same layout.
export function garagePart(id:string) {
  return /^(?:plaza-\d+-|air-|ridge-)?(?:park-[bp]|garage-)\d+-/.test(id);
}

export function glazedShell(o: LayoutObject) {
  return o.solid && (o.piece === "city-building" || o.piece === "city-tower" || o.piece === "office");
}

const graphite = "#37474d", zinc = "#b0b9b5", ochre = "#edac4a", teal = "#29747b";
const shells = new Set(["bridge-girder", "garage-column", "garage-apron", "garage-retaining",
  "harbor-workshop-shell", "excavated-retaining-wall", "excavated-tunnel-roof", "portal-column"]);

// All trim goes through the parent's ordinary box batch and damage mask.
// Use the actual first part, including shortened miters and graded local X.
// No additional world objects, collision geometry, rail or roadside barriers.
export function structureParts(o: LayoutObject, parts: LayoutPart[], fittedBore = false, fittedKit = false) {
  if (o.piece === "bluff-turnout" && parts[1]?.solid && parts[1].color === "#756853") {
    const rail=parts[1], h=.60/o.size[1];
    return [...parts,...[-.42,-.21,0,.21,.42].map(z => ({shape:"box" as const,solid:false,color:"#655b48",
      position:[rail.position[0],rail.position[1]-h*.45,z] as V3,
      size:[.12/o.size[0],h,.12/o.size[2]] as V3}))];
  }
  if (hasAquariumHalls(o)) return aquariumTrim(parts);
  if (o.piece === "hillside-villa") return hillsideDetails(o, parts);
  // The saved guard is a continuous collision strip. Replace its visible
  // silhouette with open rails, pile caps, seams and timber fenders.
  if(o.piece==="quay-wall" && o.id.startsWith("quay-face-") && o.solid && parts.length===3 &&
      o.size[0]>=5 && o.size[1]>=8 && o.size[2]>=10 && parts[1].solid!==false) {
    const [w,h,d]=o.size, result=[parts[0],parts[2]];
    const box=(x:number,y:number,z:number,a:number,b:number,c:number,color:string)=>{
      result.push({shape:"box",solid:false,color,position:[x/w,y/h,z/d],size:[a/w,b/h,c/d]});
    };
    const edge=-w/2, posts=Math.ceil(d/4);
    box(edge,h-.18,0,.42,.56,d,zinc);
    box(edge,h-6.92,0,.08,3.12,d,"#475957");
    box(edge,h-1.02,0,.095,.14,d,"#48565a");
    for(const dy of [.48,.84,1.08])box(edge+.29,h+dy,0,.086,.084,d,dy>1?teal:graphite);
    for(let i=0;i<posts;i++){
      const z=d*((i+.5)/posts-.5);
      box(edge+.29,h+.58,z,.12,1.18,.12,graphite);
      box(edge+.29,h+1.18,z,.15,.065,.15,ochre);
      if(i%3===0){
        box(edge-.16,h-4.1,z,.32,7.64,.6,"#4b4440");
        for(const dy of [1.3,1.62])box(edge-.32,h-dy,z,.05,.16,.62,ochre);
      }else box(edge,h-4.3,z,.045,8,.05,"#525c5b");
    }
    return result;
  }
  const kind = o.piece, span = bridgeDeck(o);
  if (!o.solid || !parts.length || !(span || piers.has(kind) || shells.has(kind))) return parts;
  if (fittedBore && o.id==="metro-cover" && kind==="excavated-tunnel-roof") return parts;
  // In kit mode an excavated span falls back to its exact individual
  // collider boxes when the lining is broken or a wall is under edit.
  if (fittedKit && (kind==="excavated-tunnel-roof" || kind==="excavated-retaining-wall") &&
      /-(roof|wall-left|wall-right)$/.test(o.id)) return parts;
  const result = parts.slice();
  // Auto Road puts two separate load-bearing beams on one editable object.
  if (kind==="bridge-girder") {
    for (const part of parts) addTrim(o,part,result,span);
  } else addTrim(o,parts[0],result,span);
  return parts.length===result.length ? parts : result;
}

function addTrim(o:LayoutObject, p:LayoutPart, result:LayoutPart[], span:boolean) {
  if (p.shape !== "box" || p.solid === false) return;
  const kind = o.piece;
  const [w,h,d] = p.size.map((n,i) => n*o.size[i]);
  if (Math.min(w,h,d) < .1) return;
  // Coordinates in metres from the centre of the lower face. Keep the
  // signed rise proportional even for a short rib on a downhill section.
  function box(x:number, y:number, z:number, width:number, height:number, depth:number, color:string) {
    const size:V3 = [width/o.size[0],height/o.size[1],depth/o.size[2]];
    const position:V3 = [p.position[0]+x/o.size[0],
      p.position[1]+(y-h/2)/o.size[1]+(p.rise??0)*x/w, p.position[2]+z/o.size[2]];
    result.push({shape:"box",position,size,color,solid:false,...(p.rise?{rise:p.rise*width/w}:{})});
  }
  const sides = [-1,1];
  if (piers.has(kind) || kind==="garage-column" || kind==="portal-column") {
    if (h<.9) return;
    const pier = piers.has(kind), cap = Math.min(h*.12,pier ? .62 : .22);
    box(0,h-cap/2,0,w+.13,cap,d+.13,zinc);
    box(0,h-cap*1.23,0,w+.07,cap*.32,d+.07,graphite);
    box(0,cap*.55,0,w+.09,cap*1.1,d+.09,graphite);
    if (pier) {
      for (const side of sides) for (const x of [-.34,.34])
        box(w*x,h/2,side*d/2,.09,h-cap*3,.064,"#707e80");
    } else {
      for (const y of [.22,.29]) box(0,h*y,0,w+.038,.085,d+.038,ochre);
    }
  } else if (span || kind==="bridge-girder" || kind==="garage-apron") {
    // Expose the web and flange on the slab sides. Both finish below
    // the traffic surface and stop at its ends, including broken spans.
    const acrossZ = !!p.rise || (kind==="coastal-bridge" && w>d);
    for (const side of sides) {
      for (const [y,t,offset,color] of [[.41,.57,.034,graphite],[.76,.12,.054,zinc]] as const) {
        if (acrossZ) box(0,h*y,side*d/2,w,h*t,offset,color);
        else box(side*w/2,h*y,0,offset,h*t,d,color);
      }
    }
    if (kind==="garage-apron" && d>10) {
      // Concrete ribs under the parking rows only, clear of the aisle lights.
      const bays = Math.min(12,Math.round(d/5.4864));
      for(let i=0;i<bays;i++) box(0,-.052,d*((i+.5)/bays-.5),w,.112,.23,zinc);
    }
  } else if (kind==="excavated-tunnel-roof") {
    // Lake Aster's thin barrier is already inside its vaulted lining.
    if (h<.3) return;
    const length=p.rise?w:d, width=p.rise?d:w;
    if (length<2 || width<4) return;
    const bays=Math.min(32,Math.max(1,Math.round(length/8)));
    for(const side of sides) {
      const x=side*width*.32;
      if (p.rise) box(0,-.027,x,length,.065,.24,graphite);
      else box(x,-.027,0,.24,.065,length,graphite);
      for(let i=0;i<bays;i++) {
        const z=length*((i+.5)/bays-.5), run=Math.min(length/bays*.6,3.2);
        if(p.rise) box(z,-.075,x,run,.038,.13,"#ffecd1");
        else box(x,-.075,z,.13,.038,run,"#ffecd1");
      }
    }
  } else if (kind==="excavated-retaining-wall" || kind==="garage-retaining" || kind==="harbor-workshop-shell") {
    // Avoid the workshop floor, flat roof, sign and open bay mouths.
    if (h<1.5 || Math.min(w,d)>1.05) return;
    const alongX=w>d, length=alongX?w:d, thickness=alongX?d:w;
    const panels=Math.min(40,Math.max(1,Math.round(length/5)));
    const band=kind==="harbor-workshop-shell"?ochre:teal;
    for(const side of sides) {
      const face=side*thickness/2;
      for(const [y,t,color] of [[.09,.18,graphite],[.27,.052,band],[.315,.014,zinc]] as const) {
        if(alongX) box(0,h*y,face,length,h*t,.038,color);
        else box(face,h*y,0,.038,h*t,length,color);
      }
      for(let i=1;i<panels;i++) {
        const u=length*(i/panels-.5);
        if(alongX) box(u,h*.66,face,.055,h*.67,.042,"#656f72");
        else box(face,h*.66,u,.042,h*.67,.055,"#656f72");
      }
    }
  }
}
