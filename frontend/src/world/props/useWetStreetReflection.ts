import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, type RefObject } from "react";
import {
  BufferGeometry, Frustum, LinearMipmapLinearFilter, Matrix4, Plane, ShaderMaterial, Vector3, Vector4,
  type Camera, type InstancedMesh, type MeshStandardMaterial, type Scene, type WebGLRenderer,
} from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { roadWetness } from "../weather";
import { reflectionDecks, visibleWetDeck, type StreetInstance } from "./streetReflection";

export type StreetMirrorSource = {items: StreetInstance[]; mesh: RefObject<InstancedMesh | null>; hiddenIds?: ReadonlySet<string>};
const front = new Vector3(0,0,1);

function streetMirror() {
  const mirror = new Reflector(new BufferGeometry(), {textureWidth: 320, textureHeight: 192, multisample: 0});
  const material = mirror.material as ShaderMaterial;
  const texture = mirror.getRenderTarget().texture;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  const matrix = {value: new Matrix4()}, plane = {value: new Vector4()}, valid = {value: 0};
  const compile: MeshStandardMaterial["onBeforeCompile"] = shader => {
    Object.assign(shader.uniforms, {
      streetReflectionMap: {value: texture}, streetReflectionMatrix: matrix,
      streetReflectionPlane: plane, streetReflectionValid: valid,
    });
    shader.fragmentShader = `
      uniform sampler2D streetReflectionMap;
      uniform mat4 streetReflectionMatrix;
      uniform vec4 streetReflectionPlane;
      uniform float streetReflectionValid;
    ` + shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 streetPosition = vec3(drainage.x, roadFace.x, drainage.y);
      float planeDistance = abs(dot(streetReflectionPlane, vec4(streetPosition, 1.)));
      float strength = streetReflectionValid * wet * roadFace.y * (1.-smoothstep(.22,1.15,planeDistance))
        * (1.-smoothstep(43.,65.,distance(cameraPosition, streetPosition)));
      if (strength > .001) {
        vec4 projected = streetReflectionMatrix * vec4(streetPosition, 1.);
        vec2 uv = projected.xy / max(projected.w, .0001);
        vec2 edge = min(uv, 1.-uv);
        float border = smoothstep(0.,.035,min(edge.x,edge.y)) * step(.0001,projected.w);
        vec3 normal = streetReflectionPlane.xyz;
        float grazing = 1.-max(0.,dot(normalize(cameraPosition-streetPosition),normal));
        float fresnel = .04 + .8 * pow(grazing, 4.);
        vec3 reflected = texture2D(streetReflectionMap, uv, mix(2.2,.5,film)).rgb;
        outgoingLight = mix(outgoingLight, reflected, strength * border * fresnel * mix(.36,.94,film));
      }
      #include <opaque_fragment>
    `);
  };
  return {mirror, matrix, plane, valid, compile, last: -Infinity, frustum: new Frustum(), transform: new Matrix4(),
    eye: new Vector3(), localEye: new Vector3(), worldPlane: new Plane(),
    textureMatrix: material.uniforms.textureMatrix.value as Matrix4};
}

export function useWetStreetReflection(source?: StreetMirrorSource) {
  const items = source?.items;
  const enabled = !!items;
  const mirrorData = useMemo(() => enabled ? streetMirror() : undefined, [enabled]);
  const decks = useMemo(() => items ? reflectionDecks(items) : [], [items]);
  useEffect(() => () => {
    mirrorData?.mirror.geometry.dispose();
    mirrorData?.mirror.dispose();
  }, [mirrorData]);
  useFrame(({gl, scene, camera, clock}) => {
    const mesh = source?.mesh.current;
    if (!mirrorData || !mesh) return;
    const data = mirrorData;
    if (!mesh.visible) { data.valid.value = 0; return; }
    camera.updateWorldMatrix(true, false);
    const eye = data.eye.setFromMatrixPosition(camera.matrixWorld);
    const time = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    if (roadWetness(time, eye.x, eye.z) < .04) { data.valid.value = 0; return; }
    if (clock.elapsedTime - data.last < .16) return;
    data.last = clock.elapsedTime;
    mesh.updateWorldMatrix(true, false);
    data.localEye.copy(eye).applyMatrix4(data.transform.copy(mesh.matrixWorld).invert());
    data.transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    data.frustum.setFromProjectionMatrix(data.transform);
    const deck = visibleWetDeck(decks, data.localEye, data.frustum, source?.hiddenIds);
    data.valid.value = 0;
    if (!deck) return;
    const { mirror } = data;
    const plane = data.worldPlane.copy(deck.plane).applyMatrix4(mesh.matrixWorld);
    mirror.position.copy(deck.center).applyMatrix4(mesh.matrixWorld);
    mirror.quaternion.setFromUnitVectors(front, plane.normal);
    mirror.updateMatrixWorld();
    // Skip the sampling mesh in the offscreen pass to prevent a texture feedback loop.
    mesh.visible = false;
    try {
      const render = mirror.onBeforeRender as (gl: WebGLRenderer, scene: Scene, camera: Camera) => void;
      render.call(mirror, gl, scene, camera);
      data.matrix.value.multiplyMatrices(data.textureMatrix, data.transform.copy(mirror.matrixWorld).invert());
      data.plane.value.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      data.valid.value = 1;
    } finally {
      mesh.visible = true;
    }
  });
  return mirrorData?.compile;
}
