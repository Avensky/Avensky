import { Mesh, type BufferGeometry, type Object3D } from "three";
import { isBottomFlounce } from "./trouserFit";

/** Route whole pattern pieces to an existing material so original colors and live dyes agree. */
export function matchGarmentPanelDyes(garment: Object3D, owned?: BufferGeometry[]) {
  const blouse = garment.getObjectByName("CLOTH_MEDIEVAL_04_2_1");
  const panel = blouse ?? garment.getObjectByName("CLOTH_PANTS_04_FABRIC");
  if (!(panel instanceof Mesh) || Array.isArray(panel.material)) return;
  const match = garment.getObjectByName(blouse ? "CLOTH_MEDIEVAL_04_3_1" : "CLOTH_PANTS_04_TRIM");
  if (!(match instanceof Mesh) || Array.isArray(match.material)) return;
  const source = panel.geometry, uv = source.getAttribute("uv"), index = source.getIndex();
  if (!index || !uv) return;
  const original: number[] = [], matched: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const u = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3;
    const v = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
    // The sleeve and cuff islands sit beside the blouse front and back. The last
    // flounce sits just above the trouser legs in the shared normal atlas.
    const useMatch = blouse ? u > (v < .79 ? .243 : .2625) : isBottomFlounce(u, v);
    (useMatch ? matched : original).push(a, b, c);
  }
  if (!original.length || !matched.length) return;
  // The fitter usually owns this geometry already. Never reorder a cached source mesh.
  const geometry = owned?.includes(source) ? source : source.clone();
  if (geometry !== source) owned?.push(geometry);
  geometry.setIndex(original.concat(matched));
  geometry.clearGroups();
  geometry.addGroup(0, original.length, 0);
  geometry.addGroup(original.length, matched.length, 1);
  panel.geometry = geometry;
  panel.material = [panel.material, match.material];
}
