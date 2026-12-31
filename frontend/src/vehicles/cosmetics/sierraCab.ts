import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Object3D } from "three";

// Metres in the AT4X chassis frame. Keep the wheel arches, tailgate,
// tow fittings and front doors in their original vehicle coordinates.
const CAB_SHIFT = .84;
const stretch = (z:number, start:number, end:number) =>
  z + CAB_SHIFT * Math.max(0,Math.min(1,(z-start)/(end-start)));
// Ease the centre of the roof across the sunroof. Keep the gutter
// aligned with the front door and the relocated cab return.
const shortRoof = (z:number,x:number) => stretch(z,
  .238 + .232 * Math.max(0,Math.min(1,(.69-Math.abs(x))/.04)), -.708);
const shortStep = (z:number) => stretch(z,.293,-.795);

// Sierra 1500 donor only. Match the body at the rear window lip (-819 mm)
// and keep the first welded front-pillar seam (+85 mm) fixed. Only the
// continuous roof, lining and floor span the gap between those joins.
function shortenLining(y: number, z: number) {
  // The floor has more room before the front rails. Ease into that wider
  // span to preserve the bolsters on both sides of the transmission tunnel.
  const seam = .084 + .096 * Math.max(0, Math.min(1, -y / .45));
  return z + CAB_SHIFT * Math.max(0, Math.min(1, (seam - z) / (seam + .819)));
}

function interiorPlan(name: string, i: number, y: number, z: number): number | null {
  if (name === "INTERIOR_GEO_1") {
    // The moulded cabin tub surrounds two separately padded front pillars.
    if (i >= 103 && i < 965) return i >= 454 && i < 638 ? z : shortenLining(y, z);
    // The ribbed rear foot pads interleave with the continuous floor pan.
    if (i >= 6160 && i < 8207) {
      if ((i >= 6968 && i < 7669) || (i >= 8019 && i < 8035) ||
          (i >= 8051 && i < 8110) || (i >= 8143 && i < 8180) || i >= 8185) return null;
      return shortenLining(y, z);
    }
    // Rear door pockets and controls extend forward of the old origin.
    if ((i >= 2935 && i < 3866) || (i >= 17508 && i < 18039)) return null;
    return z < 0 ? null : z;
  }
  // Preserve both front mats and shorten the carpet and transmission tunnel.
  if (name === "INTERIOR_GEO_15") return i < 256 ? z : shortenLining(y, z);
  // Keep the black front seat mounts. Only the rear grilles leave this draw.
  if (name === "INTERIOR_GEO_6") return i >= 1432 && i < 1676 ? null : z;
  // Door seals have a gap at 253..307 mm. The other trim, upholstery and
  // belt draws have a common gap at 186..195 mm. No triangle crosses either.
  if (name === "INTERIOR_GEO_16") return z < .28 ? null : z;
  return z < .19 ? null : z;
}

// Measured pressed-metal contours at the cab return and the trailing edge
// of the front door. Each row is [height, rear width, front width, front Z]
// in millimetres. The folded sides replace both removed door assemblies.
const sections = [
  [-601,911,922,277],[-580,923,927,283],[-550,935,949,287],
  [-500,962,975,289],[-460,979,990,291],[-420,990,1002,293],
  [-360,1002,1012,294],[-320,1006,1014,294],[-300,1004,1009,293],
  [-250,996,1001,290],[-180,994,1002,290],[-100,999,1006,291],
  [0,1001,1005,290],[100,993,996,289],[136,989,991,288],
  [170,985,987,287],[210,979,977,284],[225,977,966,283],
  [252,966,950,281],[273,957,920,277],[290,950,909,275],
  [350,926,888,271],[400,905,874,268],[450,884,857,265],
  [550,842,822,260],[600,819,803,257],[650,795,783,254],
  [700,772,761,252],[750,746,738,251],[770,735,728,250],
  [780,729,725,250],[790,722,719,250],[800,714,712,250],[810,706,702,249],
] as const;

