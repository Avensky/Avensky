import { waterNoise } from '../roadWater';
import { usePreferencesStore } from '../../store/preferences/preferencesStore';
import type { ShaderMaterial } from 'three';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { LayoutObject } from '../../worldBuilder/document/layoutDocument';

/** Only the water curtain animates. The separate rock terminus owns collision. */
export function ExcavatedWaterfall({ item }: { item: LayoutObject }) {
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  const material = useRef<ShaderMaterial>(null);
  useFrame((_, dt) => {
    const time = material.current?.uniforms.time;
    if (time && !reduced?.matches && !usePreferencesStore.getState().reducedMotion)
      time.value = (time.value + Math.min(dt, .1)) % 60;
  });
  return <mesh position={[item.position[0], item.position[1] + item.size[1] / 2, item.position[2]]}
    rotation={[0, item.yaw * Math.PI / 180, 0]} scale={item.size}>
    <boxGeometry />
    <shaderMaterial ref={material} uniforms={uniforms} transparent depthWrite={false} toneMapped={false}
      vertexShader={'varying vec3 local; void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}'}
      fragmentShader={`uniform float time; varying vec3 local;
        ${waterNoise}
        void main(){
          float h = local.y + .5;
          float x = local.x;
          float fall = sqrt(1.06-h);
          float billow = waterGrain(vec2(x*12.,fall*9.-time*3.));
          x += (.018+.055*(1.-h))*(billow-.5);
          float veil = waterGrain(vec2(x*23.,fall*12.-time*4.));
          float thread = waterGrain(vec2(x*94.,fall*23.-time*8.));
          float spray = waterGrain(vec2(x*87.,h*64.+time*11.));
          float foam = 1.-smoothstep(.01,.19,h+.095*(spray-.5));
          float edge = 1.-smoothstep(.33,.49,abs(x)+.07*h+.07*(thread-.5));
          float density = smoothstep(.15,.80,.5*veil+.3*thread+.2*billow);
          vec3 water = mix(vec3(.11,.31,.37),vec3(.77,.91,.93),density);
          water = mix(water,vec3(.85,.95,.97),foam*(.5+.5*spray));
          gl_FragColor=vec4(water,edge*min(.97,.34+.61*density+.4*foam));
        }`} />
  </mesh>;
}
