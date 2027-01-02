import { addFordRearLamps } from "./fordRearLamps.ts";
import {Box3, BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type Object3D} from "three";

// Per-side face counts are in negative-X, positive-X order. Match the fitted
// material, topology and local bounds before copying any vertices. The TRX
// uses one clear draw for projectors, mirrors, fog lamps and backup lights.
type Cell = {
  role: 1 | 3 | 4 | 5 | 10 | 11 | 13 | 14 | 15;
  start?: number;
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
      // Fog lamps, plate lamps and rear fender markers. Leave the
      // tailgate camera and the extra clear rear chambers unlit.
      {role:3, left:far?27:83, right:far?30:82, min:[.7499,.6926,2.4833], max:[.9154,.746,2.6174]},
      {role:10, left:far?12:56, right:far?10:58, min:[.3045,.717,-3.046], max:[.3249,.7399,-2.9867]},
      {role:14, left:far?2:12, right:far?2:14, min:[1.0521,.8467,-2.3861], max:[1.0712,.8555,-2.3477]},
      // Mirror repeaters supplement the front flash. Dedicated roles
      // 6 and 7 would suppress the indicator in the headlight cluster.
      {role:15, left:far?23:92, right:far?27:92, min:[1.1208,1.4884,.8478], max:[1.2554,1.5345,1.0148]},
    ]],
    ["TRX_AmberLens","Amber lens",far?54:130,far?180:492,[
      {role:13, left:far?4:9, right:far?6:9, min:[1.0101,.8079,2.3306], max:[1.0388,.8163,2.3664]},
      {role:13, left:far?17:51, right:far?18:56, min:[.1309,1.4293,2.4014], max:[.1757,1.4397,2.4052]},
      {role:13, left:far?15:39, right:0, min:[-.0224,1.4323,2.4017], max:[.0224,1.4417,2.4052]},
    ]],
    ["TRX_RubyLens","Ruby lens",far?261:1040,far?1137:5163,[
      {role:4, left:far?183:820, right:far?186:842, min:[.8005,1.005,-2.9739], max:[.9530,1.3765,-2.7305]},
      {role:5, left:far?10:59, right:0, min:[-.1041,1.9219,-1.0746], max:[.1041,1.9597,-1.057]},
    ]],
  ];
}
const nearRam = ram(false), farRam = ram(true);

const colorado: Source[] = [
  ["Colorado_Headlamp","Headlamp_Projectors",458,1374,[
    {role:1, left:229, right:229, min:[.51357,1.1243,2.21064], max:[.83944,1.28724,2.59021]},
  ]],
  ["Colorado_Tail","Brake_Lights",308,1602,[
    {role:4, left:267, right:267, min:[.70763,1.00852,-2.89356], max:[.85546,1.41923,-2.71315]},
  ]],
  ["Colorado_Stop","Center_Stop",70,240,[
    {role:5, left:80, right:0, min:[-.20681,1.86271,-.89918], max:[.20681,1.94408,-.84475]},
  ]],
  ["Colorado_Reverse","Reverse_Insert",22,54,[
    {role:11, left:9, right:9, min:[.71328,1.19728,-2.8932], max:[.81923,1.22934,-2.87341]},
  ]],
];
const centennial: Source[] = [
  // Follow both stacked clear covers. The original bulb cards extend
  // into the grille and down to the bumper. The upper rear bulbs stop only.
  ["CEN_ClearLens","Headlamp lens",166,696,[
    {role:1, left:116, right:116, min:[.57932,1.14765,2.41866], max:[.93006,1.43147,2.66368]},
  ]],
  ["CEN_Taillights","Taillamp",228,1104,[
    {role:4, left:184, right:184, min:[.79023,1.14469,-2.91802], max:[.96911,1.48222,-2.7098]},
  ]],
  ["CEN_BrakeBulbs","Brake",80,132,[
    {role:5, left:22, right:22, min:[.80648,1.35878,-2.90439], max:[.88243,1.4497,-2.87229]},
  ]],
  ["CEN_ReverseBulbs","Reverse",80,132,[
    {role:11, left:22, right:22, min:[.79986,1.15535,-2.90587], max:[.88746,1.26716,-2.87163]},
  ]],
];
// Both crew-cab tiers preserve the same optical inserts. The cab is
// asymmetric. Its rear draw also contains duplicate lenses and cabin trim.
// Use the original red cells and two narrow inboard inserts for reversing.
const crew: Source[] = [
  ["F150_Projectors","Projectors",238,666,[
    {role:1, left:111, right:0, min:[.62729,.86295,2.57768], max:[.83036,1.16893,2.75803]},
    {role:1, left:0, right:111, min:[.61519,.86295,2.58141], max:[.81886,1.16822,2.76127]},
  ]],
  ["F150_Tail","Tail",5499,19377,[
    {role:4, start:0, left:0, right:48, min:[.85757,1.0369,-2.87216], max:[.93208,1.16699,-2.78016]},
    {role:4, start:744, left:48, right:0, min:[.84288,1.0369,-2.87623], max:[.9178,1.16699,-2.78455]},
    {role:4, start:1572, left:0, right:22, min:[.88777,.92543,-2.85923], max:[.93955,1.00769,-2.78298]},
    {role:4, start:1638, left:22, right:0, min:[.87206,.92291,-2.86439], max:[.9242,1.00723,-2.78681]},
    {role:11, start:8784, left:0, right:8, min:[.86304,.92659,-2.88235], max:[.88549,1.00683,-2.86521]},
    {role:11, start:8856, left:8, right:0, min:[.84648,.92626,-2.88445], max:[.86898,1.00525,-2.87049]},
  ]],
];

