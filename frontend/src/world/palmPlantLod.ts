import {
  Color, LinearMipmapLinearFilter, InstancedMesh, Object3D, MeshBasicMaterial, MeshStandardMaterial,
  OrthographicCamera, PlaneGeometry, Scene, Vector2, WebGLRenderTarget, type Material, type WebGLRenderer,
} from "three";
import type { PlantModel } from "./palmVegetation.ts";

export type PlantBounds = { bottom:number; top:number; radius:number };

// Bake eight side views and one overhead crown. Keep the pivot under
// the trunk and fit every angle to the same radius, even for leaning trees.
// Only albedo and cutouts are baked. Lighting, fog and wind stay live.
export function plantAtlas(gl:WebGLRenderer, model:PlantModel, bounds:PlantBounds, pixels:number) {
  const {bottom,top,radius} = bounds;
  const width=2*radius*1.12, height=(top-bottom)*1.12, center=(top+bottom)/2;
  const tile = new WebGLRenderTarget(3*pixels,3*pixels,{
    generateMipmaps:true, minFilter:LinearMipmapLinearFilter,
  });
  const scene = new Scene();
  const depth=Math.max(width,height);
  const camera = new OrthographicCamera(-1.5*width,1.5*width,1.5*height,-1.5*height,.01,2*depth+1);
  camera.position.z=depth+.5;
  const draws:InstancedMesh[]=[];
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
      // One submission per primitive/material group for all nine angles.
      const views=new InstancedMesh(geometry,albedo,9);
      draws.push(views);
      const pose=new Object3D();
      for(let i=0;i<8;i++) {
        pose.rotation.y=-i*Math.PI/4;
        pose.position.set((i%3-1)*width,(Math.floor(i/3)-1)*height-center,0);
        pose.updateMatrix();
        views.setMatrixAt(i,pose.matrix);
      }
      pose.rotation.set(Math.PI/2,0,0);
      pose.scale.z=height/width;
      pose.position.set(width,height,-center);
      pose.updateMatrix();
      views.setMatrixAt(8,pose.matrix);
      scene.add(views);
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
    draws.forEach(mesh=>mesh.dispose());
    paints.forEach(m=>m.dispose());
  }

  const geometry=new PlaneGeometry(width,height).translate(0,center,0);
  const material=new MeshStandardMaterial({map:tile.texture,alphaTest:.23,roughness:.92});
  material.customProgramCacheKey=()=>"palm-avenue-atlas-v2";
  material.onBeforeCompile=shader=>{
    shader.uniforms.crownPlane={value:new Vector2(width/height,center)};
    // Select the angle relative to this plant's original yaw. Rotate only
    // the plane in local space so the instance still owns root, size and sway.
    shader.vertexShader="uniform vec2 crownPlane;\n"+shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      vec3 eye = isOrthographic ? vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])
                                : cameraPosition - instanceMatrix[3].xyz;
      bool overhead = eye.y > 1.2*length(eye.xz);
      vec2 eyeXZ = overhead ? vec2(0.,1.) : eye.xz;
      vec2 plantEye = vec2(dot(eyeXZ, instanceMatrix[0].xz), dot(eyeXZ, instanceMatrix[2].xz));
      float azimuth = atan(plantEye.x, plantEye.y);
      float tileIndex = overhead ? 8. : mod(floor(azimuth * (4.0 / PI) + .5), 8.);
      vMapUv = (vMapUv + vec2(mod(tileIndex, 3.), floor(tileIndex / 3.))) / 3.;`)
      .replace("#include <defaultnormal_vertex>", `
        vec2 toward = eyeXZ/max(.001,length(eyeXZ));
        vec3 transformedNormal = mat3(viewMatrix) * (overhead ? vec3(0.,1.,0.) : vec3(.6*toward.x,.8,.6*toward.y));`)
      .replace("#include <begin_vertex>", `
        vec3 transformed = overhead ? vec3(position.x, crownPlane.y, -(position.y-crownPlane.y)*crownPlane.x)
                                    : vec3(position.x*cos(azimuth), position.y, -position.x*sin(azimuth));`);
    // Cutout mipmaps average with a transparent black background.
    shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",
      "#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, .23);");
  };
  return {geometry, material, dispose(){geometry.dispose();material.dispose();tile.dispose();}};
}
