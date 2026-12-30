import { BoxGeometry, BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, PlaneGeometry } from "three";

// The grille letters share roof paint. Tailgate lettering and the pressed
// centre trim share the black window surrounds, but not their vertices.
type Region = readonly [number,number,number,number,number,number,number,number,number,number];
const front: Region = [504,706,599,846,-.173,.163,.010,.062,2.402,2.411];
const script: Region = [2915,3410,3466,4278,.364,.614,.201,.223,-2.425,-2.384];
const panel: Region = [1837,2176,2306,2634,-.355,.345,.180,.246,-2.441,-2.413];

export function removeLandCruiserMarks(mesh: Mesh) {
  const source=mesh.geometry, index=source.index, position=source.attributes.position;
  if (!(mesh.material instanceof MeshStandardMaterial) || !position || !index || source.groups.length) return;
  const rear=mesh.name==="TRIM_GEO_6" && mesh.material.name==="landcruiser_plas_black_shine" &&
    position.count===4874 && index.count===11739;
  if (!rear && !(mesh.name==="TRIM_GEO_5" && mesh.material.name==="roof_secondary" &&
    position.count===2117 && index.count===5283)) return;
  for (const [start,end,first,limit,x0,x1,y0,y1,z0,z1] of rear ? [script,panel] : [front]) {
    for (let i=start*3; i<end*3; i++) {
      const v=index.getX(i), x=position.getX(v), y=position.getY(v), z=position.getZ(v);
      if (!(v>=first && v<limit && x>=x0 && x<=x1 && y>=y0 && y<=y1 && z>=z0 && z<=z1)) return;
    }
  }
  const [start,end]=rear ? script : front;
  const kept=new Uint16Array(index.count-(end-start)*3);
  kept.set(index.array.subarray(0,start*3));
  kept.set(index.array.subarray(end*3),start*3);
  const plain=new BufferGeometry();
  for (const [name,attribute] of Object.entries(source.attributes)) plain.setAttribute(name,attribute);
  plain.setIndex(new BufferAttribute(kept,1));
  mesh.geometry=plain;
  let insert: Mesh<PlaneGeometry | BoxGeometry,MeshStandardMaterial>;
  if (rear) {
    // Keep the structural backing and follow its convex profile over the embossing.
    const trim=new PlaneGeometry(.697,.063,24,1);
    const p=trim.attributes.position;
    for (let i=0;i<p.count;i++) {
      const x=p.getX(i);
      p.setXYZ(i,-.005-x,.2126+p.getY(i),-2.444+.15*x*x);
    }
    trim.computeVertexNormals();
    insert=new Mesh(trim,mesh.material);
    insert.name="Liftgate satin trim";
  } else {
    // The grille itself is cut out in the shape of the letters. Fill that
    // recess with a graphite slat, including side walls for oblique views.
    insert=new Mesh(new BoxGeometry(.374,.070,.014),new MeshStandardMaterial({
      color:0x27292b,roughness:.56,metalness:.16,
    }));
    insert.position.set(-.005,.0355,2.402);
    insert.name="Grille centre slat";
  }
  mesh.add(insert);
  return ()=>{
    insert.removeFromParent();
    insert.geometry.dispose();
    if (!rear) insert.material.dispose();
    if (mesh.geometry===plain) mesh.geometry=source;
    plain.dispose();
  };
}
