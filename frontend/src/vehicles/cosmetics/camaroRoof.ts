import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshPhysicalMaterial, Vector3, type Object3D } from "three";
import { applyPaintFinish, setVeyrite, veyriteSkin } from "../../game/preview/garageVehiclePaint.ts";
import { staticVehicleBatchSources } from "../tools/staticVehicleBatches.ts";
import { CARBON, installWeave } from "./carbonWeave.ts";
import type { HeroAppearance } from "./heroLoadouts.ts";

// The glass and roof skin have a common local frame. The pane is inset by
// about 7 mm. Replace its top faces only, matching the surrounding sheet
// metal at the outer lip, including the normals that carry its highlights.
function fitRoof(root: Object3D, pane: Mesh) {
  let shell: BufferGeometry | undefined;
  root.traverse(node => {
    if (shell || !(node instanceof Mesh)) return;
    for (const source of staticVehicleBatchSources(node) ?? [node]) {
      if (source.name === "BODY" && source.geometry.attributes.position?.count === 3309 &&
          source.geometry.index?.count === 10218) shell = source.geometry;
    }
  });
  if (!shell) return;
  const { position, normal } = pane.geometry.attributes;
  const { position: body, normal: outer } = shell.attributes;
  if (!normal || !outer || !position || !body) return;
  const positions = new Float32BufferAttribute(position.count * 3, 3);
  const normals = new Float32BufferAttribute(position.count * 3, 3);
  const p = new Vector3(), sample = new Vector3();
  let snapped = 0;
  for (let i = 0; i < position.count; ++i) {
    positions.setXYZ(i, position.getX(i), position.getY(i), position.getZ(i));
    normals.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
    if (normal.getY(i) < .95) continue;
    p.fromBufferAttribute(position, i);
    let nearest = .009 ** 2, match = -1;
    // Exterior range of the measured Camaro roof in partPaint.ts.
    for (let j = 627; j < 743; ++j) {
      if (outer.getY(j) < .95) continue;
      const d = sample.fromBufferAttribute(body, j).distanceToSquared(p);
      if (d < nearest) { nearest = d; match = j; }
    }
    if (match >= 0) {
      positions.setXYZ(i, body.getX(match), body.getY(match), body.getZ(match));
      normals.setXYZ(i, outer.getX(match), outer.getY(match), outer.getZ(match));
      snapped++;
    }
  }
  const faces: number[] = [], index = pane.geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (Math.min(normal.getY(a), normal.getY(b), normal.getY(c)) > .95) faces.push(a,b,c);
  }
  if (snapped !== 34 || faces.length !== 144) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.setIndex(faces);
  return geometry;
}

export function mountCamaroRoof(root: Object3D) {
  const pane = root.getObjectByName("SUNROOF_window");
  if (!(pane instanceof Mesh) || pane.geometry.attributes.position?.count !== 110 ||
      pane.geometry.index?.count !== 324) return;
  const glass = pane.material, original = pane.geometry;
  // A second, inverted pane lives in the front-window group, 2 mm above
  // the named glass. Match that primitive alone, leaving cabin windows intact.
  const outerPane = root.getObjectByName("FRONT_windows")?.children.find(child => {
    if (!(child instanceof Mesh) || child.geometry.attributes.position?.count !== 108 ||
        child.geometry.index?.count !== 324) return false;
    const p = child.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 1.34 || p.getY(i) > 1.37 || p.getZ(i) < -.68 || p.getZ(i) > -.11) return false;
    }
    return true;
  });
  const visible = outerPane?.visible ?? true;
  let insert: BufferGeometry | undefined, coat: MeshPhysicalMaterial | undefined;
  const weave = { value:false };
  const restore = () => {
    if (pane.geometry === insert) pane.geometry = original;
    if (pane.material === coat) pane.material = glass;
    if (outerPane) outerPane.visible = visible;
  };
  return {
    update(style?: HeroAppearance) {
      if (style?.roofStyle !== "solid") return restore();
      insert ??= fitRoof(root, pane);
      if (!insert) return;
      if (!coat) {
        coat = new MeshPhysicalMaterial({ side:DoubleSide });
        coat.name = "Camaro solid roof";
        coat.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>",
            "#include <color_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(.021);");
        };
        installWeave(coat, weave);
      }
      const color = style.roofColor?.startsWith("#") ? style.roofColor
        : style.body?.startsWith("#") ? style.body : "#1f1f1f";
      coat.color.set(color);
      weave.value = color.toLowerCase() === CARBON;
      applyPaintFinish(coat, .45, style.finish, style.metallic);
      setVeyrite(coat, style.roofColor?.startsWith("#") ? undefined : veyriteSkin(style));
      pane.geometry = insert;
      pane.material = coat;
      if (outerPane) outerPane.visible = false;
    },
    dispose() {
      restore();
      insert?.dispose();
      coat?.dispose();
    },
  };
}
