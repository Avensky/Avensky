import { BufferAttribute, BufferGeometry, Mesh, type Object3D } from "three";

export type MiataBody = { roadster: boolean; cleanDeck: boolean };
export const miataFactory: MiataBody = { roadster: false, cleanDeck: false };

// These are disconnected islands of the two released hardtops. Triangle
// offsets refer to the fixed shell AFTER separating the moving headlamps.
// Keep the windshield frame, fixed vent panes, rear deck and third stop.
const panels: [string, number, number, number, number, number][] = [
  // suffix, vertices, faces, first roof face, end, first index
  ["001_RRpbrPaintPrimary_0", 26070, 35297, 3842, 7292, 2598],
  ["_RRpbrMatteBlack_0", 50073, 16407, 0, 4478, 14284],
  ["_RRpbrGlossBlack_0", 3627, 1823, 0, 699, 0],
  ["_RRpbrPaintPrimary_0", 5866, 4129, 923, 947, 837],
  ["_RLA_miata_glass_0", 8650, 724, 0, 724, 4097],
  ["_RLA_miata_glass_int_0", 456, 724, 0, 724, 0],
  ["_RLA_miata_dash_0", 525, 403, 0, 403, 0],
  ["window_rf_RLA_miata_glass_0", 144, 224, 0, 200, 0],
  ["window_lf_RLA_miata_glass_0", 150, 224, 0, 200, 0],
  ["window_rf_RLA_miata_glass_int_0", 150, 224, 24, 224, 21],
  ["window_lf_RLA_miata_glass_int_0", 144, 224, 24, 224, 21],
];

function island(root: Object3D, [name, count, faces, from, end, first]: typeof panels[number], i: number) {
  const prefix = name.startsWith("window") ? "RLA_miata_" : "RLA_miata_headlight_R_popup";
  const mesh = root.getObjectByName(prefix + name);
  if (!(mesh instanceof Mesh)) return;
  const source: BufferGeometry = mesh.geometry;
  const index = source.index;
  if (!index || index.count !== 3 * faces || source.attributes.position?.count !== count ||
    index.getX(from * 3) !== first || source.drawRange.start !== 0 || source.drawRange.count < index.count ||
    (!i && (index.getX(0) !== 149 || index.getX(end * 3) !== 4799)) ||
    (source.groups.length && end - from !== faces)) return;
  const visible = mesh.visible;
  let copy: BufferGeometry | undefined;
  const restore = () => {
    if (mesh.geometry === copy) mesh.geometry = source;
    copy?.dispose();
    copy = undefined;
    mesh.visible = visible;
  };
  return {
    restore,
    set({roadster, cleanDeck}: MiataBody) {
      restore();
      // The lip is the first island on the painted body. The top is next.
      const start = !i && cleanDeck ? 0 : from;
      const stop = roadster ? end : from;
      if (start === stop) return;
      if (!start && stop === faces) { mesh.visible = false; return; }
      const out = new BufferGeometry();
      for (const [key, attribute] of Object.entries(source.attributes)) out.setAttribute(key, attribute);
      const ids = index.array, after = stop * 3, keep = start * 3;
      if (!keep || after === ids.length) {
        out.setIndex(index);
        out.setDrawRange(keep ? 0 : after, keep || ids.length - after);
      } else {
        const retained = ids.slice(0, ids.length - after + keep);
        retained.set(ids.subarray(after), keep);
        out.setIndex(new BufferAttribute(retained, 1));
      }
      mesh.geometry = copy = out;
    },
  };
}

export function fitMiataBody(root: Object3D) {
  const parts = panels.map((spec, i) => island(root, spec, i));
  if (parts.some(part => !part)) return;
  let current = miataFactory;
  return {
    set(choice: MiataBody) {
      if (current.roadster === choice.roadster && current.cleanDeck === choice.cleanDeck) return;
      for (const part of parts) part!.set(choice);
      current = choice;
      return true;
    },
    dispose() { for (const part of parts.splice(0)) part!.restore(); },
  };
}
