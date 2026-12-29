// Full-detail client rendering. The only output is aggregate QA data.
// No model bytes, images or individual frames leave the local browser.
import {
  AmbientLight, DirectionalLight, Mesh, OrthographicCamera, Scene,
  WebGLRenderer, WebGLRenderTarget
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { embeddedTextureImages } from "../../src/assets/embeddedTextureImages.ts";
import { prepareVehicleVisual } from "../../src/vehicles/tools/vehicleMaterials.ts";
import { mountWorkshopPaint } from "../../src/vehicles/cosmetics/panelFinish.ts";
import { vehicleModelUrl } from "../../src/vehicles/assetCatalog.ts";
import { coupePanels } from "../../src/vehicles/cosmetics/coupePanels.ts";
import { coastBuilds } from "../../src/vehicles/cosmetics/bodyKits.ts";

function changed(a,b) {
  let count=0;
  for(let i=0;i<a.length;i+=4) {
    if (Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+
      Math.abs(a[i+2]-b[i+2])+Math.abs(a[i+3]-b[i+3])>12) count++;
  }
  return count;
}
export async function measure() {
  const decoder=new DRACOLoader().setDecoderPath("/draco/");
  const loader=new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder);
  loader.register(embeddedTextureImages);
  const {scene:source}=await loader.loadAsync(vehicleModelUrl("brz"));
  const car=prepareVehicleVisual(source,"brz");
  const workshop=mountWorkshopPaint(car.root,"brz");
  const scene=new Scene(), key=new DirectionalLight(0xffffff,2.5);
  key.position.set(-2,5,4);
  scene.add(car.root,key,new AmbientLight(0xffffff,1.5));
  const width=640,height=384;
  const camera=new OrthographicCamera(-2.6,2.6,1.56,-1.56,.1,30);
  const renderer=new WebGLRenderer({alpha:true});
  const target=new WebGLRenderTarget(width,height);
  renderer.setRenderTarget(target);
  const calls=new Set();
  function draw(view) {
    camera.position.set(...view);
    camera.lookAt(0,.68,0);
    renderer.render(scene,camera);
    calls.add(renderer.info.render.calls);
    const pixels=new Uint8Array(4*width*height);
    renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    return pixels;
  }
  const views=[];
  const trim=["Mesh191_body_0","BUMPER_REAR","TRUNK_SPOILER",
    "MUFFLER_LEFT_01","MUFFLER_LEFT_03","MUFFLER_RIGHT_01","MUFFLER_RIGHT_03"];
  const panelNames=[...new Set([...coupePanels,...trim])];
  const parts=panelNames.map(name=>car.root.getObjectByName(name));
  const before=parts.map(m=>m?.geometry);
  const diagnostics={
    missing:panelNames.filter((_,i)=>!parts[i]),
    meshes:parts.filter(m=>m instanceof Mesh).length,
    mismatch:[],visible:[],
  };
  // A single lost tip can be hidden behind a bumper in every camera.
  // Inspect the actual position streams, including overlapping trim/arch slots.
  function inspect(stage,expected) {
    for (const [i,mesh] of parts.entries()) {
      const name=panelNames[i];
      if (!(mesh instanceof Mesh)) continue;
      const fitted=expected.includes(name);
      if (!fitted && mesh.geometry===before[i]) continue;
      if (fitted && mesh.geometry!==before[i] && mesh.visible) {
        const a=before[i].attributes.position, b=mesh.geometry.attributes.position;
        if (a.count===b.count && displaced(a,b)) continue;
      }
      diagnostics.mismatch.push({stage,name,fitted});
    }
  }
  function displaced(a,b) {
    for(let i=0;i<a.count;i++) {
      if(Math.abs(a.getX(i)-b.getX(i))+Math.abs(a.getY(i)-b.getY(i))+
        Math.abs(a.getZ(i)-b.getZ(i))>1e-6) return true;
    }
    return false;
  }
  try {
    for (const [angle,side] of Object.entries({
      front:[4.5,2.1,7.5],rear:[-4.5,2.1,-7.5],side:[8.6,2.1,.8],
    })) {
      await workshop.update({});
      const original=draw(side);
      await workshop.update(coastBuilds.base);
      const base=draw(side);
      await workshop.update({...coastBuilds.wide,coupeBody:"factory"});
      inspect("trim",trim);
      const trimmed=draw(side);
      await workshop.update({coupeBody:"wide"});
      inspect("arches",coupePanels);
      const arches=draw(side);
      await workshop.update(coastBuilds.wide);
      const complete=draw(side);
      inspect("wide",panelNames);
      diagnostics.visible.push(complete.reduce((n,v,i)=>n+Number(i%4===3 && v>0),0));
      await workshop.update({});
      const restored=draw(side);
      inspect("reset",[]);
      views.push({angle,trimOnly:changed(original,trimmed),base:changed(original,base),wide:changed(original,arches),
        trim:changed(arches,complete),build:changed(base,complete),reset:changed(original,restored)});
    }
    return {views,diagnostics,drawCounts:[...calls],contextError:renderer.getContext().getError()};
  } finally {
    workshop.dispose();
    car.dispose();
    target.dispose();
    renderer.dispose();
    decoder.dispose();
  }
}