const lightbody: Source[] = [
  ["LB85_Cab_Headlamp","Headlamp",26,66,[
    {role:1, left:11, right:11, min:[.375,.7795,2.24069], max:[.66988,.9333,2.27651]},
  ]],
  ["LB85_Cab_Tail","Tail",28,72,[
    {role:4, left:12, right:12, min:[.6929,.82149,-2.33246], max:[.80021,.97687,-2.22648]},
  ]],
  ["LB85_Cab_Reverse","Reverse",20,48,[
    {role:11, left:8, right:8, min:[.6941,.97916,-2.33144], max:[.80222,1.03234,-2.22545]},
  ]],
];

const projectors = /^(Headlamp_Projectors|Brake_Lights|Reverse_Insert|Center_Stop|Auxiliary_roofSpots|Auxiliary_brushSpots)$/;
const plans = new Map<string,{cab:string; sources:Source[]; covers:RegExp; emitters:RegExp}>([
  ["review-lightbody-85", {cab:"Lightbody_85", sources:lightbody, covers:/^$/, emitters:/^(Headlamp|Tail|Reverse)$/}],
  ["review-f450-platinum", {cab:"F450_Platinum", sources:heavy, covers:/^Clear_Optics$/, emitters:projectors}],
  ["review-cars3-2021-ram-1500-trx", {cab:"TRX_Crew_Cab", sources:nearRam,
    covers:/^(Lens|Ruby lens|Amber lens)$/, emitters:/^(Headlamp|Taillamp|Running light)$/}],
  ["review-colorado-z71", {cab:"Colorado_Z71", sources:colorado, covers:/^Clear_Optics$/, emitters:projectors}],
  ["review-silverado-centennial", {cab:"Centennial_CrewCab", sources:centennial,
    covers:/^(Headlamp lens|Rear lens)$/, emitters:/^(Headlamp|Taillamp|Brake|Reverse|Roof spots)$/}],
  ["review-f150-raptor-crew", {cab:"F150_Crew_Cab", sources:crew,
    covers:/^(Lens|Tail)$/, emitters:/^(Projectors|Tail|Signal)$/}],
]);
export const pickupOptics = (id:string) => plans.get(id);
export const hasPickupOptics = (id:string) => plans.has(id);

