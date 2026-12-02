import { useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Matrix4, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Object3D, type WebGLRenderer } from "three";
import { prepareHairShoulderDepth } from "./HairShoulderDepth";

function waveClearance(material: MeshStandardMaterial, depth: ReturnType<typeof prepareHairShoulderDepth>) {
  const uniforms = {
    hairSway: {value:new Vector3()},
    hairShoulderL:{value:new Vector3()}, hairShoulderR:{value:new Vector3()},
    hairArmL:{value:new Vector3()}, hairArmR:{value:new Vector3()},
    hairNape:{value:new Vector3()}, hairBack:{value:new Vector3()},
    hairShoulderDepth: { value: depth.texture },
    hairShoulderTexel: { value: depth.texel },
    hairShoulderProjection: { value: new Matrix4() },
  };
  const before = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + "|space-bun-motion-v2";
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = [
      "uniform vec3 hairSway,hairShoulderL,hairShoulderR,hairArmL,hairArmR,hairNape,hairBack;",
      "uniform sampler2D hairShoulderDepth;",
      "uniform float hairShoulderTexel;",
      "uniform mat4 hairShoulderProjection;",
      "#include <packing>",
      "vec3 clearHairBehind(vec3 p, vec3 a, vec3 b, float radius) {",
      "  vec3 axis = b-a;",
      "  vec3 center = a + axis * clamp(dot(p-a,axis)/max(dot(axis,axis),0.00001),0.0,1.0);",
      "  vec2 across = (p-center).xy;",
      "  float d = dot(across,across);",
      "  float weight = 1.0 - smoothstep(radius * radius * 0.76, radius * radius, d);",
      "  float edge = center.z - sqrt(max(radius * radius - d, 0.0)) - 0.007;",
      "  p.z = mix(p.z,min(p.z,edge),weight);",
      "  return p;",
      "}",
      "float hairDepthAt(vec2 uv) {",
      "  return unpackRGBAToDepth(texture2D(hairShoulderDepth,uv));",
      "}",
      "vec3 clearHairSurface(vec3 p) {",
      "  vec3 clip = (hairShoulderProjection * vec4(p,1.0)).xyz * 0.5 + 0.5;",
      "  if (any(lessThanEqual(clip,vec3(0.0))) || any(greaterThanEqual(clip,vec3(1.0)))) return p;",
      "  vec2 tap = vec2(hairShoulderTexel,0.0);",
      "  float surface = min(hairDepthAt(clip.xy),min(hairDepthAt(clip.xy-tap),hairDepthAt(clip.xy+tap)));",
      "  surface = min(surface,min(hairDepthAt(clip.xy-tap.yx),hairDepthAt(clip.xy+tap.yx)));",
      "  if (surface >= 0.999) return p;",
      "  float span = 2.0 / max(0.01,hairShoulderProjection[2].z);",
      "  p.z -= max(0.0,(clip.z-surface)*span+0.005);",
      "  return p;",
      "}",
      shader.vertexShader.replace("#include <skinning_vertex>",[
        "#include <skinning_vertex>",
        "float wave = (1.0-smoothstep(1.34,1.52,position.y)) * (1.0-smoothstep(-0.024,0.012,position.z));",
        "if(wave > 0.001) {",
        "  transformed += hairSway * wave;",
        "  vec3 cleared = clearHairBehind(transformed,hairNape,hairBack,0.088);",
        "  cleared = clearHairBehind(cleared,hairNape,hairShoulderL,0.061);",
        "  cleared = clearHairBehind(cleared,hairNape,hairShoulderR,0.061);",
        "  cleared = clearHairBehind(cleared,hairShoulderL,hairArmL,0.056);",
        "  cleared = clearHairBehind(cleared,hairShoulderR,hairArmR,0.056);",
        "  transformed = mix(transformed,cleared,smoothstep(0.02,0.62,wave));",
        "  transformed = mix(transformed,clearHairSurface(transformed),smoothstep(0.001,0.055,wave));",
        "}",
      ].join("\n")),
    ].join("\n");
  };
  material.needsUpdate = true;
  return uniforms;
}

