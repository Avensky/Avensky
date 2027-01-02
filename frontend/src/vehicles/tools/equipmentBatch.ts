import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Quaternion } from "three";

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
