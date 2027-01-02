import { BufferAttribute, Group, Matrix4, Mesh, type BufferGeometry, type Object3D } from "three";

// The two Xeno ZN8 exports share the same rear deck. Their painted "Wing"
// mesh is actually the decklid and quarter-panel trim, NOT removable aero.
// Keep the reviewed revisions separate from lookalikes and future exports.
export const gr86WingPins = {
  "review-gr86-zn8-xeno-rz": "1d93fb0362bb65847ad5d684e22887d378e16217210c4a923ad7daa1305ee75a",
  "review-gr86-zn8-xeno-wide": "eb708668ef620c9c99742653932f31ad83d811c027c51cc159f02d92fbe69f12",
  "review-gr86-zn8-pandem-v1": "ed0bcb759220a0fb1d2ddaa835543ec6eb39d3bc36efe0a125836868292888f0",
} as const;
export type Gr86WingId = keyof typeof gr86WingPins;
export type Gr86WingChoice = "factory" | "removed" | Gr86WingId;
export const isGr86WingId = (id: string): id is Gr86WingId =>
  Object.hasOwn(gr86WingPins, id);
export const otherGr86Wing = (id: Gr86WingId): Gr86WingId | undefined =>
  id === "review-gr86-zn8-xeno-rz" ? "review-gr86-zn8-xeno-wide" :
  id === "review-gr86-zn8-xeno-wide" ? "review-gr86-zn8-xeno-rz" : undefined;

type Part = readonly [string, number, number];
const fits: Record<Gr86WingId, {deck: Part; wing: readonly Part[]; paintCut?: {indices:number; vertices:number}}> = {
  "review-gr86-zn8-xeno-rz": {
    deck: ["GT86_1Wing1a_Paint_Geo_lodA_Wing1a_Paint_Geo_lodA_Toyo_ef75635", 2895, 14547],
    wing: [
      ["GT86_1Wing1a_Badge_Geo_lodA_Wing1a_Badge_Geo_lodA_Toyo_d6e6aff",112,216],
      ["GT86_1Wing1a_Base_Geo_lodA_Wing1a_Base_Geo_lodA_Toyota_35ff51a",48,120],
      ["GT86_1Wing1a_Carbon1_Geo_lodA_Wing1a_Carbon1_Geo_lodA__fbe42aa",653,3462],
      ["GT86_1Wing1a_Coloured_Geo_lodA_Wing1a_Coloured_Geo_lod_27ae233",1131,5604],
    ],
  },
  "review-gr86-zn8-xeno-wide": {
    deck: ["GT86_1Wing1b_Paint_Geo_lodA_Wing1b_Paint_Geo_lodA_Toyo_2c745ac",2927,14835],
    wing: [
      ["GT86_1Wing1b_Badge_Geo_lodA_Wing1b_Badge_Geo_lodA_Toyo_b8a21e4",88,132],
      ["GT86_1Wing1b_Base_Geo_lodA_Wing1b_Base_Geo_lodA_Toyota_7e45caf",336,840],
      ["GT86_1Wing1b_Carbon1_Geo_lodA_Wing1b_Carbon1_Geo_lodA__695b640",753,3816],
      ["GT86_1Wing1b_Carbon2_Geo_lodA_Wing1b_Carbon2_Geo_lodA__5b6ed80",277,1248],
      ["GT86_1Wing1b_Coloured_Geo_lodA_Wing1b_Coloured_Geo_lod_b8193c9",1192,6156],
    ],
  },
  "review-gr86-zn8-pandem-v1": {
    deck: ["PANDEMWing3a_Paint_Geo_lodA_Wing3a_Paint_Geo_lodA_Toyo_4ded476",3141,16920],
    wing: [
      ["PANDEMWing3a_Base_Geo_lodA_Wing3a_Base_Geo_lodA_Toyota_8ce7882",24,60],
      ["PANDEMWing3a_Coloured_Geo_lodA_Wing3a_Coloured_Geo_lod_7292820",1813,7404],
    ],
    // Actual paint topology: the last 1,788 triangles are a separate
    // spoiler island; all preceding faces belong to deck/trim.
    paintCut: { indices: 11556, vertices: 2143 },
  },
};

export function findGr86Wing(root: Object3D, id: string) {
  if (!isGr86WingId(id)) return;
  const { deck, wing, paintCut } = fits[id];
  const meshes: Mesh[] = [];
  for (const [name, vertices, indices] of [deck, ...wing]) {
    const matches: Object3D[] = [];
    root.traverse(node => { if (node.name === name) matches.push(node); });
    const mesh = matches[0];
    if (matches.length !== 1 || !(mesh instanceof Mesh) ||
      mesh.geometry.attributes.position?.count !== vertices || mesh.geometry.index?.count !== indices ||
      Array.isArray(mesh.material) || !mesh.visible || !mesh.material.visible) return;
    meshes.push(mesh);
  }
  if (paintCut) {
    const index = meshes[0].geometry.index!;
    // Fail closed if even one triangle crosses the reviewed partition.
    for (let i = 0; i < index.count; i++)
      if ((index.getX(i) < paintCut.vertices) !== (i < paintCut.indices)) return;
  }
  return { deck: meshes[0], wing: meshes.slice(1), paintCut };
}

// Donor meshes retain their existing textures, normals and source pivots.
// No re-export and no modification to cached geometry or other cars.
// The caller owns the digest-verified donor and releases it AFTER restore().
export function mountGr86Wing(root: Object3D, id: Gr86WingId, choice: Gr86WingChoice, donor?: Object3D) {
  if (choice === "factory" || choice === id) return;
  const base = findGr86Wing(root, id);
  if (!base || root.getObjectByName("gr86-shared-wing")) return;
  const attachment = new Group();
  attachment.name = "gr86-shared-wing";
  if (choice !== "removed") {
    if (choice !== otherGr86Wing(id) || !donor || donor === root) return;
    const fit = findGr86Wing(donor, choice);
    if (!fit) return;
    donor.updateWorldMatrix(true, true);
    const inverse = new Matrix4().copy(donor.matrixWorld).invert();
    for (const source of fit.wing) {
      const part = source.clone(false);
      // Copy the mounting frame relative to the donor root, not the
      // showroom's world transform. Donor and target deck surfaces match
      // within 0.3 mm at both measured mounting footprints.
      part.matrix.multiplyMatrices(inverse, source.matrixWorld);
      part.matrixAutoUpdate = false;
      attachment.add(part);
    }
  }
  // Do not touch the base until every donor part has been validated.
  const originalDeck = base.deck.geometry;
  let stripped: BufferGeometry | undefined;
  if (base.paintCut) {
    // Only Pandem removal is admitted. Keep all deck/trim indices, attributes
    // and source material. Allocate an owned replacement index.
    if (choice !== "removed") return;
    stripped = originalDeck.clone();
    stripped.setIndex(new BufferAttribute(originalDeck.index!.array.slice(0, base.paintCut.indices),1));
    stripped.clearGroups();
    stripped.setDrawRange(0,base.paintCut.indices);
    base.deck.geometry = stripped;
  }
  const previous = base.wing.map(mesh => mesh.visible);
  base.wing.forEach(mesh => { mesh.visible = false; });
  if (attachment.children.length) root.add(attachment);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    attachment.removeFromParent();
    attachment.clear();
    if (stripped) { base.deck.geometry = originalDeck; stripped.dispose(); }
    base.wing.forEach((mesh, i) => { mesh.visible = previous[i]; });
  };
}
