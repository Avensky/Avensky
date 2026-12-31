import {Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D} from "three";

const ford = "review-f450-platinum";
export const hasPickupOptics = (id:string) => id === ford || id === "review-cars3-2021-ram-1500-trx";

// Per-side face counts are in negative-X, positive-X order. Match the fitted
// material, topology and local bounds before copying any vertices. The TRX
// uses one clear draw for projectors, mirrors, fog lamps and backup lights.
type Cell = {
  role: 1 | 4 | 5 | 11;
  left: number;
  right: number;
  min: [number, number, number];
  max: [number, number, number];
};
type Source = [name: string, material:string, vertices:number, indices:number, cells:Cell[]];
const heavy: Source[] = [
  ["F450_Headlamp","Headlamp_Projectors",189,360,[
    {role:1, left:60, right:60, min:[.6233,.9310,2.7554], max:[.8549,1.3059,2.8911]},
  ]],
  ["F450_Tail","Brake_Lights",306,1200,[
    {role:4, left:200, right:200, min:[.8161,.9242,-3.2012], max:[.9580,1.3365,-2.9688]},
  ]],
  ["F450_Stop","Center_Stop",12,30,[
    {role:5, left:10, right:0, min:[-.2156,2.0333,-.5279], max:[.2156,2.0898,-.5252]},
  ]],
  // The bumper also has a Reverse_Insert material, on auxiliary pods.
  ["F450_Reverse","Reverse_Insert",110,462,[
    {role:11, left:77, right:77, min:[.8161,1.0288,-3.1987], max:[.9001,1.2610,-3.1624]},
  ]],
];
function ram(far:boolean): Source[] {
  return [
    ["TRX_ClearLens","Lens",far?439:1651,far?1785:8073,[
      {role:1, left:far?65:172, right:far?72:187, min:[.5794,1.0502,2.2699], max:[.9575,1.1994,2.6923]},
      {role:11, left:far?93:576, right:far?99:624, min:[.8329,1.1358,-2.9674], max:[.9479,1.2569,-2.8261]},
    ]],
    ["TRX_RubyLens","Ruby lens",far?261:1040,far?1137:5163,[
      {role:4, left:far?183:820, right:far?186:842, min:[.8005,1.005,-2.9739], max:[.9530,1.3765,-2.7305]},
      {role:5, left:far?10:59, right:0, min:[-.1041,1.9219,-1.0746], max:[.1041,1.9597,-1.057]},
    ]],
  ];
}
const nearRam = ram(false), farRam = ram(true);

export function measurePickupOptics(id:string, root:Object3D) {
  if (!hasPickupOptics(id)) return;
  const cab = root.getObjectByName(id === ford ? "F450_Platinum" : "TRX_Crew_Cab");
  if (!cab || cab.parent !== root) return;
  const cover = cab.getObjectByName("TRX_ClearLens");
  const sources = id === ford ? heavy :
    cover instanceof Mesh && cover.geometry.index?.count === 1785 ? farRam : nearRam;
  const xyz:number[]=[], roles:number[]=[], faces:number[]=[];
  let headlights=0, brakes=0;
  root.updateWorldMatrix(true,true);
  const local=root.matrixWorld.clone().invert();
  const point=new Vector3();
  for (const [name,material,vertices,indices,cells] of sources) {
    const found:Mesh[]=[];
    root.traverseVisible(m=>{ if (m instanceof Mesh && m.name===name) found.push(m); });
    const mesh=found[0];
    if (found.length!==1 || mesh.parent!==cab || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.name!==material) return;
    const g=mesh.geometry, p=g.getAttribute("position"), idx=g.index;
    if (p?.itemSize!==3 || p.count!==vertices || idx?.count!==indices ||
        g.drawRange.start || g.drawRange.count<indices) return;
    const frame=new Matrix4().multiplyMatrices(local,mesh.matrixWorld);
    for (const {role,left,right,min,max} of cells) {
      const box=new Box3(new Vector3(...min),new Vector3(...max));
      const envelope=box.clone().expandByScalar(.003);
      const bounds=[new Box3(),new Box3()], counts=[0,0];
      const remap=new Map<string,number>();
      // The high stop is one central strip. All other cells must be paired.
      const points=Array.from({length:vertices},(_,i)=>{
        point.fromBufferAttribute(p,i).applyMatrix4(frame);
        const side=role===5 || point.x<0 ? 0 : 1;
        const key=point.toArray().join(",");
        const v=point.clone();
        if (role!==5) point.x=Math.abs(point.x);
        return envelope.containsPoint(point) ? {v,key,side} : undefined;
      });
      for (let i=0;i<indices;i+=3) {
        const a=points[idx.getX(i)], b=points[idx.getX(i+1)], c=points[idx.getX(i+2)];
        if (!a || !b || !c) continue;
        if (a.side!==b.side || a.side!==c.side) return;
        counts[a.side]++;
        for (const {key,v,side} of [a,b,c]) {
          if (!remap.has(key)) {
            remap.set(key,roles.length);
            xyz.push(v.x,v.y,v.z);
            roles.push(role);
            if (role!==5) v.x=Math.abs(v.x);
            bounds[side].expandByPoint(v);
          }
          faces.push(remap.get(key)!);
        }
      }
      if (counts[0]!==left || counts[1]!==right) return;
      if (bounds.some((b,i)=>counts[i] && (b.min.distanceTo(box.min)>.003 || b.max.distanceTo(box.max)>.003))) return;
      if (role===1) headlights+=left+right;
      else if (role!==11) brakes+=left+right;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(new Float32Array(xyz),3));
  geometry.setAttribute("lensRole",new BufferAttribute(new Uint8Array(roles),1));
  geometry.setIndex(faces);
  geometry.userData.pickupReverse=true;
  return {geometry,headlights,brakes};
}
