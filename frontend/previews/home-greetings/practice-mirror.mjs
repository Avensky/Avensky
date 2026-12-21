import { Group, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Vector3, WebGLRenderTarget } from "three";

// The preview camera is orthographic. Project each glass corner through
// the reflected view so the image stays registered while orbiting or zooming.
export function practiceMirror(parent,box) {
  const frame=new Group(), distance=.79, width=1.36;
  parent.add(frame);
  frame.position.set(-distance,1.582,0);
  for(const side of [-1,1]){
    box([.036,.282,.036],[.017,-.576,side*.364],0xa57746,frame);
    box([.042,.87,.025],[-.012,0,side*(width/2+.0125)],0x875635,frame);
    box([.042,.025,width],[-.012,side*.4225,0],0x875635,frame);
  }
  const target=new WebGLRenderTarget(768,768);
  const glass=new Mesh(new PlaneGeometry(width,.82),new MeshBasicMaterial({map:target.texture,color:0xf4fafa}));
  glass.rotation.y=Math.PI/2;
  frame.add(glass);
  frame.visible=false;
  const virtual=new OrthographicCamera();
  const point=new Vector3(),normal=new Vector3(),direction=new Vector3();
  function reflect(renderer,scene,camera){
    frame.visible=false;
    camera.updateMatrixWorld();
    glass.getWorldPosition(point);
    glass.getWorldDirection(normal);
    camera.getWorldDirection(direction);
    if(direction.dot(normal)>=-.001)return;
    virtual.copy(camera,false);
    virtual.position.addScaledVector(normal,2*normal.dot(point.sub(camera.position)));
    virtual.up.reflect(normal);
    virtual.lookAt(point.copy(virtual.position).add(direction.reflect(normal)));
    virtual.updateMatrixWorld();
    const {position,uv}=glass.geometry.attributes;
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(glass.matrixWorld).project(virtual);
      uv.setXY(i,.5+.5*point.x,.5+.5*point.y);
    }
    uv.needsUpdate=true;
    const previous=renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,virtual);
    } finally {
      renderer.setRenderTarget(previous);
    }
    frame.visible=true;
  }
  return {
    available:()=>frame.parent===parent && glass.parent===frame,
    hide:()=>{frame.visible=false;},
    reflect,
  };
}
