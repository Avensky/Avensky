import {
  Color, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  OrthographicCamera, PlaneGeometry, Scene, WebGLRenderTarget, type Material, type WebGLRenderer,
} from "three";
import type { PlantModel } from "./palmVegetation.ts";

export type PlantBounds = { bottom:number; top:number; radius:number };

// Bake the actual posed plant from eight directions. Keep the pivot under
// the trunk and fit every angle to the same radius, even for leaning trees.
// Only albedo and cutouts are baked. Lighting, fog and wind stay live.
export function plantAtlas(gl:WebGLRenderer, model:PlantModel, bounds:PlantBounds, pixels:number) {
  const {bottom,top,radius} = bounds;
  const width=2*radius*1.12, height=(top-bottom)*1.12, center=(top+bottom)/2;
  const tile = new WebGLRenderTarget(4*pixels,2*pixels,{
    generateMipmaps:true, minFilter:LinearMipmapLinearFilter,
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(-2*width,2*width,height,-height,.01,4*radius+1);
  camera.position.z=2*radius+.5;
  const paints:MeshBasicMaterial[]=[];
  function paint(source:Material) {
    const m = source as MeshStandardMaterial;
    const p = new MeshBasicMaterial({
      color:m.color, map:m.map, alphaMap:m.alphaMap, alphaTest:m.alphaTest, side:m.side,
      vertexColors:m.vertexColors, toneMapped:false,
    });
    paints.push(p);
    return p;
  }
  const target=gl.getRenderTarget(), face=gl.getActiveCubeFace(), mip=gl.getActiveMipmapLevel();
  const clear=gl.getClearColor(new Color()), alpha=gl.getClearAlpha(), auto=gl.autoClear;
  try {
    for(const {geometry,material} of model.parts) {
      const albedo=Array.isArray(material) ? material.map(paint) : paint(material);
      for(let i=0;i<8;i++) {
        const mesh=new Mesh(geometry,albedo);
        mesh.rotation.y=-i*Math.PI/4;
        mesh.position.set((i%4-1.5)*width,(Math.floor(i/4)-.5)*height-center,0);
        scene.add(mesh);
      }
    }
    gl.setRenderTarget(tile);
    gl.autoClear=false;
    gl.setClearColor(0,0);
    gl.clear();
    gl.render(scene,camera);
  } catch(error) {
    tile.dispose();
    throw error;
  } finally {
    gl.setRenderTarget(target,face,mip);
    gl.setClearColor(clear,alpha);
    gl.autoClear=auto;
    paints.forEach(m=>m.dispose());
  }

  const geometry=new PlaneGeometry(width,height).translate(0,center,0);
  const material=new MeshStandardMaterial({map:tile.texture,alphaTest:.23,roughness:.92});
  material.customProgramCacheKey=()=>"palm-avenue-atlas-v1";
  material.onBeforeCompile=shader=>{
    // Select the angle relative to this plant's original yaw. Rotate only
    // the plane in local space so the instance still owns root, size and sway.
    shader.vertexShader=shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      vec2 eyeXZ = cameraPosition.xz - instanceMatrix[3].xz;
      vec2 plantEye = vec2(dot(eyeXZ, instanceMatrix[0].xz), dot(eyeXZ, instanceMatrix[2].xz));
      float azimuth = atan(plantEye.x, plantEye.y);
      float tileIndex = mod(floor(azimuth * (4.0 / PI) + .5), 8.);
      vMapUv = (vMapUv + vec2(mod(tileIndex, 4.), floor(tileIndex / 4.))) / vec2(4., 2.);`)
      .replace("#include <defaultnormal_vertex>", `
        vec2 toward = eyeXZ/max(.001,length(eyeXZ));
        vec3 transformedNormal = mat3(viewMatrix) * vec3(.6*toward.x,.8,.6*toward.y);`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = vec3(position.x*cos(azimuth), position.y, -position.x*sin(azimuth));`);
    // Cutout mipmaps average with a transparent black background.
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",
      "#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, .23);");
  };
  return {geometry, material, dispose(){geometry.dispose();material.dispose();tile.dispose();}};
}
