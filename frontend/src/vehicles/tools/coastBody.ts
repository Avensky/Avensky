import { mountAxleFlaps, mountTrailLights } from "./wrxRally.ts";
import { Box3, DoubleSide, MeshBasicMaterial, Raycaster, Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import type { HeroAppearance } from "../cosmetics/heroLoadouts.ts";
import { WINDOW_TONES, type WindowTone } from "../../game/preview/windowTones.ts";
import { setVeyrite, shadeVeyrite, veyriteSkin } from "../../game/preview/garageVehiclePaint.ts";
import { bindCoastWheels } from "./coastWheels.ts";

export type CoastStyle = Partial<Pick<HeroAppearance,
  "trailKit" | "coast_base" | "coast_kit" | "spoiler" | "rearBumper" | "body" | "finish" | "metallic" | "rimColor" |
  "skin" | "hoodColor" | "trunkColor" | "spoilerColor">>;

// Only the painted shells take a panel color. The hinge carries other pieces,
// including the plate lamps, spoiler hardware and the hood liner.
function paintSlot(part: string) {
  if (part === "Hood") return "hoodColor";
  if (part === "Trunk") return "trunkColor";
  if (part === "Spoiler") return "spoilerColor";
  return "body";
}

// Each bit selects a set of panels. Shared panels appear once, even when
// switching versions repeatedly. The underlying career and chassis never change.
export function coastVariant(style?: CoastStyle) {
  if (style?.coast_kit === "v1") return 4;
  if (style?.coast_kit === "v2") return 8;
  return style?.coast_base === "frs" ? 2 : style?.coast_base === "gt86" ? 1 : 0;
}

// The V1 and V2 wings share a trunk (mask 12). Their diffusers also meet
// the same mounting seam. Each bumper stays paired with its own fenders.
function accessoryVariant(variant: number, choice: CoastStyle["spoiler" | "rearBumper"]) {
  if (variant !== 4 && variant !== 8) return variant;
  return choice === "sport" ? 4 : choice === "track" ? 8 : variant;
}

function makeDoor(root: Object3D, name: string) {
  const pivot = root.getObjectByName(name);
  const spec: unknown = pivot?.userData.coastHinge;
  if (!pivot || !pivot.children.length || !Array.isArray(spec) || spec.length !== 4 ||
      !spec.every(Number.isFinite) || !(spec[0] > 0 && spec[0] < .05 && spec[1] > 0 &&
      spec[1] < spec[3] && spec[3] <= 30 && Math.abs(spec[2]) <= 1) || !pivot.position.x)
    throw Error("Missing or invalid Coast door hinge");
  const [travel, knee, forward, end] = spec;
  const rest = pivot.position.clone(), side = Math.sign(rest.x);
  return { pivot, side, move(angle: number) {
    // Absolute pose from rest. Never integrate offsets on top of earlier ones.
    const a = Math.min(Math.abs(angle), Math.PI / 3), degrees = MathUtils.radToDeg(a);
    const release = travel * MathUtils.smoothstep(degrees, 0, knee) *
      (1 - MathUtils.smoothstep(degrees, knee, end));
    pivot.rotation.y = -side * a;
    pivot.position.copy(rest);
    pivot.position.x += side * release;
    pivot.position.z += forward * release;
  } };
}

export function assembleCoast(core: Object3D, modules: Object3D) {
  const root = new Group(), steering = new Group();
  const shared = core.clone(true), panels = modules.clone(true);
  const doors = [makeDoor(shared, "DoorL"), makeDoor(shared, "DoorR")];
  if (doors[0].side === doors[1].side) throw Error("Duplicate Coast door side");
  const wheels = bindCoastWheels(shared, steering);
  root.add(shared, panels, steering);
  const pieces: { mesh: Mesh; variants: number; part: string }[] = [];
  const materials = new Map<string, {
    source: MeshStandardMaterial; material: MeshStandardMaterial; slot: ReturnType<typeof paintSlot>;
  }>();
  let available = 0;
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const variants: number = mesh.userData.coastMask;
    if (!Number.isInteger(variants) || variants < 1 || variants > 15 ||
        !(mesh.material instanceof MeshStandardMaterial)) throw Error("Invalid Coast module");
    if (variants !== 15) available |= variants;
    pieces.push({ mesh, variants, part: mesh.userData.coastPart });
  });
  for (const variant of [1, 2, 4, 8]) {
    if (!(available & variant) || !["Fender", "Frontbumper", "Rearfender", "Rearbumper", "Sideskirt"].every(
      part => pieces.some(p => p.part === part && (p.variants & variant))))
      throw Error("Incomplete Coast body");
  }
  for (const {mesh, part} of pieces) {
    const source = mesh.material as MeshStandardMaterial;
    const slot = source.name === "Body" ? paintSlot(part) : "body";
    const key = source.uuid + slot;
    if (!materials.has(key)) {
      const material = source.clone();
      if (source.name === "Body" && slot !== "spoilerColor") material.onBeforeCompile = shader => shadeVeyrite(shader);
      materials.set(key, { source, material, slot });
    }
    mesh.material = materials.get(key)!.material;
  }

  function hinge(parts: string[], front: boolean) {
    const items = pieces.filter(p => parts.includes(p.part));
    const bounds = new Box3(), pivot = new Group();
    // Keep the trunk hinge on the lid, below either wing.
    for (const {mesh, part} of items) if (part !== "Spoiler") bounds.expandByObject(mesh, true);
    if (!bounds.isEmpty()) {
      pivot.position.set(0, bounds.max.y, front ? bounds.min.z : bounds.max.z);
      root.add(pivot);
      for (const {mesh} of items) pivot.attach(mesh);
    }
    return pivot;
  }
  const hood = hinge(["Hood"], true);
  const trunk = hinge(["Trunk", "Spoiler"], false);
  const radius = new Box3().setFromObject(wheels[0].spin, true).getSize(new Vector3()).y / 2;
  let selected = 0, selectedWing = 0, selectedDiffuser = 0, damage = -1;
  // Measure the installed shell once per equipment change. Work relative
  // to the hinge even if the player fits a kit while the hood is open.
  let lights: ReturnType<typeof mountTrailLights>, flaps: ReturnType<typeof mountAxleFlaps>;
  let equipment: CoastStyle["trailKit"];
  function fitEquipment(kit: CoastStyle["trailKit"]) {
    lights?.dispose();
    flaps?.dispose();
    lights = flaps = undefined;
    equipment = kit;
    if (kit !== "rally" && kit !== "baja") return;
    flaps = mountAxleFlaps(root,wheels,radius);
    hood.updateWorldMatrix(true,true);
    const toHinge = hood.matrixWorld.clone().invert();
    const material = new MeshBasicMaterial({side:DoubleSide});
    const surfaces = pieces.filter(p => p.part === "Hood" && (p.variants & selected)).map(({mesh})=>{
      const copy = new Mesh(mesh.geometry,material);
      copy.matrixAutoUpdate = false;
      copy.matrix.multiplyMatrices(toHinge,mesh.matrixWorld);
      copy.updateMatrixWorld(true);
      return copy;
    });
    const box = new Box3();
    for (const surface of surfaces) box.expandByObject(surface,true);
    const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0));
    if (!box.isEmpty()) lights = mountTrailLights(hood,kit,0,box.getCenter(new Vector3()).z,
      box.max.z-box.min.z,1,(x,z)=>{
        ray.ray.origin.set(x,box.max.y+1,z);
        return ray.intersectObjects(surfaces,false)[0]?.point.y;
      });
    material.dispose();
  }

  function choose(variant: number, mask: number, style?: CoastStyle) {
    const wing = accessoryVariant(variant, style?.spoiler);
    const diffuser = accessoryVariant(variant, style?.rearBumper);
    if (selected === variant && selectedWing === wing && selectedDiffuser === diffuser && damage === mask && equipment === style?.trailKit) return;
    if (![1, 2, 4, 8].includes(variant)) throw Error("Invalid Coast fit");
    const refit = selected !== variant || equipment !== style?.trailKit;
    if (selected !== variant) {
      // Measured arch half-widths (metres). Keep the 239 mm tire about
      // 9 mm inside each lip. Move the whole steering carrier, including
      // the fixed caliper, before refitting the body-mounted mud flaps.
      const front = variant === 4 ? .925 : variant === 8 ? .930 : .888;
      const rear = variant === 4 ? .966 : variant === 8 ? .964 : .887;
      for (const { pivot, definition } of wheels) {
        const x = (definition.steers ? front : rear) - .128;
        definition.center[0] = pivot.position.x = definition.left ? -x : x;
      }
    }
    selected = variant;
    selectedWing = wing;
    selectedDiffuser = diffuser;
    damage = mask;
    const lost = (bits: number) => ((mask >>> bits) & 3) === 3;
    if (refit) fitEquipment(style?.trailKit);
    if (lights) lights.group.visible = !lost(12);
    for (const d of doors) d.pivot.visible = !lost(d.side > 0 ? 8 : 10);
    for (const {mesh, variants, part} of pieces) {
      const fit = part === "Spoiler" ? wing : part === "Diffusor" ? diffuser : variant;
      mesh.visible = !!(variants & fit) &&
        !((part === "Frontbumper" || part === "Splitter") && lost(4)) &&
        !((part === "Rearbumper" || part === "Diffusor") && lost(6)) &&
        !(part === "Hood" && lost(12));
    }
  }
  function paint(style: CoastStyle, tint: WindowTone) {
    const hex = (s?: string) => s && /^#[0-9a-f]{6}$/i.test(s) ? s : undefined;
    const body = hex(style.body), trunkColor = hex(style.trunkColor) ?? body;
    const skin = veyriteSkin(style);
    const colors = { body, hoodColor: hex(style.hoodColor) ?? body, trunkColor,
      spoilerColor: hex(style.spoilerColor) ?? trunkColor };
    for (const {source, material: m, slot} of materials.values()) {
      if (m.name === "Body") {
        const color = colors[slot];
        const inherits = slot === "body" || (slot !== "spoilerColor" && !hex(style[slot]));
        setVeyrite(m, inherits ? skin : undefined);
        if (color) m.color.set(color); else m.color.copy(source.color);
        m.metalness = MathUtils.clamp(style.metallic ?? .42, 0, 1);
        m.roughness = style.finish === "matte" ? .74 : style.finish === "satin" ? .48 :
          style.finish === "high-gloss" ? .13 : source.roughness;
      } else if (m.name === "Rim") {
        if (hex(style.rimColor)) m.color.set(style.rimColor!); else m.color.copy(source.color);
      } else if (m.name === "Window") {
        const tone = WINDOW_TONES[tint];
        m.color.set(tone.color);
        m.opacity = tone.opacity;
        m.transparent = true;
        m.depthWrite = false;
      }
    }
  }
  return { root, wheels, radius, doors, hood, trunk, choose, paint,
    setLights(on:boolean) { lights?.setLights(on); },
    dispose() { lights?.dispose(); flaps?.dispose(); for (const {material} of materials.values()) material.dispose(); } };
}

/** Share the same physical hinge mapping across the garage, world and delivery check. */
export function followCoastDoors(doors: ReturnType<typeof assembleCoast>["doors"], stock: Object3D,
  hinges?: readonly { part: string; pivot: Object3D }[]) {
  for (const d of doors) {
    const hinge = hinges?.find(h => (h.part === "door-left" || h.part === "door-right") &&
      Math.sign(h.pivot.position.x) === d.side);
    const pivot = hinge?.pivot ?? stock.getObjectByName(d.side > 0 ? "brz-door-left" : "brz-door-right");
    d.move(pivot?.rotation.y ?? 0);
  }
}

export function coastDriverView(camera: string, local: boolean, walking: boolean, selecting: boolean) {
  return local && !walking && !selecting && camera === "FIRST_PERSON";
}
