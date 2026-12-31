import type { Object3D } from "three";

// BRZ/FR-S full-detail scene coordinates, measured against the upper skin.
// Each pair emits above the panel, mirrored about the car's centerline.
export const ports = {
  Fenders: { x:.80, y:.784, z:1.20, spread:.68, label:"Front fenders" },
  Hood: { x:.31, y:.749, z:1.42, spread:.29, label:"Twin hood jets" },
  Cowl: { x:.48, y:.840, z:.937, spread:.46, label:"Windshield base" },
  Rear: { x:.78, y:.848, z:-1.19, spread:.84, label:"Rear quarters" },
} as const;
export type PurgePort = keyof typeof ports;
export const portNames = Object.keys(ports) as PurgePort[];
export function validPort(value: unknown): PurgePort {
  return typeof value === "string" && Object.hasOwn(ports,value) ? value as PurgePort : "Fenders";
}
export const wisps = 16;
export function placeWisp(puff: Object3D, port: typeof ports[PurgePort], side:number, i:number, elapsed:number, pulse:number) {
  const phase=(i/wisps+elapsed*3.2)%1;
  const distance=phase*Math.min(1,elapsed*19)*(.62+pulse);
  const width=(.026+.22*phase)*Math.sqrt(pulse)*(1-phase**5);
  const curl=Math.sin(i*7+elapsed*31)*phase*phase;
  puff.position.set(side*(port.x+distance*port.spread+.045*curl),port.y+distance,
    port.z-distance*.19+.039*curl);
  puff.rotation.set(-.18,0,-side*Math.atan(port.spread));
  puff.scale.set(width,width*2.7,width);
  puff.updateMatrix();
}

// Camera-facing width, vehicle-aligned length. Smooth density falloff keeps
// the stream continuous from the driver's eye and through a camera orbit.
export const mistVertex = `
  varying vec2 plane;
  void main(){
    mat4 mv = modelViewMatrix * instanceMatrix;
    vec3 axis = mv[1].xyz;
    vec2 across = vec2(axis.y,-axis.x);
    across /= max(length(across),.00001);
    vec3 p = mv[3].xyz + position.y * axis + position.x * vec3(across,0.) * length(mv[0].xyz);
    plane = position.xy;
    gl_Position = projectionMatrix * vec4(p,1.);
  }
`;
export const mistFragment = `
  varying vec2 plane;
  void main(){
    float density = max(0.,1.-dot(plane,plane));
    gl_FragColor = vec4(.68,.89,1.,.47*density*density);
  }
`;
