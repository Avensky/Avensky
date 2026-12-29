import { Box3, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Raycaster, TorusGeometry, Vector3, type Object3D } from "three";

export const rallyBase="review-wrx-sti-sti";

// No source part geometry or material is imported. Locate a solid pair of
// seats on the loaded nose in its native +Z frame. Refuse unsupported fits.
export function mountRallyLamps(root:Object3D, model:string) {
  if(model!==rallyBase || root.getObjectByName("Avensky rally lamps"))return;
  root.updateWorldMatrix(true,true);
  const frame=root.parent?.matrixWorld.clone()??new Matrix4();
  const inverse=frame.clone().invert();
  const shell:Mesh[]=[], bounds=new Box3();
  root.traverseVisible(node=>{
    if(!(node instanceof Mesh)||!node.geometry.attributes.position)return;
    if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
    const box=node.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(node.matrixWorld));
    bounds.union(box);
    if(box.max.z>0)shell.push(node);
  });
  const size=bounds.getSize(new Vector3()), middle=bounds.getCenter(new Vector3());
  if(size.z<3.5||size.z>5.5||size.x<1.5||size.x>2.4||size.y<1||size.y>2)return;
  const ray=new Raycaster();
  const direction=new Vector3(0,0,-1).transformDirection(frame);
  function contact(x:number,y:number) {
    ray.set(new Vector3(x,y,bounds.max.z+.2).applyMatrix4(frame),direction);
    const hit=ray.intersectObjects(shell,false).find(h=>{
      const node=h.object as Mesh;
      const m=Array.isArray(node.material)?node.material[h.face?.materialIndex??0]:node.material;
      return m?.visible;
    });
    if(!hit || !hit.face || !/^front(?:[_. ]?(?:bumper|bar|vertical[_. ]?bar|fascia|panel))?(?:[_. ]*\d+)?$/i.test(hit.object.name)) return;
    if(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(direction)>-.55)return;
    const p=hit.point.applyMatrix4(inverse);
    if(bounds.max.z-p.z>.115)return;
    return {p,host:hit.object};
  }
  let pair:ReturnType<typeof contact>[]=[];
  for(const level of [.36,.31,.41]) {
    const y=bounds.min.y+size.y*level;
    const left=contact(middle.x-.29,y),right=contact(middle.x+.29,y);
    if(left&&right&&Math.abs(left.p.z-right.p.z)<.015) {pair=[left,right];break;}
  }
  if(!pair.length)return;
  const housing=new MeshStandardMaterial({color:0x19222b,roughness:.44,metalness:.44});
  const trim=new MeshStandardMaterial({color:0xd6a455,roughness:.28,metalness:.74});
  const led=new MeshStandardMaterial({color:0xbcc8cd,roughness:.21,metalness:.57,emissive:0xffe8b0,emissiveIntensity:0});
  const glass=new MeshStandardMaterial({color:0xe5f6ff,transparent:true,opacity:.18,roughness:.08,depthWrite:false});
  const shellGeo=new CylinderGeometry(.093,.072,.058,32).rotateX(Math.PI/2);
  const bezel=new TorusGeometry(.084,.006,6,32);
  const emitter=new CylinderGeometry(.08,.078,.009,28).rotateX(Math.PI/2);
  const cover=new CylinderGeometry(.079,.079,.003,32).rotateX(Math.PI/2);
  const mounts:Group[]=[],stems:CylinderGeometry[]=[];
  for(const seat of pair){
    if(!seat)continue;
    const {p,host}=seat;
    const mount=new Group();
    mount.name="Avensky rally lamps";
    mount.matrixAutoUpdate=false;
    mount.matrix.copy(host.matrixWorld).invert().multiply(frame).multiply(new Matrix4().makeTranslation(p.x,p.y,bounds.max.z+.036));
    const reach=bounds.max.z-p.z+.012;
    const stem=new CylinderGeometry(.019,.027,reach,10).rotateX(Math.PI/2);
    stems.push(stem);
    for(const [geo,material,z,name] of [[stem,housing,-.027-reach/2,"lamp bracket"],
        [shellGeo,housing,0,"lamp housing"],[bezel,trim,.032,"lamp bezel"],
        [emitter,led,.032,"rally emitter"],[cover,glass,.04,"rally lens"]] as const){
      const mesh=new Mesh(geo,material);
      mesh.name=name;
      mesh.position.z=z;
      mount.add(mesh);
    }
    host.add(mount);mounts.push(mount);
  }
  let disposed=false;
  return {
    setLights(on:boolean){led.emissiveIntensity=on?2.3:0;},
    dispose(){
      if(disposed)return;
      disposed=true;
      mounts.forEach(node=>node.removeFromParent());
      for(const r of [housing,trim,led,glass,shellGeo,bezel,emitter,cover,...stems])r.dispose();
    }
  };
}
