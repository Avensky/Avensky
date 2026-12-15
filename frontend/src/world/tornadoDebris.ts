import { Color, Matrix4, Object3D, type InstancedMesh } from "three";

// Scenery only. Never duplicate a networked car or remove an authored barrier.
// Dimensions and offsets are in metres relative to the object's tumbling pivot.
function box(tint: string, w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  return { color: new Color(tint), local: new Matrix4().makeScale(w, h, d).setPosition(x, y, z) };
}

const rail = [
  box("#889ba7", 2.8, .27, .06),
  box("#d6dcda", 2.8, .06, .11, 0, .125),
  box("#bbc5c9", 2.8, .06, .11, 0, -.125),
  box("#ff9626", .17, .17, .1, 1.16),
];
const mailbox = [
  box("#a0815a", .095, 1.1, .095, 0, -.21),
  box("#3979ac", .56, .33, .31, 0, .46),
  box("#a7c8d8", .48, .07, .3, 0, .645),
  box("#ef5029", .17, .13, .04, .12, .59, .17),
];
function bin(color: string) {
  return [
    box(color, .65, .9, .71),
    box("#182a30", .74, .1, .79, 0, .49),
    box("#182126", .16, .18, .1, -.21, -.46, -.3),
    box("#182126", .16, .18, .1, -.21, -.46, .3),
  ];
}

// Keep a single batch of 36 cubes. The panels stay low, the light litter
// climbs higher and turns faster. All parts of an object share one transform.
const objects = [
  { parts: rail, seconds: 4.7, height: 3.7, turns: 1.05 },
  { parts: bin("#32836f"), seconds: 4.1, height: 6.9, turns: 1.45 },
  { parts: mailbox, seconds: 4.4, height: 5.4, turns: 1.3 },
  { parts: rail, seconds: 5.1, height: 4.1, turns: 1.1 },
  { parts: bin("#336493"), seconds: 4.2, height: 7.7, turns: 1.55 },
  { parts: mailbox, seconds: 4.9, height: 5.8, turns: 1.35 },
  ...Array.from({ length: 12 }, (_, i) => ({
    parts: [box(["#c6b18a", "#dfded2", "#614f3f"][i % 3], .21 + .07 * (i % 4), .04, .19)],
    seconds: 2.9 + .23 * (i % 6), height: 7 + i % 7, turns: 1.9 + (i % 4) * .17,
  })),
];
export const debrisCount = objects.reduce((n, obj) => n + obj.parts.length, 0);

export function showDebris(contact: number, distance: number, reducedMotion: boolean) {
  return !reducedMotion && contact > 0 && distance < 180;
}

function paintDebris(mesh: InstancedMesh) {
  let slot = 0;
  for (const obj of objects) {
    for (const part of obj.parts) mesh.setColorAt(slot++, part.color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

// Each mounted column owns its scratch matrices. Sampling the buffered clock
// directly makes repeats, late joins and resumes independent of frame rate.
export function createDebrisUpdater() {
  const pivot = new Object3D();
  const pose = new Matrix4();
  return (mesh: InstancedMesh, age: number, contact: number) => {
    if (!mesh.instanceColor) paintDebris(mesh);
    let slot = 0;
    for (let i = 0; i < objects.length; i++) {
      const obj = objects[i];
      const u = (age / obj.seconds + i * .618034) % 1;
      const arc = Math.sin(Math.PI * u);
      const angle = i * 2.4 + u * 2 * Math.PI * obj.turns;
      const radius = 5.9 - 2.6 * arc + 1.55 * u;
      // Fold in at both ends so wrapping the orbit can't teleport a full panel.
      const size = contact * Math.min(1, 3 * arc);
      pivot.position.set(Math.cos(angle) * radius, .16 + size * (1.5 + arc * obj.height),
        Math.sin(angle) * radius);
      pivot.rotation.set(.62 * angle, angle, i + u * obj.turns * 5);
      pivot.scale.setScalar(size);
      pivot.updateMatrix();
      for (const part of obj.parts) {
        mesh.setMatrixAt(slot++, pose.multiplyMatrices(pivot.matrix, part.local));
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
