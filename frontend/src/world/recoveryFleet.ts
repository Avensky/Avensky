import {
  BoxGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, SphereGeometry, Vector3, type BufferGeometry, type Material,
} from "three";
import type { Cable, Patrol } from "./softGround.ts";
import { recoveryModels } from "./recoveryModel.ts";

const units = 5, playerLines = 8, spans = 12;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t); };

// All nearby trucks share these draws. Matrix uploads occur only for populated batches.
export function buildRecoveryFleet() {
  const root = new Group();
  root.name = "Roadside rescue";
  const { truck, marker, board } = recoveryModels();
  const painted = new MeshStandardMaterial({ vertexColors: true, roughness: .72 });
  const workwear = new MeshStandardMaterial({ roughness: .8 });
  const lamp = new MeshBasicMaterial({ toneMapped: false });
  const boxes = new BoxGeometry();
  const batches: InstancedMesh[] = [];
  function batch(name: string, geometry: BufferGeometry, material: Material, capacity: number) {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    batches.push(mesh);
    root.add(mesh);
    return mesh;
  }
  const trucks = batch("Tow trucks",truck,painted,units);
  const markers = batch("Cone taper",marker,painted,units * 4);
  const signs = batch("Diversion boards",board,painted,units);
  const lights = batch("Warning lamps",boxes,lamp,units * 12);
  const limbs = batch("Roadside operators",boxes,workwear,units * 32);
  const heads = batch("Hard hats",new SphereGeometry(.5,10,6),workwear,units * 2);
  const lines = batch("Recovery cables",new CylinderGeometry(.5,.5,1,6),workwear,(units+playerLines)*spans);
  const frame = new Object3D(), person = new Object3D(), part = new Object3D(), color = new Color();
  const up = new Vector3(0,1,0), source = new Vector3(), target = new Vector3();
  const a = new Vector3(), b = new Vector3(), dir = new Vector3();

  function draw(mesh: InstancedMesh, tint: string | null, x: number, y: number, z: number,
    w = 1, h = 1, d = 1, pitch = 0, roll = 0) {
    part.position.set(x,y,z);
    part.rotation.set(pitch,0,roll);
    part.scale.set(w,h,d);
    part.updateMatrix();
    part.matrix.premultiply(mesh === limbs || mesh === heads ? person.matrix : frame.matrix);
    if (tint) mesh.setColorAt(mesh.count,color.set(tint));
    mesh.setMatrixAt(mesh.count++,part.matrix);
  }

  function cable(pulling: boolean) {
    const length = source.distanceTo(target);
    if (length < .05) return;
    const sag = Math.min(length * (pulling ? .009 : .105), pulling ? .12 : 1.6);
    const floor = Math.min(source.y,target.y,.055);
    a.copy(source);
    for (let i = 1; i <= spans; i++) {
      const t = i / spans;
      b.lerpVectors(source,target,t);
      b.y = Math.max(floor,b.y - 4*t*(1-t)*sag);
      dir.subVectors(b,a);
      part.position.addVectors(a,b).multiplyScalar(.5);
      part.scale.set(.044,dir.length()+.005,.044);
      part.quaternion.setFromUnitVectors(up,dir.normalize());
      part.updateMatrix();
      lines.setColorAt(lines.count,color.set(i === spans || i === 1 ? "#ffad23" : "#463d32"));
      lines.setMatrixAt(lines.count++,part.matrix);
      a.copy(b);
    }
  }

  function operator(elapsed: number, pulling: boolean, still: boolean) {
    // Step from the cab, follow the truck's left side to the winch, lean
    // into the controls, then stand back from the loaded line.
    const t = still ? 4.8 : elapsed;
    if (t < .1) return;
    const step = ease((t-.1)/.69), walk = clamp((t-.65)/2.35);
    const stride = Math.sin(walk*Math.PI*8) * Math.min(1,walk*10,(1-walk)*10);
    const attach = ease((t-2.9)/.4) * (1-ease((t-3.64)/.36));
    const clear = pulling ? ease((t-4)/.65) : 0;
    person.position.set(-.86-.93*step+.18*attach-.65*clear,
      (1-step)*.59 + .04*Math.abs(stride) - .11*attach, 1.51 - walk*4.46+.86*clear);
    person.rotation.set(0,Math.PI*(1.5-.5*step-.5*ease((t-2.65)/.42)),0);
    person.updateMatrix();
    person.matrix.premultiply(frame.matrix);
    const navy = "#203347", boots = "#28262a", strip = "#f2ffdf", vest = "#f8c520";
    const lean = .42*attach;
    draw(limbs,navy,0,.855,0,.365,.22,.255);
    draw(limbs,vest,0,1.17,.31*lean,.44,.58,.307,lean);
    for (const offset of [-.14,-.04]) {
      draw(limbs,strip,0,1.17+offset,(.31+offset)*lean,.452,.044,.324,lean);
    }
    for (const side of [-1,1]) {
      const swing = stride*side;
      const leg = .52*swing + .26*attach;
      draw(limbs,navy,side*.112,.645,.18*leg,.165,.41,.19,-leg);
      draw(limbs,navy,side*.112,.297+.047*Math.abs(swing),.51*leg-.11*attach,.146,.38,.155,-.74*leg+.45*attach);
      draw(limbs,strip,side*.112,.27+.047*Math.abs(swing),.53*leg-.12*attach,.16,.053,.17,-.74*leg+.45*attach);
      draw(limbs,boots,side*.112,.083+.092*Math.abs(swing)+.11*attach,.63*leg+.05-.19*attach,.184,.15,.305);
      const reach = 1.1*attach-.4*swing;
      const elbow = .48*lean+.27*Math.sin(reach);
      draw(limbs,navy,side*.269,1.37-.14*Math.cos(reach),.48*lean+.14*Math.sin(reach),.144,.31,.147,-reach);
      draw(limbs,navy,side*.269,1.37-.27*Math.cos(reach)-.13*Math.cos(reach+.42),elbow+.13*Math.sin(reach+.42),.115,.28,.125,-reach-.42);
      draw(limbs,boots,side*.269,1.37-.27*Math.cos(reach)-.27*Math.cos(reach+.42),elbow+.27*Math.sin(reach+.42),.13,.14,.14);
      draw(limbs,strip,side*.13,1.31,.46*lean,.047,.29,.32,lean);
    }
    draw(heads,"#a26749",0,1.595,.69*lean,.309,.371,.324);
    draw(heads,"#ff6d12",0,1.737,.69*lean,.374,.225,.37);
    draw(limbs,"#ff6d12",0,1.674,.69*lean+.048,.397,.043,.435);
  }

  function update(patrols: readonly Patrol[], cables: readonly Cable[], time: number, sample: number, still: boolean) {
    for (const batch of batches) batch.count = 0;
    const alpha = clamp((time-sample)*2);
    for (const p of patrols) {
      if (trucks.count >= units) break;
      const [x,z,yaw] = p.pose, [nx,nz,nyaw] = p.next;
      const change = Math.atan2(Math.sin(nyaw-yaw),Math.cos(nyaw-yaw));
      frame.position.set(x+(nx-x)*alpha,0,z+(nz-z)*alpha);
      frame.rotation.set(0,yaw+change*alpha,0);
      frame.updateMatrix();
      trucks.setMatrixAt(trucks.count++,frame.matrix);
      for (const side of [-1,1]) {
        const bright = still || (Math.floor(time*5+p.id) % 2 === 0) === (side === 1);
        draw(lights,bright ? "#ffbc29" : "#673d14",side*.59,2.639,1.43,.605,.17,.28);
        draw(lights,"#fff4c9",side*.82,1.24,3.366,.39,.18,.05);
        draw(lights,p.stopped ? "#ff3424" : "#98241c",side*.91,1.1,-3.39,.19,.17,.04);
      }
      if (!p.stopped) continue;
      const elapsed = Math.max(0,time-(p.since ?? time));
      // A lead-in taper and retroreflective arrow face approaching traffic.
      for (let i = 0; i < 4; i++) draw(markers,null,1.92-i*.5,0,-4.9-i*1.8);
      draw(signs,null,0,0,-11.82);
      for (let i = -1; i <= 1; i++) {
        const tint = still || Math.floor(time*3)%3 === i+1 ? "#ffd454" : "#bd6817";
        for (const side of [-1,1]) draw(lights,tint,.48*i,1.2+side*.14,-11.89,.425,.095,.05,0,-.76*side);
      }
      operator(elapsed,p.pulling,still);
      if (p.target && (p.pulling || elapsed >= 3.1 || still)) {
        source.set(0,2.52,-3.48).applyMatrix4(frame.matrix);
        target.fromArray(p.target);
        cable(p.pulling);
      }
    }
    for (let i = 0; i < Math.min(playerLines,cables.length); i++) {
      const line = cables[i];
      source.fromArray(line.from);
      target.fromArray(line.to);
      cable(line.pulling);
    }
    root.visible = trucks.count + lines.count > 0;
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  function dispose() {
    for (const mesh of batches) mesh.dispose();
    for (const geometry of new Set(batches.map(mesh => mesh.geometry))) geometry.dispose();
    painted.dispose(); workwear.dispose(); lamp.dispose();
  }
  return { root, update, dispose };
}