function closeCab(g:BufferGeometry, faces:number[]) {
  const {position:p, normal:n, color, uv, uv1} = g.attributes;
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  // Reuse the old door slots so the hood, gate, paint and hardware
  // still refer to exactly the same vertices. No extra batch or material.
  let index=11542;
  for (const sign of [-1,1]) {
    const start=index, cols=7;
    for(const [y,back,front,z] of sections) {
      const rear= y<550 ? 59 : 59+(y-550)*.27;
      const points=[
        [back-35,rear-8],[back-2,rear],[back+1,rear+12],
        [(back+front)*.5+2,(rear+z)*.5],[front,z-6],[front-2,z],[front-52,z],
      ];
      for (const [x,depth] of points) {
        p.setXYZ(index,sign*x/1000,y/1000,depth/1000);
        color?.setXYZ(index,1,1,1);
        uv?.setXY(index,depth/1000,y/1000);
        uv1?.setXY(index,depth/1000,y/1000);
        index++;
      }
    }
    for(let i=start;i<index;i++) {
      const column=(i-start)%cols;
      const dy=a.fromBufferAttribute(p,i+cols<index?i+cols:i)
        .sub(b.fromBufferAttribute(p,i-cols>=start?i-cols:i));
      const dz=b.fromBufferAttribute(p,column===cols-1?i:i+1)
        .sub(c.fromBufferAttribute(p,column?i-1:i));
      const norm=dy.cross(dz).normalize().multiplyScalar(sign);
      n.setXYZ(i,norm.x,norm.y,norm.z);
      if(column===cols-1 || i+cols>=index) continue;
      if(sign>0) faces.push(i,i+cols,i+1,i+1,i+cols,i+cols+1);
      else faces.push(i,i+1,i+cols,i+1,i+cols+1,i+cols);
    }
  }
}

type Move = (i:number,x:number,y:number,z:number)=>number|null;
function movement(name:string):Move|undefined {
  if (name.startsWith("INTERIOR_GEO")) return (i,_x,y,z)=>interiorPlan(name,i,y,z);
  if (name.startsWith("LAMPS_GEO")) return (_i,_x,y,z)=> y>.73 && z<0 && z>-.9 ? z+CAB_SHIFT : z;
  switch(name) {
    case "BODYWORK_GEO": return (i,_x,_y,z)=>{
      // Rear doors, front of bed, roof, and the inner cab frame.
      if(i>=11542 && i<15630) return null;
      if(i>=4926 && i<6348) return stretch(z,-.936,-.896);
      if(i>=9526 && i<11485) return shortRoof(z,_x);
      if(i<2779) return stretch(z,.084,-.819);
      return z;
    };
    case "GLASS_GEO": return (i,_x,_y,z)=>{
      if((i>=437 && i<532)||(i>=789 && i<888)) return null;
      return z<-.8 ? z+CAB_SHIFT : z;
    };
    case "TRIM_GEO_1": return (_i,_x,_y,z)=> z<-.9 ? z+CAB_SHIFT : z;
    case "TRIM_GEO_3": return (i,_x,_y,z)=>{
      // Both step mouldings, bed liner, bulkhead and upper trim.
      if (i<2240 && z>-.9) return shortStep(z);
      if (i>=17419 && i<17608 && z>-.96) return z+CAB_SHIFT;
      if (i>=17608 && i<20931 && z<0) return stretch(z,-1.05,-.949);
      if (i>=32396 && i<34328) return z+CAB_SHIFT;
      if (i>=34516 && i<34632) return shortStep(z);
      if (i>=41411 && i<41633) return shortRoof(z,_x);
      return z;
    };
    case "TRIM_GEO_4":
    case "TRIM_GEO_10": return (_i,_x,_y,z)=>z>-.87 && z<-.8 ? z+CAB_SHIFT : z;
    case "TRIM_GEO_5":
    case "TRIM_GEO_14": return (_i,_x,_y,z)=>z<-.8 ? stretch(z,-1.22,-.93) : z;
    case "TRIM_GEO_6": return (i,_x,_y,z)=>i<236 ? null : i>=5082 && i<5444 ? shortStep(z) : z;
    case "TRIM_GEO_7": return (i,_x,_y,z)=>i<499 || (i>=1864 && i<2088) ? null : z;
    case "TRIM_GEO_13": return (i,_x,_y,z)=>i>=122 ? null : z;
  }
}

