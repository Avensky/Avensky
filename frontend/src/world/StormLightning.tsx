import { useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, type Mesh, type PlaneGeometry, type ShaderMaterial } from "three";
import { peekVehicleAudio } from "../audio/sharedAudio";
import { startThunder } from "../audio/stormThunder";
import { useVehicleAudioSettings } from "../audio/vehicleAudioSettings";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useNetworkStore } from "../store/session/networkStore";
import type { StormFlash } from "./stormFlash";
import { flashLevel, nearestStrike, strikeSecond, strikeWindow, thunderArrival, type Strike } from "./stormEvents";

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

// A single depth-tested billboard keeps the glow localized to the cloud.
// The bolt does not change shape during its pulse.
const fragmentShader = `
  varying vec2 vUv;
  uniform float level, seed;
  float randomAt(float y) {
    return fract(sin(y + seed * 112.) * 4198.) - .5;
  }
  float path(float y) {
    return mix(randomAt(floor(y)), randomAt(floor(y) + 1.), fract(y));
  }
  float bolt(float y) {
    return .17 * path(y * 5.) + .066 * path(y * 18.) + .027 * path(y * 55.);
  }
  void main() {
    vec2 p = vUv - vec2(.5, .0);
    float d = abs(p.x - bolt(p.y));
    float branch = abs(p.x - bolt(.57) - (.57 - p.y) * .49 - .032 * path(p.y * 39.));
    float width = max(.002, fwidth(p.x));
    float fork = (1. - smoothstep(0., width, branch)) * smoothstep(.19, .36, p.y) * step(p.y, .57);
    float line = 1. - smoothstep(.001, width * 1.7, d);
    float glow = 1. - smoothstep(0., .48, length((p - vec2(0., .7)) * vec2(1., 1.45)));
    float strength = (line + .54 * fork + .18 * exp(-d * 45.) + .36 * glow);
    strength *= smoothstep(0., .1, p.y) * (1. - smoothstep(.66, 1., p.y));
    gl_FragColor = vec4(.78, .87, 1., min(1., strength) * level);
    #include <colorspace_fragment>
  }`;

export function StormLightning({ submerged, flash, thunderGain }: {
  submerged: RefObject<boolean>; flash: RefObject<StormFlash>; thunderGain: RefObject<number>;
}) {
  const mesh = useRef<Mesh<PlaneGeometry, ShaderMaterial>>(null);
  const uniforms = useMemo(() => ({ level: { value: 0 }, seed: { value: 0 } }), []);
  const lastSlot = useRef(-1);
  const event = useRef<Strike | null>(null);
  const thunder = useRef<ReturnType<typeof startThunder>>(null);
  const reduced = useRef(false);
  const room = useNetworkStore(s => s.room_id);
  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const update = () => { reduced.current = !!preference?.matches; };
    const reset = () => {
      flash.current.set();
      thunder.current?.stop();
      thunder.current = null;
      event.current = null;
      lastSlot.current = -1;
    };
    update();
    preference?.addEventListener("change", update);
    document.addEventListener("visibilitychange", reset);
    return () => {
      preference?.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", reset);
      reset();
    };
  }, [room, flash]);

  useFrame(({ camera }) => {
    flash.current.set();
    const bolt = mesh.current;
    if (!bolt) return;
    bolt.visible = false;
    const snapshot = useNetworkStore.getState().snapshot;
    if (!snapshot || document.hidden || submerged.current) {
      event.current = null;
      thunder.current?.stop();
      thunder.current = null;
      if (!snapshot) lastSlot.current = -1;
      return;
    }

    const seconds = vehiclePresentationSeconds(snapshot);
    const slot = Math.floor(seconds / strikeWindow);
    if (lastSlot.current !== slot && seconds >= strikeSecond(slot)) {
      lastSlot.current = slot;
      event.current = nearestStrike(slot, camera.position.x, camera.position.z);
    }
    if (thunder.current?.finished) thunder.current = null;
    const strike = event.current;
    if (!strike && !thunder.current) return;
    const settings = useVehicleAudioSettings.getState();
    const ambience = useGameStore.getState().sound && settings.enabled && settings.master > 0
      ? settings.ambience * thunderGain.current : 0;
    if (thunder.current) {
      if (ambience > 0) thunder.current.update(ambience);
      else { thunder.current.stop(); thunder.current = null; }
    }
    if (!strike) return;
    const pulse = flashLevel(seconds - strike.time);
    if (pulse > 0 && !reduced.current && !usePreferencesStore.getState().reducedMotion) {
      bolt.visible = true;
      bolt.position.set(strike.x, 154, strike.z);
      bolt.rotation.y = Math.atan2(camera.position.x - strike.x, camera.position.z - strike.z);
      bolt.material.uniforms.seed.value = strike.seed;
      flash.current.set(strike.x, strike.z, pulse * (.92 - .00032 * strike.distance));
      bolt.material.uniforms.level.value = flash.current.level;
    }
    // Dispatch once on the simulation timeline. Avoid queued timers, stale
    // rumbles after a seek and unlocking an audio device outside a gesture.
    const age = seconds - thunderArrival(strike);
    if (age >= 0) {
      event.current = null;
      const audio = peekVehicleAudio();
      if (age < .35 && audio && ambience > 0) {
        thunder.current?.stop();
        thunder.current = startThunder(audio, strike.distance, strike.seed, ambience);
      }
    }
  }, -.2);

  return <mesh ref={mesh} name="storm-lightning" raycast={() => {}}>
    <planeGeometry args={[370, 300]} />
    <shaderMaterial transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false}
      vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms} />
  </mesh>;
}
