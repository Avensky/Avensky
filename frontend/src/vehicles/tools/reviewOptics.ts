import { wrxRallyOptic } from "./wrxRallyOptics.ts";
import { withReflector } from "./lampReflector.ts";
import { FrontSide, Mesh, MeshStandardMaterial } from "three";
import { lampHardware, marismaChamber } from "./lampHardware.ts";
import { reviewLampRole } from "./reviewLamps.ts";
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
    case "review-civic-ek9-spoon": {
      // A clear shell covers a red pane, two clear inserts and a chrome
      // chamber. Retain the measured partitions under the clear shell.
      if (matches("glass_lights", 3148, 18096) || matches("glass_lights", 6066, 35520) ||
          matches("reverse_glass", 466, 2544) || matches("reverse_glass", 286, 1536) ||
          matches("vray_headlights", 4136, 22464)) {
        const pane = lampHardware(mesh, m.name, "clear");
        pane.color.setHex(0xffffff);
        pane.opacity = .045;
        return pane;
      }
      if (matches("glass_taillight", 2538, 13728)) return marismaChamber(mesh, m.name, true);
      const role = reviewLampRole(id, mesh, m.name);
      if (role === 4 || matches("chrome_tails_veryshinyuwu", 13780, 75324))
        return marismaChamber(mesh, m.name);
      if (matches("reflector_taillights", 480, 2448)) return lampHardware(mesh, m.name, "tail");
      if (role === 1 || matches("chrome_lights", 4476, 25548)) return lampHardware(mesh, m.name, "reflector");
      return;
    }
    case "review-camry-xv70-hybrid": {
      const role = reviewLampRole(id, mesh, m.name);
      if (role === 1 || matches("Glass_Light", 19767, 54780) || matches("Glass_Light", 3092, 10596))
        return lampHardware(mesh, m.name, "clear");
      // Keep the red boot cover transparent above the two separate LED strips.
      if (matches("Red_glass", 3568, 15522) || (mesh.name === "Mesh085_3" && matches("Red_glass", 2012, 6942)))
        return lampHardware(mesh, m.name, "rear");
      if (matches("Glass_Light", 680, 2565) || matches("Glass_Light", 681, 2565) ||
          matches("Light_Emiss", 1208, 3990) || matches("Light_Emiss", 218, 492) ||
          matches("Light_Emiss", 557, 2274)) return lampHardware(mesh, m.name, "clear");
      if (matches("Light_Reflector", 557, 2274)) return lampHardware(mesh, m.name, "reflector");
      if (matches("Light_Detail", 542, 2568)) return lampHardware(mesh, m.name, "reflector");
      if (matches("Light_Reflector", 96, 276) || matches("Light_Emiss", 96, 276)) {
        const insert = lampHardware(mesh, m.name, "tail");
        const prisms = insert.onBeforeCompile;
        insert.customProgramCacheKey = () => "xv70-reflector-v1";
        insert.onBeforeCompile = function(shader, renderer) {
          prisms.call(this, shader, renderer);
          shader.fragmentShader = withReflector(shader.fragmentShader);
        };
        return insert;
      }
      if (role === 4 || matches("Light_Emiss", 172, 492) || matches("Checker_Emiss", 184, 528))
        return lampHardware(mesh, m.name, "tail");
      return;
    }
    case "review-model-3-standard-source": {
      const role = reviewLampRole(id, mesh, m.name);
      if (role === 4 || role === 5 || matches("AL_MATERIAL_00001", 1162, 6432) ||
          matches("AL_MATERIAL_00001", 327, 1776)) return lampHardware(mesh, m.name, "tail");
      if (matches("AL_MATERIAL_00007", 3078, 17604) || matches("AL_MATERIAL_00007", 2710, 15552))
        return lampHardware(mesh, m.name, "reflector");
      if (role === 1) return lampHardware(mesh, m.name, "projector");
      return;
    }
    case "review-wrx-sti-spec-c":
      return wrxRallyOptic(mesh, m);
    case "review-wrangler-adventure-rubicon":
      // The exporter gave all light inserts the same bare grey finish.
      // Restore the red surrounds and amber markers without tinting the
      // clear reverse windows, fog lamps or the cabin.
      if (matches("t_light_d.001",86,258) || matches("t_light_d.001",85,255) ||
          matches("t_light_d.001",331,807)) return lampHardware(mesh, m.name, "tail");
      if (matches("t_light_d.001",414,726) || matches("t_light_d.001",412,720))
        return lampHardware(mesh, m.name, "backing");
      if (matches("t_light_d.002",42,132) || matches("t_light_d.002",33,99))
        return lampHardware(mesh, m.name, "signal");
      if (matches("t_light_d.002",4,6) || matches("t_light_d",14,36))
        return lampHardware(mesh, m.name, "reflector");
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
      if (mesh.name === "Back_Up_Lights001" && matches("White Stained Glass.001", 511, 1920)) {
        // Retain the prismatic texture across both amber and silver facets.
        const insert = lampHardware(mesh, m.name, "reflector");
        if (m.map && mesh.geometry.hasAttribute("uv")) {
          insert.map = m.map;
          insert.color.setHex(0xffffff);
          insert.metalness = .32;
        }
        return insert;
      }
      // The C-shaped stop and reverse optics sit in front of this backing.
      // Opacity here prevents the trunk showing through the reflector.
      if (matches("Rear light lens", 836, 4992)) {
        const back = lampHardware(mesh, m.name, "backing");
        const prepare = back.onBeforeCompile;
        back.customProgramCacheKey = () => "sti-reflector-v1";
        back.onBeforeCompile = function (shader, renderer) {
          prepare.call(this, shader, renderer);
          // Only the unpowered lower red lip returns incident headlight energy.
          shader.vertexShader = "varying vec2 stiLip;\n" + shader.vertexShader.replace(
            "#include <begin_vertex>", "#include <begin_vertex>\nstiLip = vec2(abs(position.x), position.y);");
          shader.fragmentShader = "varying vec2 stiLip;\n" + withReflector(shader.fragmentShader,
            "step(.55, stiLip.x) * step(stiLip.x, .705) * step(.097, stiLip.y) * step(stiLip.y, .125)");
        };
        return back;
      }
      if (matches("Front Light Backdrop", 2860, 16896)) {
        // Only the two circular projector bowls, never the black housing.
        const reflector = new MeshStandardMaterial({ name: m.name, color: 0x9caebe,
          roughness: .18, metalness: .78, side: m.side });
        reflector.userData.opticalInsert = true;
        return reflector;
      }
      if (matches("Bright Lights.001", 812, 3072) || matches("Rear Window Lights.001", 5576, 24576))
        return lampHardware(mesh, m.name, "tail");
      insert = matches("Light Bulb", 140, 576) || matches("Bright Lights", 308, 1824);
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
      const projector = m.name === "Light Bulb";
      diode.color.set(projector ? 0x486688 : 0x84929f);
      diode.roughness = projector ? .1 : .23;
      diode.metalness = .62;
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