function convert(mesh:Mesh) {
  const original=mesh.geometry, index=original.index, p=original.attributes.position;
  if(!index || !p || Array.isArray(mesh.material)) return;
  const move=movement(mesh.name);
  if(!move) return;
  let edited:BufferGeometry|undefined;
  const removed=new Uint8Array(p.count);
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i), next=move(i,p.getX(i),p.getY(i),z);
    if(next===z) continue;
    edited ??=original.clone();
    if(next===null) {
      removed[i]=1;
      edited.attributes.position.setXYZ(i,0,0,0);
    } else edited.attributes.position.setZ(i,next);
  }
  if(!edited)return;
  if(removed.includes(1)) {
    // Two trim draws interleave steering with the rear row. Keep those
    // triangle offsets for splitGarageSteering, compact the rest.
    const keepSlots = mesh.name === "INTERIOR_GEO_1" || mesh.name === "INTERIOR_GEO_18";
    const faces:number[]=[];
    for(let i=0;i<index.count;i+=3) {
      const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
      if(!removed[a] && !removed[b] && !removed[c]) faces.push(a,b,c);
      else if(keepSlots) faces.push(0,0,0);
    }
    if(mesh.name==="BODYWORK_GEO") closeCab(edited,faces);
    const indices=new Uint16Array(index.count);
    indices.set(faces);
    edited.setIndex(new BufferAttribute(indices,1));
    edited.setDrawRange(0,faces.length);
  }
  edited.computeBoundingBox();
  edited.computeBoundingSphere();
  return edited;
}

// Require the measured 1500 donor before changing any mesh. Omit
// untouched trim, badges and headlamps that may already be batched.
const sourceCounts: Record<string, number[]> = {
  INTERIOR_GEO: [20802,514,811,454,0,1776,454,1020,1645,275,5095,0,
    769,0,487,2105,143,2771,892,0,1984,0,586],
  LAMPS_GEO: [0,869,0,1814,2174,658,530,0,97,116],
  TRIM_GEO: [1456,0,44696,9599,810,6413,2233,0,0,906,0,0,244,262],
};

export function fitSierraCab(root: Object3D) {
  const shell = root.getObjectByName("BODYWORK_GEO");
  const glass = root.getObjectByName("GLASS_GEO");
  if (!(shell instanceof Mesh) || !(glass instanceof Mesh) ||
      Array.isArray(shell.material) || Array.isArray(glass.material) ||
      shell.geometry.index?.count !== 72105 || shell.geometry.attributes.position?.count !== 18812 ||
      glass.geometry.index?.count !== 4344 || glass.geometry.attributes.position?.count !== 954 ||
      !shell.geometry.attributes.normal || Math.abs(shell.geometry.attributes.position.getZ(0)-.952) > .0001 ||
      shell.geometry.drawRange.count < 72105 || glass.geometry.drawRange.count < 4344) return;
  const meshes = [shell,glass];
  for (const [prefix,counts] of Object.entries(sourceCounts)) {
    for (const [i,count] of counts.entries()) {
      if (!count) continue;
      const part = root.getObjectByName(prefix + "_" + (i+1));
      if (!(part instanceof Mesh) || part.geometry.attributes.position?.count !== count ||
          !part.geometry.index || Array.isArray(part.material)) return;
      meshes.push(part);
    }
  }
  const undo: (()=>void)[] = [];
  for (const mesh of meshes) {
    const source = mesh.geometry, edited = convert(mesh);
    if (!edited) continue;
    mesh.geometry = edited;
    undo.push(() => {
      if (mesh.geometry === edited) mesh.geometry = source;
      edited.dispose();
    });
  }
  return () => { for (const reset of undo.splice(0)) reset(); };
}
