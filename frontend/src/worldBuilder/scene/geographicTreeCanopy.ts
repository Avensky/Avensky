import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { isTorreyPine, torreyBluffPine } from "../props/torreyPines.ts";
import { torreyPineCrown } from "./torreyPineCrown.ts";
import { treeSeed } from "./treeDetail.ts";

export type CanopyLevel = "close" | "middle" | "coarse";

// A normalized branched crown with photographed sprays. The same species seed
// sets the trunk lean, forks and crown proportions across all three levels.
export function geographicTreeCanopy(species: string, level: CanopyLevel) {
  const conifer = /-(?:fir|spruce|pine|juniper)-/.test(species);
  const compound = species.includes("-acacia-") || species === "chamise";
  const fine = level === "close";
  const coarse = level === "coarse";
  let seed = treeSeed(species);
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  const flex: number[] = [];
  const up = new Vector3(0, 1, 0);
  function point(pos: Vector3, normal: Vector3, u: number, v: number, light: number, flutter = 0) {
    positions.push(...pos.toArray()); normals.push(...normal.toArray());
    uv.push(u, v); colors.push(light, light, light); flex.push(flutter);
    return flex.length - 1;
  }
  function limb(a: Vector3, b: Vector3, radius: number, endRadius: number, sides: number) {
    const axis = b.clone().sub(a).normalize();
    const tangent = new Vector3(1, 0, 0).cross(axis).normalize(), bitangent = axis.clone().cross(tangent);
    const first = flex.length;
    for (let i = 0; i <= sides; i++) {
      const angle = i / sides * 2 * Math.PI;
      const normal = tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bitangent, Math.sin(angle));
      const u = .008 + i / sides * .482;
      point(a.clone().addScaledVector(normal, radius), normal, u, .015, .78);
      point(b.clone().addScaledVector(normal, endRadius), normal, u, .485, 1);
      if (i) {
        const j = first + i * 2;
        indices.push(j-2, j, j-1, j-1, j, j+1);
      }
    }
  }
  function spray(base: Vector3, tip: Vector3, halfWidth: number, roll: number, brightness: number) {
    const axis = tip.clone().sub(base).normalize();
    const side = axis.clone().cross(up).normalize().applyAxisAngle(axis, roll);
    // The card folds along its rachis. Crown normals keep a bough's diffuse
    // lighting continuous when it turns from the front to the back of a leaf.
    const normal = new Vector3(tip.x * 1.2, .42 + tip.y * .3, tip.z * 1.2).normalize();
    const x = conifer ? 0 : .5, y = compound ? 0 : .5;
    const lo = x + .003, hi = x + .497, v0 = y + .003, v1 = y + .497, mid = x + .25;
    const ridge = base.clone().lerp(tip, .50);
    ridge.y += Math.min(.035, tip.distanceTo(base) * .12);
    const a = point(base.clone().addScaledVector(side, -halfWidth), normal, lo, v0, brightness * .81, .1);
    point(base.clone().addScaledVector(side, halfWidth), normal, hi, v0, brightness * .81, .1);
    point(tip.clone().addScaledVector(side, -halfWidth), normal, lo, v1, brightness, 1);
    point(tip.clone().addScaledVector(side, halfWidth), normal, hi, v1, brightness, 1);
    point(ridge, normal, mid, (v0 + v1) / 2, brightness * 1.04, .45);
    indices.push(a, a+1, a+4, a+1, a+3, a+4, a+3, a+2, a+4, a+2, a, a+4);
  }

  function finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions,3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normals,3));
    geometry.setAttribute("color", new Float32BufferAttribute(colors,3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uv,2));
    geometry.setAttribute("leafFlex", new Float32BufferAttribute(flex,1));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
  if (species === "laurel-sumac" || species === "chamise") {
    // Evergreen sumac forms a rounded, broad-leaved crown. Chamise carries
    // finer, more upright sprays above woody stems. Use the same folded,
    // photographed leaves and bark as the coastal tree canopy.
    const sumac = species === "laurel-sumac";
    const arms = sumac ? 8 : 9;
    for (let i=0; i<arms; i++) {
      const a=i*2.399963 + .27*random();
      const run=(.13+.25*random())*(sumac ? 1 : .81);
      const height=(sumac ? .36 : .46) + .21*random();
      const base=new Vector3(.048*Math.cos(a),-.035,.048*Math.sin(a));
      const fork=new Vector3(.56*run*Math.cos(a),height*.49,.56*run*Math.sin(a));
      const head=new Vector3(run*Math.cos(a),height,run*Math.sin(a));
      limb(base,fork,.014,.008,3);
      // Low evergreen boughs cover the woody center. A separate leaf spray
      // fans outward from below the fork in the lee of each taller branch.
      const lower=base.clone().lerp(fork,.42);
      const skirt=lower.clone().add(new Vector3(.36*Math.cos(a),.16+.06*random(),.36*Math.sin(a)));
      spray(lower,skirt,sumac ? .18 : .145,(random()-.5)*.8,.97+.15*random());
      for (let k=0;k<3;k++) {
        const direction=a+(k-1)*.97;
        const inner=fork.clone().lerp(head,.24*k);
        const tip=inner.clone().add(new Vector3(.24*Math.cos(direction),.20+.10*random(),.24*Math.sin(direction)));
        spray(inner,tip,sumac ? .155 : .12,(random()-.5)*1.05,.94+.20*random());
      }
    }
    return finish();
  }
  if (isTorreyPine(species)) {
    torreyPineCrown(species === torreyBluffPine,level,random,limb,spray);
    return finish();
  }

  const rotations = random() * Math.PI * 2, trunkX = (random() - .5) * .065, trunkZ = (random() - .5) * .065;
  const trunk = (y: number) => new Vector3(trunkX*y*y, y, trunkZ*y*y);
  const fork = conifer ? .44 : .38;
  limb(trunk(0), trunk(fork), conifer ? .024 : .033, .018, fine ? 8 : 6);
  limb(trunk(fork), trunk(conifer ? .91 : .77), .018, .005, fine ? 7 : 5);
  const levels = conifer ? 8 : 6;
  for (let k = 0; k < levels; k++) {
    const t = k / (levels-1), branches = (conifer ? 8 : 7) - Math.round(t * 3);
    const h = (conifer ? .26 : .385) + t * (conifer ? .61 : .40);
    const radius = conifer ? .37 * (1 - .67*t) : .215 + .08 * Math.sin(Math.PI*t) - .105*t;
    for (let j=0; j<branches; j++) {
      const a = rotations + k * 2.4 + (j + .13*Math.sin(j*6.7+k)) / branches * Math.PI * 2;
      const dir = new Vector3(Math.cos(a), 0, Math.sin(a));
      const spread = radius * (.82 + .18 * random());
      const start = trunk(h);
      const knee = start.clone().addScaledVector(dir, spread * (conifer ? .36 : .56));
      knee.y += conifer ? .022 : .062;
      const tip = start.clone().addScaledVector(dir, spread);
      tip.y += conifer ? -.028 + t * .065 : .105 + random() * .047;
      const tone = .83 + .36*random() + .14*t;
      const roll = (random() - .5) * .92;
      // Preserve the same large limbs at every level. Far trees drop secondary
      // shoots, with larger sprays to keep the optical density of the crown.
      if (coarse && j%2 === 1 && k%2 === 0) continue;
      if (!coarse || !conifer) limb(start, knee, .0095*(1-.45*t), .0042, fine ? 5 : 3);
      spray(conifer ? start : knee, tip, (conifer ? .088 : .125) * (1-.22*t), roll, tone);
      if (!coarse) for (const side of [-1,1]) {
        const leafDir = dir.clone().applyAxisAngle(up, side*.63);
        const end = knee.clone().addScaledVector(leafDir, spread*.72);
        end.y += conifer ? .047 : .11;
        spray(knee, end, conifer ? .069 : .083, roll + side*.68, tone * (side<0 ? .91 : 1.06));
        if (fine) {
          const outer = knee.clone().lerp(tip, .53), terminal = outer.clone().addScaledVector(leafDir, spread*.49);
          terminal.y += conifer ? .037 : .084;
          spray(outer, terminal, conifer ? .047 : .059, roll - side*.64, tone);
        }
      }
    }
  }
  // Upright shoots keep the apex full when seen from above or along a road.
  for (let i=0; i<5; i++) {
    const a=rotations+i*2.4, tip=trunk(.97);
    tip.x+=.066*Math.cos(a); tip.z+=.066*Math.sin(a);
    spray(trunk(.78),tip,conifer ? .042 : .088,a,.98);
  }
  return finish();
}