export function measurePickupOptics(id:string, root:Object3D) {
  const plan=pickupOptics(id);
  if (!plan) return;
  const cab=root.getObjectByName(plan.cab);
  if (!cab || cab.parent !== root) return;
  const cover=plan.sources===nearRam && cab.getObjectByName("TRX_ClearLens");
  const sources=cover instanceof Mesh && cover.geometry.index?.count===1785 ? farRam : plan.sources;
  const xyz:number[]=[], roles:number[]=[], faces:number[]=[];
  let headlights=0, brakes=0;
  let crewTail: Mesh | undefined;
  root.updateWorldMatrix(true,true);
  const local=root.matrixWorld.clone().invert();
  const point=new Vector3();
  for (const [name,material,vertices,indices,cells] of sources) {
    const found:Mesh[]=[];
    root.traverseVisible(m=>{ if (m instanceof Mesh && m.name===name) found.push(m); });
    const mesh=found[0];
    const markers=name==="TRX_AmberLens";
    if (found.length!==1 || mesh.parent!==cab || mesh instanceof InstancedMesh || mesh instanceof SkinnedMesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.name!==material) {
      if (markers) continue;
      return;
    }
    if (sources===crew && name==="F150_Tail") crewTail=mesh;
    const g=mesh.geometry, p=g.getAttribute("position"), idx=g.index;
    if (p?.itemSize!==3 || p.count!==vertices || idx?.count!==indices ||
        g.drawRange.start || g.drawRange.count<indices) {
      if (markers) continue;
      return;
    }
    const frame=new Matrix4().multiplyMatrices(local,mesh.matrixWorld);
    for (const {role,start,left,right,min,max} of cells) {
      const box=new Box3(new Vector3(...min),new Vector3(...max));
      const envelope=box.clone().expandByScalar(.003);
      const bounds=[new Box3(),new Box3()], counts=[0,0];
      const remap=new Map<string,number>();
      const central=(role===5 || markers) && right===0;
      const vertexStart=roles.length, faceStart=faces.length;
      const first=start ?? 0, end=start===undefined ? indices : first+(left+right)*3;
      // Skip unrelated vertices in the crew's shared trim. Preserve signed
      // coordinates for the overlay while comparing mirrored bounds.
      const points=new Map<number,{v:Vector3; key:string; side:number} | undefined>();
      const read=(j:number) => {
        if (points.has(j)) return points.get(j);
        point.fromBufferAttribute(p,j).applyMatrix4(frame);
        const side=central || point.x<0 ? 0 : 1;
        const v=point.clone();
        if (!central) point.x=Math.abs(point.x);
        const entry=(side ? right : left) && envelope.containsPoint(point)
          ? {v,key:v.toArray().join(","),side} : undefined;
        points.set(j,entry);
        return entry;
      };
      for (let i=first;i<end;i+=3) {
        const a=read(idx.getX(i)), b=read(idx.getX(i+1)), c=read(idx.getX(i+2));
        if (!a || !b || !c) continue;
        if (a.side!==b.side || a.side!==c.side) { counts[0]=-1; break; }
        counts[a.side]++;
        for (const {key,v,side} of [a,b,c]) {
          if (!remap.has(key)) {
            remap.set(key,roles.length);
            xyz.push(v.x,v.y,v.z);
            roles.push(role);
            point.copy(v);
            if (!central) point.x=Math.abs(point.x);
            bounds[side].expandByPoint(point);
          }
          faces.push(remap.get(key)!);
        }
      }
      if (counts[0]!==left || counts[1]!==right ||
          bounds.some((b,i)=>counts[i] && (b.min.distanceTo(box.min)>.003 || b.max.distanceTo(box.max)>.003))) {
        if (role===1 || role===4 || role===5 || role===11) return;
        // A missing accessory pair must not disable the stock road lamps.
        roles.length=vertexStart;
        xyz.length=3*vertexStart;
        faces.length=faceStart;
        continue;
      }
      if (role===1) headlights+=left+right;
      else if (role===4 || role===5) brakes+=left+right;
    }
  }
  const geometry = new BufferGeometry();
  if (crewTail) {
    const extra = addFordRearLamps(root,local,crewTail,true,xyz,roles,faces);
    brakes += extra.brakes;
    geometry.userData.fordRearComplete = extra.complete;
  }
  geometry.setAttribute("position",new BufferAttribute(new Float32Array(xyz),3));
  geometry.setAttribute("lensRole",new BufferAttribute(new Uint8Array(roles),1));
  geometry.setIndex(faces);
  geometry.userData.pickupReverse=true;
  if (plan.sources===nearRam) geometry.userData.trxLamps=true;
  return {geometry,headlights,brakes};
}
