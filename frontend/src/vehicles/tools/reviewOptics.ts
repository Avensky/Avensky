import { FrontSide, Mesh, MeshStandardMaterial } from "three";
import { clearLamp } from "./fleetFinish.ts";

// Match individual draws. Several exports share a glass material across
// windows, lamp covers, turn signals and trim.
export function reviewOptic(id: string, mesh: Mesh) {
  const m = mesh.material;
  if (!(m instanceof MeshStandardMaterial)) return;
  const vertices = mesh.geometry.getAttribute("position")?.count, indices = mesh.geometry.index?.count;
  const matches = (name: string, v: number, i: number) =>
    m.name === name && vertices === v && indices === i;
  let cover = false, insert = false;
  switch (id) {
    case "review-wrangler-adventure-rubicon":
      // Keep the 390-vertex windshield on the owner tint.
      cover = m.name === "univ-glass" && (vertices === 22 && indices === 60 ||
        vertices === 369 && indices === 1476 || vertices === 1259 && indices === 4929 ||
        vertices === 126 && indices === 660 || vertices === 109 && indices === 438);
      break;
    case "review-wrx-sti-sti":
      // Ten white daytime LEDs have a separate baked strength of 35. At
      // garage exposure they bloom across the now transparent cover.
      if (matches("Small Lights", 580, 3360) && m.emissiveIntensity > .35) {
        const strip = m.clone();
        strip.emissiveIntensity = .35;
        return strip;
      }
      // The STI lenses are closed solids. Drawing the inner wall as well
      // doubles the pale reflection and stacks four layers over the brakes.
      if (matches("White Glass", 796, 4752) || matches("Brake Light Glass", 1844, 11040) ||
          matches("Brake Light Glass", 352, 528)) {
        const lens = new MeshStandardMaterial({ name: m.name });
        clearLamp(lens);
        lens.side = FrontSide;
        lens.opacity = .055;
        lens.roughness = .065;
        lens.userData.opticalCover = true;
        return lens;
      }
      // The C-shaped stop and reverse optics sit in front of this backing.
      // Opacity here prevents the trunk showing through the reflector.
      if (matches("Rear light lens", 836, 4992)) {
        const backing = new MeshStandardMaterial({ name: m.name, side: FrontSide,
          color: 0x760b0d, roughness: .20, metalness: .30 });
        backing.userData.opticalInsert = true;
        return backing;
      }
      if (matches("Front Light Backdrop", 2860, 16896)) {
        // Only the two circular projector bowls, never the black housing.
        const reflector = new MeshStandardMaterial({ name: m.name, color: 0x9caebe,
          roughness: .18, metalness: .78, side: m.side });
        reflector.userData.opticalInsert = true;
        return reflector;
      }
      insert = matches("Light Bulb", 140, 576) || matches("Bright Lights", 308, 1824) ||
        matches("Bright Lights.001", 812, 3072) || matches("Rear Window Lights.001", 5576, 24576);
      break;
    case "review-granvia-hybrid":
      cover = matches("glass_light", 2238, 4584) || matches("glass_light", 3245, 6546) ||
        matches("glass_light", 531, 1824);
      break;
    case "review-trueno-ae86-1985":
      cover = matches("AE86:MI_Glass_Light1", 638, 2970);
      break;
    default:
      return;
  }
  if (cover) {
    const lens = new MeshStandardMaterial({ name: m.name });
    clearLamp(lens);
    lens.userData.opticalCover = true;
    return lens;
  }
  if (insert) {
    const diode = m.clone();
    diode.emissiveIntensity = 0;
    if (id === "review-wrx-sti-sti") {
      // Neutral reflectors retain structure when the separate road light
      // overlay is off. The service brake overlay controls illumination.
      const rear = m.name === "Bright Lights.001" || m.name === "Rear Window Lights.001";
      const projector = m.name === "Light Bulb";
      diode.color.set(rear ? 0x991213 : projector ? 0x486688 : 0x84929f);
      diode.roughness = projector ? .1 : .23;
      diode.metalness = rear ? .22 : .62;
    }
    diode.userData.opticalInsert = true;
    return diode;
  }
}

// The C8 combines the back window with the lamp covers. Each door also
// shares a draw between the mirror indicator lens and its side window.
// Retain the existing index buffer order and tint only the cabin portion.
export function c8Optics(mesh: Mesh) {
  const g = mesh.geometry, glass = mesh.material;
  if (!(glass instanceof MeshStandardMaterial) || glass.name !== "Other Glasses than Windshield" ||
      !glass.userData.cabinWindow || g.groups.length || !g.index) return;
  const p = g.getAttribute("position"), index = g.index;
  const back = p.count === 2818 && index.count === 10482;
  const door = p.count === 220 && index.count === 762 || p.count === 210 && index.count === 738;
  if (!back && !door) return;
  const cut = back ? 186 : 372;
  for (let i = 0; i < index.count; i++) {
    const vertex = index.getX(i);
    if (vertex >= p.count) return;
    if (back) {
      if ((i < cut) !== (vertex < 64)) return;
    } else {
      const x = p.getX(vertex) * (p.count === 220 ? -1 : 1);
      if (!(i < cut ? x > .20 && x < .27 : x < -.07 && x > -.34)) return;
    }
  }
  const copy = g.clone();
  copy.addGroup(0, cut, back ? 0 : 1);
  copy.addGroup(cut, index.count - cut, back ? 1 : 0);
  const lens = new MeshStandardMaterial({ name: "C8 lamp cover" });
  clearLamp(lens);
  lens.userData.opticalCover = true;
  mesh.geometry = copy;
  mesh.material = [glass, lens];
  return () => {
    if (mesh.geometry === copy) mesh.geometry = g;
    copy.dispose();
    lens.dispose();
  };
}
