import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhysicalMaterial,
  OrthographicCamera, Scene, WebGLRenderer } from "three";
import { liveries,trialDesign } from "../../src/vehicles/cosmetics/avenskyFinishes.ts";
import { applyTrialPaint } from "../../src/vehicles/cosmetics/trialFinish.ts";
import { mountRallyLamps, rallyBase } from "../../src/vehicles/cosmetics/rallyKit.ts";
import { fittedWheel } from "../../src/vehicles/cosmetics/fittedWheel.ts";
import { initialWheels } from "../../src/game/heroes/wheelStudio.ts";
export function measure(){
  const renderer=new WebGLRenderer({antialias:false,preserveDrawingBuffer:true});
  const scene=new Scene(),car=new Group();
  scene.background=new Color(0x09131c);
  renderer.setSize(320,192);
  const camera=new OrthographicCamera(-3,3,1.8,-1.8,.1,40);
  camera.position.set(5,3.4,7);camera.lookAt(0,0,0);
  const sun=new DirectionalLight(0xffffff,2.5);sun.position.set(3,7,6);
  scene.add(car,sun,new HemisphereLight(0xffffee,0x677183,1.2));
  const body=new Mesh(new BoxGeometry(1.85,1.4,4.3),new MeshPhysicalMaterial({name:"Car Paint"}));
  body.name="Front";car.add(body);
  const lamps=mountRallyLamps(car,rallyBase);
  if(!lamps)throw Error("Expected both auxiliary mounts");
  // Three allocates its own renderer textures. Measure the same scene with
  // no rolling gear, then require an exact return to that baseline.
  renderer.render(scene,camera);
  const baseline=renderer.info.memory.textures;
  const wheels=[];
  for(const [i,rim] of ["rally","wire","mesh","turbine"].entries()){
    const rig=fittedWheel({...initialWheels("brz").front,rim,tread:"at"},1.4,1,0);
    rig.mesh.rotation.y=i%2?Math.PI/2:-Math.PI/2;
    rig.mesh.scale.setScalar(.24);
    rig.mesh.position.set(i%2?.95:-.95,-.45,i<2?-1.35:1.35);
    car.add(rig.mesh);wheels.push(rig);
  }
  const gl=renderer.getContext();
  const draw=()=>{
    const start=performance.now();
    renderer.render(scene,camera);
    const data=new Uint8Array(320*192*4);
    gl.readPixels(0,0,320,192,gl.RGBA,gl.UNSIGNED_BYTE,data);
    return {ms:Math.round((performance.now()-start)*10)/10,calls:renderer.info.render.calls,data};
  };
  const signatures=new Set();
  let first,warm,lightChange=0;
  for(const p of liveries){
    const release=applyTrialPaint(car,rallyBase,trialDesign(p));
    const frame=draw();
    signatures.add(frame.data.reduce((sum,n,i)=>sum+n*(i%4+1),0));
    if(!first){
      first=frame;
      lamps.setLights(true);
      warm=draw();
      lightChange=warm.data.reduce((n,c,i)=>n+(c!==first.data[i]?1:0),0);
      lamps.setLights(false);
    }
    release();
  }
  const liveTreadTextures=renderer.info.memory.textures-baseline;
  const treadMaps=new Set(wheels.map(rig=>rig.mesh.material.at(-1).map));
  if(treadMaps.has(null))throw Error("Missing tire artwork");
  let disposed=0;
  for(const map of treadMaps)map.addEventListener("dispose",()=>disposed++);
  for(const rig of wheels){rig.mesh.removeFromParent();rig.dispose();}
  lamps.dispose();
  renderer.render(scene,camera);
  const stats={baseline,treadMaps:treadMaps.size,disposed,designs:liveries.length,uniquePaints:signatures.size,rimSets:wheels.length,liveTreadTextures,
    afterRemoval:renderer.info.memory.textures-baseline,contextError:gl.getError(),lightChange,
    coldCalls:first.calls,warmCalls:warm.calls,coldReadbackMs:first.ms,warmReadbackMs:warm.ms};
  body.geometry.dispose();body.material.dispose();renderer.dispose();
  return stats;
}
