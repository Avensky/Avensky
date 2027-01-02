import type { BufferGeometry, Mesh, MeshStandardMaterial, Object3D } from "three";

type Part = Mesh<BufferGeometry, MeshStandardMaterial>;
function part(node:Object3D | undefined, name:string, vertices:number, indices:number): node is Part {
  const mesh=node as Part | undefined;
  return !!mesh?.isMesh && !!mesh.material?.isMeshStandardMaterial && mesh.material.name===name &&
    mesh.geometry.attributes.position?.count===vertices && mesh.geometry.index?.count===indices &&
    mesh.position.lengthSq()<1e-10 && Math.abs(mesh.quaternion.w)>1-1e-8 &&
    mesh.scale.toArray().every(v=>Math.abs(v-1)<1e-6);
}

function roof(root:Object3D) {
  const rack=root.getObjectByName("F450_Spare_Rack");
  if (!rack || rack.parent?.name!=="F450_Platinum" || Math.abs(rack.position.x)>.0001 ||
      Math.abs(rack.position.y-2.0857)>.0001 || Math.abs(rack.position.z-.189)>.0001) return;
  const frame=rack.getObjectByName("Rack_Frame"), spare=rack.getObjectByName("Rack_Spare");
  if (!part(frame,"F450_Trim",1899,6606) || frame.parent!==rack ||
      !(part(spare,"F450_Undertray",157,714) || part(spare,"Tire_Truck",157,714)) || spare.parent!==rack) return;
  return {frame,spare};
}

// Keep the authored stowed silhouette, hub, tie-downs and UVs. The spare
// occupies the same lower-left tire atlas cell as the rolling duals, but
// the export assigned the floor texture. The wheel rig can live separately.
export function fitF450Spare(...roots:Object3D[]) {
  const fit=roots.map(roof).find(Boolean);
  const tire=roots.map(root=>root.getObjectByName("Rubber_Rear_Left")).find(Boolean);
  if (!fit || !part(tire,"Tire_Truck",1234,7104) || tire.parent?.name!=="Tire_Rear_Left" ||
      !tire.material.map || !tire.material.visible) return;
  const {spare}=fit, original=spare.geometry, floor=spare.material, rubber=tire.material;
  if (floor.name!=="F450_Undertray") return;
  const {position,uv}=original.attributes;
  if (uv?.count!==157 || uv.itemSize!==2 || position.itemSize!==3) return;
  // Local top of the three transverse rails. Only flatten the loaded
  // underside. Moving the entire spare would raise it through its straps.
  const support=.08686, contact:number[]=[];
  let shoulder=0;
  for (let i=0;i<position.count;i++) {
    const y=position.getY(i), radius=Math.hypot(position.getX(i),position.getZ(i)+.00281);
    const u=uv.getX(i),v=uv.getY(i);
    if (!(u>=0 && u<=.5 && v>=.5 && v<=1 && y>=.0697 && y<=.3378 && radius<=.452)) return;
    if (radius>.444 && Math.hypot(u-.25,v-.75)>.24) shoulder++;
    if (y<support) contact.push(i);
  }
  if (contact.length!==17 || shoulder!==56) return;
  const mounted=original.clone();
  for (const i of contact) mounted.attributes.position.setY(i,support);
  mounted.computeVertexNormals();
  mounted.computeBoundingBox();
  mounted.computeBoundingSphere();
  spare.geometry=mounted;
  spare.material=rubber;
  let active=true;
  return ()=>{
    if (!active) return;
    active=false;
    if (spare.geometry===mounted) spare.geometry=original;
    if (spare.material===rubber) spare.material=floor;
    mounted.dispose();
  };
}

// The wheel face, center and three straps share a draw with the roof rack.
// Drop only complete connected islands. A crossbar with vertices inside
// the spare footprint must remain intact, including the central segment.
export function removeF450Spare(root:Object3D) {
  const fit=roof(root);
  if (!fit?.spare.visible) return;
  const {frame,spare}=fit;
  const source=frame.geometry, pos=source.attributes.position, index=source.index!;
  const parent=Int32Array.from({length:pos.count},(_,i)=>i);
  function find(i:number) {
    while (parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i]; }
    return i;
  }
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if (![a,b,c].every(j=>Number.isInteger(j) && j>=0 && j<pos.count)) return;
    const root=find(a);
    parent[find(b)]=root;
    parent[find(c)]=root;
  }
  const fixed=new Set<number>();
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    if (!(Math.abs(x)<.405 && y>.064 && y<.348 && z>-.46 && z<.281)) fixed.add(find(i));
  }
  const keep:number[]=[],cargo=new Set<number>();
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if (fixed.has(find(a))) keep.push(a,b,c);
    else { cargo.add(a); cargo.add(b); cargo.add(c); }
  }
  if (keep.length!==1654*3 || cargo.size!==509) return;
  const empty=source.clone().setIndex(keep);
  frame.geometry=empty;
  spare.visible=false;
  let active=true;
  return ()=>{
    if (!active) return;
    active=false;
    if (frame.geometry===empty) frame.geometry=source;
    spare.visible=true;
    empty.dispose();
  };
}
