import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, Matrix4, Box3 } from "three";

// Preview-only oven mitts. Fit the two padded sections to the posed
// skin in the palm frame so the cloth follows both grip and recovery.
// The mitts stay on the actor; there is no attachment to the tray.
export function bindOvenMitts(stage,sides){
  const cloth=new MeshStandardMaterial({color:0xd9a45f,roughness:.94});
  const trim=new MeshStandardMaterial({color:0x834a30,roughness:1});
  const pad=new SphereGeometry(1,24,16);
  const pos=pad.attributes.position;
  for(let i=0;i<pos.count;i++){
    const shape=n=>Math.sign(n)*Math.pow(Math.abs(n),.6);
    pos.setXYZ(i,shape(pos.getX(i)),shape(pos.getY(i)),shape(pos.getZ(i)));
  }
  pad.computeVertexNormals();
  const root=new Group();
  root.name="oven mitts";
  stage.add(root);
  root.visible=false;
  const handSets=sides.map(s=>{
    const group=new Group();
    group.name=s.right?"right oven mitt":"left oven mitt";
    root.add(group);
    const clothPart=(name,material)=>{
      const mesh=new Mesh(pad,material);
      mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
      return mesh;
    };
    const main=clothPart("padded mitten",cloth),thumb=clothPart("thumb pocket",cloth),cuff=clothPart("cuff",trim);
    const side=s.right?"r":"l",pattern=new RegExp("^(hand|index_0[123]|middle_0[123]|ring_0[123]|pinky_0[123]|thumb_0[123])_"+side+"$");
    const skin=[];
    // Only skin (and any fitted base gloves) belonging to this hand.
    stage.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const indices=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
      if(!indices||!weights)return;
      const vertices=[];
      for(let i=0;i<indices.count;i++){
        let bone=mesh.skeleton.bones[indices.getX(i)],max=weights.getX(i);
        for(let j=1;j<4;j++)if(weights.getComponent(i,j)>max){bone=mesh.skeleton.bones[indices.getComponent(i,j)];max=weights.getComponent(i,j);}
        if(bone && pattern.test(bone.name))vertices.push([i,bone.name.startsWith("thumb")]);
      }
      if(vertices.length)skin.push({mesh,vertices});
    });
    const frame=new Matrix4(),inverse=new Matrix4(),p=new Vector3(),points=[new Box3(),new Box3()];
    return {group,main,thumb,cuff,s,skin,frame,inverse,p,points};
  });
  const center=new Vector3(),size=new Vector3(),up=new Vector3(),across=new Vector3(),forward=new Vector3(),origin=new Vector3(),rot=new Matrix4();
  function fit(mesh,bounds,padding){
    bounds.getCenter(center);bounds.getSize(size).multiplyScalar(.5);
    mesh.position.copy(center);mesh.scale.copy(size).add(padding);
  }
  return {update(visible){
    root.visible=visible;
    if(!visible)return;
    stage.updateMatrixWorld(true);
    for(const {group,main,thumb,cuff,s,skin,frame,inverse,p,points} of handSets){
      s.hand.getWorldPosition(origin);
      s.middle.getWorldPosition(forward).sub(origin).normalize();
      up.copy(s.palm).applyQuaternion(s.hand.getWorldQuaternion(group.quaternion)).negate();
      across.crossVectors(up,forward).normalize();
      up.crossVectors(forward,across).normalize();
      frame.makeBasis(across,up,forward).setPosition(origin);
      inverse.copy(frame).invert();
      rot.copy(stage.matrixWorld).invert().multiply(frame);
      rot.decompose(group.position,group.quaternion,group.scale);
      points.forEach(b=>b.makeEmpty());
      for(const {mesh,vertices} of skin){
        mesh.skeleton.update();
        for(const [i,isThumb] of vertices){
          mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
          points[isThumb?1:0].expandByPoint(p);
        }
      }
      // Skeleton fallback keeps the preview useful on a different fitted rig.
      if(points[0].isEmpty())points[0].set(new Vector3(-.039,-.019,-.016),new Vector3(.039,.018,.135));
      if(points[1].isEmpty())points[1].set(new Vector3(.012,-.022,.014),new Vector3(.05,.012,.072));
      fit(main,points[0],new Vector3(.009,.009,.035));
      fit(thumb,points[1],new Vector3(.008,.007,.01));
      cuff.position.set(0,0,-.018);
      cuff.scale.set(Math.max(.035, main.scale.x*.85),Math.max(.025,main.scale.y*.75),.036);
    }
    root.updateMatrixWorld(true);
  }};
}
