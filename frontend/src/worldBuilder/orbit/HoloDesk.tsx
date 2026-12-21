import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from "three";
import { useGarageEditor } from "../garage/garageEditorState";
import { approach, project } from "./orbitCamera";
import { orbit, reducedMotion } from "./orbitState";
import { fragment, schematic, vertex } from "./orbitShaders";
import earthURL from "./earth.jpg";
import cloudsURL from "./clouds.png";
import moonURL from "./moon.jpg";

const planVertex = `
varying vec2 v;
void main(){
  v=uv*2.-1.;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

export function HoloDesk({ desk, active }: {
  desk: { x: number; z: number; yaw: number }; active: boolean;
}) {
  const focused = useGarageEditor(s => s.page === "projects");
  const invalidate = useThree(s => s.invalidate);
  const [day, clouds, moon] = useLoader(TextureLoader, [earthURL, cloudsURL, moonURL]);
  const start = useRef(0);
  const position = useMemo(() => new Vector3(), []);
  const uniforms = useMemo(() => ({
    day: { value: day }, clouds: { value: clouds }, moon: { value: moon },
    angle: { value: new Vector2() }, extent: { value: new Vector2(1,1) },
    center: { value: new Vector2() }, radius: { value: .73 }, focus: { value: false },
    blend: { value: 0 }, phase: { value: 0 },
  }), [day, clouds, moon]);

  useLayoutEffect(() => {
    day.colorSpace = moon.colorSpace = SRGBColorSpace;
    for (const map of [day, clouds, moon]) {
      map.wrapS = RepeatWrapping;
      map.needsUpdate = true;
    }
  }, [day, clouds, moon]);
  useLayoutEffect(() => {
    start.current = performance.now();
    invalidate();
    return orbit.subscribe(() => invalidate());
  }, [focused, invalidate]);

  useFrame(({ camera, size }, delta) => {
    const now = performance.now(), reduced = reducedMotion();
    let state = orbit.getState();
    const spin = state.spin ?? !reduced;
    const moving = (active || focused) && spin && state.entering === null;
    if (moving) {
      orbit.setState({ view: { ...state.view, lon: state.view.lon + Math.min(delta, .05)*.065 } });
      state = orbit.getState();
      uniforms.phase.value += Math.min(delta, .05)*.0009;
    }
    const cameraView = state.entering === null ? state.view :
      approach(state.view, Math.min(1, (now-state.entering)/1100));
    uniforms.angle.value.set(cameraView.lon, cameraView.lat);
    uniforms.focus.value = focused;
    const t = !focused ? 0 : reduced ? 1 : Math.min(1, (now-start.current)/860);
    const ease = t*t*(3-2*t);
    uniforms.blend.value = ease;
    if (focused) {
      const { width, height } = size;
      const edge = Math.max(1, Math.min(width,height));
      uniforms.extent.value.set(width/edge,height/edge);
      position.set(desk.x,1.49,desk.z).project(camera);
      const portrait = height > width;
      const destY = portrait ? .11 : .025;
      const center = uniforms.center.value;
      center.set(position.x*(1-ease),position.y*(1-ease)+destY*ease);
      uniforms.radius.value = .115*(1-ease)+.72*ease*cameraView.zoom;
      if (state.pin) {
        const pin = project(cameraView);
        const x = (1+center.x)*width/2+pin.x*uniforms.radius.value*edge/2;
        const y = (1-center.y)*height/2-pin.y*uniforms.radius.value*edge/2;
        state.pin.hidden = !pin.visible || t<1 || state.entering !== null ||
          x<22 || x>width-22 || y<22 || y>height-22;
        state.pin.style.transform = "translate3d("+(x-22)+"px,"+(y-22)+"px,0)";
      }
    }
    if (focused && (t<1 || state.entering !== null)) invalidate();
  });

  return <group name="earth-2100" position={[desk.x,0,desk.z]} rotation-y={desk.yaw}>
    <mesh position={[0,.962,0]} rotation-x={-Math.PI/2}>
      <planeGeometry args={[1.84,1.02]}/>
      <shaderMaterial vertexShader={planVertex} fragmentShader={schematic} toneMapped={false}/>
    </mesh>
    <mesh position={[0,1.13,0]}>
      <cylinderGeometry args={[.28,.11,.33,48,1,true]}/>
      <meshBasicMaterial color="#36dffa" transparent opacity={.12} depthWrite={false} toneMapped={false}/>
    </mesh>
    <mesh position={[0,1.49,0]} frustumCulled={false} renderOrder={focused ? 9999 : 2}>
      <planeGeometry args={[1,1]}/>
      <shaderMaterial vertexShader={vertex} fragmentShader={fragment} uniforms={uniforms}
        transparent depthTest={!focused} depthWrite={false} toneMapped={false}/>
    </mesh>
  </group>;
}
