import { useEffect, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  LinearMipmapLinearFilter,
  CircleGeometry,
  ShaderMaterial,
  UniformsLib,
} from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { isCompactPreview } from "./previewBudget";
import {
  configureGarageFloor,
  gateGarageFloorCapture,
} from "./garageFloorEffects";

// The planar capture is limited to the rotating vehicle pad.
const floorShader = {
  name: "GaragePlatformReflection",
  uniforms: {
    ...UniformsLib.fog,
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    platformRadius: { value: 0 },
    reflectionStrength: { value: 1 },
    reflectionBlur: { value: 0.25 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflection;
    varying vec2 vFloor;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      vReflection = textureMatrix * vec4(position, 1.0);
      vFloor = (modelMatrix * vec4(position, 1.0)).xz;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float platformRadius;
    uniform float reflectionStrength;
    uniform float reflectionBlur;
    varying vec4 vReflection;
    varying vec2 vFloor;
    #include <common>
    #include <fog_pars_fragment>
    void main() {
      vec2 uv = vReflection.xy / vReflection.w;
      float r = length(vFloor) / platformRadius;
      vec3 reflection = texture2D(tDiffuse, uv, reflectionBlur * 3.4 + 0.55).rgb;
      float strength = mix(0.56, 0.18, smoothstep(0.45,0.93,r)) * reflectionStrength;
      // Roll off very bright lamps before they drown out the bodywork.
      vec3 padColor = reflection * strength / (1.0 + reflection * .62);
      gl_FragColor = vec4(padColor, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
};

export function GarageFloorReflection({
  radius,
  captureRate,
}: {
  radius: number;
  captureRate?: number;
}) {
  const settings = usePreferencesStore((s) => s.garageEffects);
  const getScene = useThree(s => s.get);
  const compact = useThree(s => isCompactPreview(s.size.width));
  const floor = useMemo(() => {
    // The garage floor is already in the cached frame. Only the display disk reflects the actor.
    const object = new Reflector(new CircleGeometry(radius * .837, 160), {
      // A positive clip bias admitted the opaque pad below the mirror into the
      // capture, hiding the vehicle/ceiling behind its underside. The mirror is
      // already raised above the disk; clip exactly there to keep that underlay excluded.
      shader: floorShader,
      textureWidth: compact ? 256 : 512,
      textureHeight: compact ? 256 : 512,
      multisample: 0,
      clipBias: 0,
    });
    object.name = "garage-floor-reflection";
    object.rotation.x = -Math.PI / 2;
    object.position.y = 0.007;
    const material = object.material as ShaderMaterial;
    // Composite only the returned light. An opaque reflection would paint
    // over the pressure-sensitive seams and spinning optics underneath.
    material.transparent = true;
    material.depthWrite = false;
    material.blending = AdditiveBlending;
    object.renderOrder = -2;
    material.fog = true;
    // Keep the overlay ahead of the source pad's nearly coplanar triangles.
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -1;
    // Filter small reflected lights at grazing angles, rather than letting
    // single subpixel highlights flash between full brightness and black.
    const texture = object.getRenderTarget().texture;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    material.uniforms.platformRadius.value = radius;
    return object;
  }, [radius, compact]);
  const captureInterval = 1 / (captureRate ?? (compact ? 15 : 24));
  useLayoutEffect(() => {
    // Change the capture cadence without replacing the existing reflection texture.
    const capture = floor.onBeforeRender;
    // The last paint or camera change can land inside the capture interval.
    // In demand mode schedule one final draw, cancelled if a newer capture wins.
    let timer: ReturnType<typeof setTimeout> | undefined;
    gateGarageFloorCapture(floor, () => usePreferencesStore.getState().reducedMotion
      ? undefined : getScene().clock.elapsedTime, captureInterval, remaining => {
      if (remaining === 0) {
        clearTimeout(timer);
        timer = undefined;
      } else if (getScene().frameloop === "demand" && timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined;
          getScene().invalidate();
        }, Math.ceil(remaining * 1000) + 2);
      }
    });
    return () => { clearTimeout(timer); floor.onBeforeRender = capture; };
  }, [floor, getScene, captureInterval]);
  useLayoutEffect(() => {
    configureGarageFloor(floor, settings);
  }, [floor, settings]);
  useEffect(
    () => () => {
      floor.dispose();
      floor.geometry.dispose();
    },
    [floor],
  );
  return <primitive object={floor} dispose={null} />;
}
