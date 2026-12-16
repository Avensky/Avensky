import { CylinderGeometry, Group, Matrix4, SphereGeometry, Vector3 } from "three";
import { boardTop } from "./produce-motion.mjs";
import { spoonDock, spoonLength, tasteState } from "./taste-motion.mjs";

export function tastingSpoon(root,part,box){
  const spoon=new Group(),brass=0xe4b974,jade=0x245b68;
  root.add(spoon);
  spoon.name="spoon";
  part(spoon,"handle",new CylinderGeometry(.0068,.0068,.11,32),jade,0,0,0);
  part(spoon,"stem",new CylinderGeometry(.003,.003,.065,20),brass,0,.0875,0);
  const cup=part(spoon,"spoon bowl",new SphereGeometry(1,32,20),brass,0,spoonLength-.02,0);
  cup.scale.set(.013,.02,.005);
  const sample=part(spoon,"sample",new SphereGeometry(1,32,16),0xe48432,0,spoonLength-.018,.0038);
  sample.scale.set(.011,.018,.005);

  const [x,y,z]=spoonDock;
  box("spoon rest",x,boardTop+.006,.278,.066,.012,.242,jade);
  // Two supports leave the handle clear from above and below.
  for(const [d,depth] of [[.135,.005],[-.051,.0068]]){
    const h=y-depth-boardTop;
    part(root,"support",new CylinderGeometry(.007,.016,h-.012,24),jade,
      x-.05*d,boardTop+.006+h/2,z-d);
    part(root,"trim",new CylinderGeometry(.01,.011,.004,24),brass,
      x-.05*d,boardTop+h-.014,z-d);
  }
  const sampleAnchor=sample.position.clone(),anchor=spoon.position.clone(),axis=new Vector3(),side=new Vector3(),up=new Vector3(0,1,0);
  const normal=new Vector3(),basis=new Matrix4();
  function draw(t,hero){
    const q=tasteState(t,hero==="Vesper"?1:0);
    spoon.position.set(...q.center);
    anchor.copy(spoon.position);
    axis.set(...q.shaft);
    side.crossVectors(axis,up).normalize();
    normal.crossVectors(side,axis);
    spoon.quaternion.setFromRotationMatrix(basis.makeBasis(side,axis,normal));
    // Bring the soup to the leading edge for Vesper without shifting the rigid bowl.
    sample.position.y=spoonLength-(hero==="Vesper"?.01615:.018);
    sampleAnchor.y=sample.position.y;
    sample.scale.z=.005*q.sample;
    sample.visible=q.sample>0;
  }
  return {spoon,anchor,draw,sample,sampleAnchor};
}
