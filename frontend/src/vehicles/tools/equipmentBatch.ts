import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, type Object3D, type Quaternion } from "three";

type P = [number,number,number];
type Piece = (g:BufferGeometry, c:number, pos:P, turn?:Quaternion) => void;

// Bake each rigid assembly into one indexed draw. Own only new accessory
// geometry. Donor meshes, materials and transforms are never changed.
export function equipmentBatch() {
  const position:number[]=[], normal:number[]=[], color:number[]=[], index:number[]=[];
  const paint=new Color();
  const add:Piece=(g,c,p,q)=>{
    if(q) g.applyQuaternion(q);
    g.translate(...p);
    const a=g.attributes.position, n=g.attributes.normal;
    const offset=position.length/3;
    paint.setHex(c);
    for(let i=0;i<a.count;++i) {
      position.push(a.getX(i),a.getY(i),a.getZ(i));
      normal.push(n.getX(i),n.getY(i),n.getZ(i));
      color.push(paint.r,paint.g,paint.b);
    }
    for(let i=0;i<(g.index?.count ?? a.count);++i)index.push(offset+(g.index?.getX(i) ?? i));
    g.dispose();
  };
  function finish(name:string, metalness:number, roughness:number) {
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(position,3));
    g.setAttribute("normal",new Float32BufferAttribute(normal,3));
    g.setAttribute("color",new Float32BufferAttribute(color,3));
    g.setIndex(index);
    g.computeBoundingBox();g.computeBoundingSphere();
    const mesh=new Mesh(g,new MeshStandardMaterial({vertexColors:true,roughness,metalness}));
    mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;
    return mesh;
  }
  return {add,finish};
}

// The active garage, parked and driver copies have different transforms.
// Keep one set of immutable buffers per kit until the last copy detaches.
const activeKits=new Map<string,{model:Group; users:number}>();
export function attachEquipment(parent:Object3D,key:string,build:()=>Group) {
  const entry=activeKits.get(key) ?? {model:build(),users:0};
  activeKits.set(key,entry);
  entry.users++;
  const group=entry.model.clone();
  parent.add(group);
  let attached=true;
  function dispose(){
    if(!attached)return;
    attached=false;
    group.removeFromParent();
    if(--entry.users!==0)return;
    activeKits.delete(key);
    for(const mesh of entry.model.children)if(mesh instanceof Mesh) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return {group,dispose};
}
