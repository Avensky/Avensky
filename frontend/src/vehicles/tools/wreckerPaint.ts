import {
  LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, RepeatWrapping,
  SkinnedMesh, SRGBColorSpace, Texture, type Object3D,
} from "three";

// Both W09 builds keep the striped boxes in the same 4K atlas. Only the
// original cab has baked lettering. The TRX door lettering is a separate mesh.
export function fitWreckerPaint(root: Object3D): (() => void) | undefined {
  const mesh = root.getObjectByName("towtruck_LOD0")?.getObjectByName("Mesh");
  if (!(mesh instanceof SkinnedMesh) || mesh.parent?.name !== "towtruck_LOD0") return;
  const source = mesh.material, g = mesh.geometry;
  const n = g.getAttribute("position")?.count, uv = g.getAttribute("uv"), red = n === 6403;
  if ((!red && n !== 635) || g.index?.count !== (red ? 15648 : 1740) || g.groups.length ||
      uv?.count !== n || uv.itemSize !== 2 || uv.getX(0) !== Math.fround(red ? .92029917 : .462641) ||
      uv.getY(n - 1) !== Math.fround(.19898196) || !(source instanceof MeshPhysicalMaterial) ||
      source.name !== "Tow | body Material" || source.transparent || !source.depthWrite ||
      source.normalMap?.name !== "body Material Normal" || source.roughnessMap?.name !== "body Material roughness" ||
      source.metalnessMap !== source.roughnessMap) return;
  const map = source.map, image = map?.image as { width?: number; height?: number } | undefined;
  if (!map || map.name !== "body Material AlbedoTransparency" || image?.width !== 4096 || image.height !== 4096 ||
      map.channel !== 0 || map.flipY || map.colorSpace !== SRGBColorSpace || map.anisotropy !== 1 ||
      map.minFilter !== LinearMipmapLinearFilter || map.magFilter !== LinearFilter || !map.generateMipmaps ||
      map.wrapS !== RepeatWrapping || map.wrapT !== RepeatWrapping || map.offset.lengthSq() ||
      map.repeat.x !== 1 || map.repeat.y !== 1 || map.rotation || !map.matrixAutoUpdate) return;

  // Own both Source and sampler. The original decoded JPEG stays shared.
  const paint = source.clone(), detail = new Texture(map.image);
  detail.name = map.name;
  detail.userData = { ...map.userData };
  detail.colorSpace = map.colorSpace;
  detail.flipY = false;
  detail.wrapS = detail.wrapT = RepeatWrapping;
  detail.anisotropy = 8;
  detail.needsUpdate = true;
  paint.map = detail;

  // Keep trilinear minification and use half a mip more detail on the
  // lettered doors and toolboxes. Preserve any earlier garage shader.
  const key = source.customProgramCacheKey();
  paint.customProgramCacheKey = () => key + "|w09-paint";
  paint.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
      bool sideBox = vMapUv.x < .47 && vMapUv.y > .032 && vMapUv.y < .135;
      bool door = vMapUv.x > .26 && vMapUv.x < .57 && vMapUv.y > .74;
      diffuseColor *= texture2D(map, vMapUv, sideBox || door ? -.5 : 0.);
    `);
  };
  mesh.material = paint;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (mesh.material === paint) mesh.material = source;
    detail.dispose();
    paint.dispose();
  };
}
