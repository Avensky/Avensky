import { BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Object3D, type BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Bake the paint into one indexed geometry per model, shared across instances. */
export function recoveryParts() {
  const pieces: BufferGeometry[] = [];
  const piece = new Object3D(), color = new Color();
  const box = new BoxGeometry(), drum = new CylinderGeometry(.5, .5, 1, 12);
  function part(tint: string, x: number, y: number, z: number, w: number, h: number, d: number,
    pitch = 0, roll = 0, shape: BufferGeometry = box) {
    piece.position.set(x,y,z);
    piece.scale.set(w,h,d);
    piece.rotation.set(pitch,0,roll);
    piece.updateMatrix();
    const part = shape.clone().applyMatrix4(piece.matrix);
    const rgb = new Float32Array(part.attributes.position.count * 3);
    color.set(tint);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb,i);
    part.setAttribute("color", new Float32BufferAttribute(rgb, 3));
    pieces.push(part);
  }
  function join() {
    const geometry = mergeGeometries(pieces);
    for (const p of pieces) p.dispose();
    pieces.length = 0;
    return geometry;
  }

  return { part, join, drum, dispose() { box.dispose(); drum.dispose(); } };
}

// Build once in truck space (+Z forward), so the entire patrol shares a body draw.
export function recoveryModels() {
  const { part, join, drum, dispose } = recoveryParts();
  const dark = "#21262a", steel = "#879099", yellow = "#ffa425", ivory = "#fff7df";
  part(dark,0,.58,0,2.08,.37,6.75);
  part(yellow,0,1.18,2.02,2.15,.86,2.59);
  part(dark,0,1.15,3.32,1.13,.63,.06);
  for (let i = 0; i < 4; i++) part(steel,0,.93 + i*.15,3.36,1.06,.04,.04);
  part(steel,0,.71,3.39,2.19,.17,.22);
  part("#234155",0,1.98,1.59,2.05,.8,1.73);
  part(ivory,0,2.41,1.59,2.18,.12,1.98);
  part(dark,0,2.52,1.43,1.87,.1,.29);
  part("#404a51",0,.83,-1.36,2.14,.16,3.94);
  part(yellow,0,1.26,.36,2.17,.8,.63);
  part(dark,0,1.79,.4,1.85,.18,.57);
  part(dark,0,1.14,-.76,.56,.51,.55,0,Math.PI/2,drum);
  part(yellow,0,1.74,-1.76,.32,.32,3.04,.43);
  part(steel,0,2.30,-3,.2,.2,1.21,.43);
  part(dark,0,2.52,-3.48,.31,.31,.31,0,Math.PI/2,drum);
  part(steel,0,.42,-3.51,.22,.21,.66);
  part(dark,0,.41,-3.82,1.94,.15,.16);
  for (let i = -5; i <= 5; i++) part(i%2 ? ivory : "#e3391e", i*.17,.9,-3.38,.17,.21,.06,0,-.23);
  for (const side of [-1,1]) {
    part(ivory,.815*side,1.24,3.325,.45,.27,.07);
    part(ivory,side,1.98,.8,.13,.78,.14);
    part(ivory,side,1.98,2.4,.13,.8,.14);
    part(dark,1.19*side,1.88,2.22,.23,.38,.18);
    part(ivory,1.082*side,1.31,1.64,.03,.21,1.86);
    part(dark,1.11*side,1.52,1.13,.045,.06,.3);
    part(yellow,side,1.1,-1.68,.24,.45,3.26);
    part(ivory,side*1.13,1.22,-1.68,.03,.085,3.21);
    part("#df332e",side*.91,1.1,-3.35,.21,.21,.06);
    part(steel,.33*side,1.42,-1.36,.1,.1,2.35,.53);
    for (const z of [-2.12,2.13]) {
      part("#16191c",side*1.04,.51,z,1.02,.42,1.02,0,Math.PI/2,drum);
      part(steel,side*1.25,.51,z,.59,.055,.59,0,Math.PI/2,drum);
      part(dark,side*1.29,.51,z,.27,.07,.27,0,Math.PI/2,drum);
    }
  }
  const truck = join();
  const cone = new CylinderGeometry(.055,.227,.68,10);
  part(dark,0,.046,0,.55,.09,.55);
  part("#ff5018",0,.42,0,1,1,1,0,0,cone);
  part(ivory,0,.47,0,.292,.115,.292,0,0,drum);
  const marker = join();
  part(dark,0,.05,0,1.43,.10,.54);
  for (const side of [-1,1]) part(steel,.53*side,.58,0,.065,1.12,.065);
  part("#191d21",0,1.20,0,1.7,.87,.09);
  part(ivory,0,1.625,0,1.7,.04,.10);
  part(ivory,0,.775,0,1.7,.04,.10);
  const board = join();
  dispose(); cone.dispose();
  return { truck, marker, board };
}
