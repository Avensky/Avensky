import type { Group } from "three";
import { disposeVehicleAsset } from "../../game/preview/disposeVehicleAsset";

export function releaseLocalScene(scene:Group) {
  const bitmaps=new Set<ImageBitmap>();
  scene.traverse(node=>{
    if(!("material" in node)) return;
    for(const material of Array.isArray(node.material)?node.material:[node.material]){
      for(const value of Object.values(material as object)){
        if(value?.isTexture && value.image?.close) bitmaps.add(value.image);
      }
    }
  });
  disposeVehicleAsset(scene);
  bitmaps.forEach(image=>image.close());
}