/** The canonical character renderer already owns these fitted meshes and their palette. */
export function SpaceBunsMotion({ root, hair }: { root: Object3D; hair: Object3D }) {
  const frame = useRef<((delta: number, renderer: WebGLRenderer) => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const head = root.getObjectByName("head");
    if (!head) return;
    const contact = prepareHairShoulderDepth(root);
    const motions: {mesh: SkinnedMesh; uniforms: ReturnType<typeof waveClearance>}[] = [];
    const restore: (() => void)[] = [];
    hair.traverse(mesh => {
      if (!(mesh instanceof SkinnedMesh)) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!(material instanceof MeshStandardMaterial)) continue;
        const before = material.onBeforeCompile, key = material.customProgramCacheKey;
        restore.push(() => {
          material.onBeforeCompile = before;
          material.customProgramCacheKey = key;
          material.needsUpdate = true;
        });
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const bounds = mesh.geometry.boundingBox;
        if (bounds && bounds.min.y < 1.52 && bounds.min.z < .012) {
          motions.push({mesh, uniforms: waveClearance(material, contact)});
        }
      }
    });
    const forward=new Vector3(), oldForward=new Vector3(), kick=new Vector3(), sway=new Vector3();
    const swayVelocity = new Vector3(), springOffset = new Vector3(), springStep = new Vector3();
    const rotation=new Quaternion(), headRotation=new Quaternion();
    const points = {
      hairNape:root.getObjectByName("neck_01"), hairBack:root.getObjectByName("spine_04"),
      hairShoulderL:root.getObjectByName("upperarm_l"), hairShoulderR:root.getObjectByName("upperarm_r"),
      hairArmL:root.getObjectByName("upperarm_twist_01_l"), hairArmR:root.getObjectByName("upperarm_twist_01_r"),
    };
    let firstFrame=true;
    frame.current=(delta, renderer)=>{
      if (!hair.visible || !motions.length) return;
      root.updateWorldMatrix(true, false);
      root.updateMatrixWorld(true);
      contact.sample(renderer);
      root.getWorldQuaternion(rotation).invert();
      head.getWorldQuaternion(headRotation).premultiply(rotation);
      forward.set(0,0,1).applyQuaternion(headRotation);
      if(firstFrame){oldForward.copy(forward);firstFrame=false;}
      const dt = Math.min(delta, .08);
      const damp = 1 - Math.exp(-12 * dt);
      kick.copy(oldForward).sub(forward).multiplyScalar(.16).clampLength(0,.022);
      // A critically damped spring lets the ends follow the turn and settle.
      const springRate = 19;
      const decay = Math.exp(-springRate * dt);
      springOffset.copy(sway).sub(kick);
      springStep.copy(swayVelocity).addScaledVector(springOffset, springRate);
      sway.copy(springOffset).addScaledVector(springStep, dt).multiplyScalar(decay).add(kick);
      swayVelocity.addScaledVector(springStep, -springRate * dt).multiplyScalar(decay);
      oldForward.lerp(forward,damp);
      for(const {mesh,uniforms} of motions){
        uniforms.hairSway.value.copy(sway);
        uniforms.hairShoulderProjection.value.multiplyMatrices(contact.projection, mesh.matrixWorld);
        for(const key of Object.keys(points) as (keyof typeof points)[]){
          const joint=points[key];
          if(joint)mesh.worldToLocal(joint.getWorldPosition(uniforms[key].value));
        }
      }
    };
    return () => {
      frame.current = undefined;
      restore.forEach(reset => reset());
      contact.dispose();
    };
  }, [root, hair]);
  useFrame(({gl}, delta) => frame.current?.(delta, gl), 0);
  return null;
}
