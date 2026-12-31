import { Vector3 } from "three";
import type { CanopyLevel } from "./geographicTreeCanopy.ts";

type Limb = (a: Vector3, b: Vector3, radius: number, tipRadius: number, sides: number) => void;
type Spray = (a: Vector3, b: Vector3, width: number, tilt: number, light: number) => void;

// Sea-facing limbs remain short. The trunk divides below the crown and continues inland
// in a succession of elbows. Needle fans gather on the outer tips of the open scaffold.
export function torreyPineCrown(bluff: boolean, level: CanopyLevel, random: () => number, limb: Limb, spray: Spray) {
  const near = level === "close", far = level === "coarse";
  const sides = near ? 9 : far ? 4 : 7;
  const p = (x: number,y: number,z: number) => new Vector3(x,y,z);
  const root = p(0,0,0), low = p(-.012,.18,.014), fork = p(bluff ? .091 : .048,.41,-.035);
  const leader = p(bluff ? .183 : .122,.62,.019), elbow = p(bluff ? .29 : .19,.77,-.018);
  limb(root,low,.034,.028,sides);
  limb(low,fork,.028,.023,sides);
  limb(fork,leader,.023,.016,sides);
  limb(leader,elbow,.016,.010,sides-1);
  const scaffolds = [
    { start:fork, tip:p(-.32,.69,.14) }, { start:fork, tip:p(-.25,.66,-.34) },
    { start:leader, tip:p(.13,.80,.36) }, { start:leader, tip:p(.16,.83,-.32) },
    { start:elbow, tip:p(.42,.88,.14) }, { start:elbow, tip:p(.36,.87,-.14) },
    { start:elbow, tip:p(.21,.96,.014) },
  ];
  for (const [index, { start,tip }] of scaffolds.entries()) {
    tip.x += (random()-.5)*.052;
    tip.z += (random()-.5)*.052;
    tip.y += (random()-.5)*.044;
    const knee = start.clone().lerp(tip,.52);
    knee.y -= index < 4 ? .095 : .045;
    const outer = knee.clone().lerp(tip,.63);
    outer.y += .031;
    limb(start,knee,.015,.0105,sides-1);
    limb(knee,outer,.0105,.0058,far ? 3 : 5);
    limb(outer,tip,.0058,.0022,far ? 3 : 4);
    const heading = Math.atan2(tip.z-knee.z,tip.x-knee.x);
    // Multiple inclined, folded sprays give each tuft depth from below and from the road.
    for (let j=0; j<5; j++) {
      if (far && j%2) continue;
      const angle = heading + (j-2)*.58 + .12*Math.sin(index+j);
      const spread = .14+.026*Math.sin(1.35*index+j);
      const dock = j%2 ? outer : knee.clone().lerp(outer,.48);
      const terminal = p(tip.x+.46*spread*Math.cos(angle),tip.y-.024+.025*Math.sin(j*2),tip.z+.46*spread*Math.sin(angle));
      if (!far) limb(dock,terminal,.0041,.0015,near ? 4 : 3);
      const width = (far ? .121 : .092) * (bluff && index<2 ? .86 : 1);
      const tone = .75 + .26*((index*7+j*3)%9)/8;
      spray(dock,terminal,width,(j-2)*.40,tone);
      if (far && j!==2) continue;
      for (const side of [-1,1]) {
        const a = angle + side*.78;
        const end = p(terminal.x+.77*spread*Math.cos(a),terminal.y+.057,terminal.z+.77*spread*Math.sin(a));
        const base = dock.clone().lerp(terminal,.59);
        spray(base,end,width*.72,side*.74,tone+.07);
        if (near) {
          const plume = terminal.clone().lerp(end,.74);
          plume.y += .034;
          spray(terminal,plume,width*.48,-side*.55,tone+.12);
        }
      }
    }
  }
}
