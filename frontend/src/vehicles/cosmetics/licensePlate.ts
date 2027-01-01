import { AMBULANCE_ID } from "../emergency/emergencyLenses.ts";
import { plateFrame, trialPlateMounts } from "./trialPlateFit.ts";
import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from "three";
import { plateHolders, supportsLicensePlate } from "./plateFits.ts";
import { normalizePlate, STOCK_PLATE, type PlateStyle } from "./plateStyle.ts";

type Face = ReturnType<typeof plateHolders>[number]["faces"][number];

// Artwork is drawn once per custom registration and shared by both ends.
// Keep the wide holders' digits upright instead of stretching a US plate.
function drawPlate(ctx: CanvasRenderingContext2D, style: Required<PlateStyle>, wide: boolean) {
  const { plateText, plateColor, plateInk } = style;
  const height = wide ? 128 : 256;
  if (ctx.canvas.width !== 512) ctx.canvas.width = 512;
  if (ctx.canvas.height !== height) ctx.canvas.height = height;
  ctx.clearRect(0, 0, 512, height);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, height, 16);
  ctx.clip();
  ctx.fillStyle = plateColor;
  ctx.fillRect(0, 0, 512, height);
  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  sheen.addColorStop(0, "rgba(0,0,0,.38)");
  sheen.addColorStop(.05, "rgba(255,255,255,.22)");
  sheen.addColorStop(.48, "rgba(255,255,255,0)");
  sheen.addColorStop(.94, "rgba(0,0,0,.06)");
  sheen.addColorStop(1, "rgba(0,0,0,.36)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, height);
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, height - 16, 10);
  ctx.lineWidth = 3;
  ctx.strokeStyle = plateInk;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = plateInk;
  ctx.font = `bold ${wide ? 16 : 28}px Arial, sans-serif`;
  ctx.fillText("S A N   D I E G O", 256, wide ? 29 : 46);
  for (const x of [45, 467]) for (const y of [23, height - 23]) {
    ctx.fillStyle = "#252e39";
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c5cbd0";
    ctx.fillRect(x - 4, y - 1, 8, 2);
  }
  const registration = plateText || "PLAYER";
  const x = 256, y = wide ? 102 : 193, maxWidth = 446;
  ctx.font = `900 ${wide ? 88 : 156}px Arial, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,.48)";
  ctx.fillText(registration, x, y + 2, maxWidth);
  ctx.fillStyle = "rgba(0,0,0,.36)";
  ctx.fillText(registration, x, y - 2, maxWidth);
  ctx.fillStyle = plateInk;
  ctx.fillText(registration, x, y, maxWidth);
  ctx.restore();
}

function faceGeometry(model: string, face: Face) {
  const { x, y, z, width, height, slope, profile } = face;
  const side = Math.sign(z);
  const half = (profile?.length ?? 1) - 1;
  const geometry = new PlaneGeometry(width, height, 2 * half || 1);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const dx = side * vertices.getX(i), dy = vertices.getY(i);
    const dz = (profile?.[Math.abs(i % (2 * half + 1) - half)] ?? 0) + dx * (face.lateralSlope ?? 0);
    // The rear faces -Z, so image right is model left.
    vertices.setXYZ(i, (x + dx) / 1000, (y + dy) / 1000, (z + slope * dy + dz) / 1000);
  }
  // Undo the three non-identity export transforms. The resulting face is
  // local to its original holder even under a hinged or zero-scale parent.
  if (model === "brz") geometry.translate(.000153, 0, .039132).rotateY(-Math.PI + .003444);
  if (model === "ae86") geometry.translate(0, .004961, 0);
  if (model === "supra") geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

export const patrolUnits = new Map([
  ["enforcer", "748"], ["interceptor", "817"], ["stage-nissan-gt-r-black-edition", "935"],
  ["review-camry-xv70-hybrid", "214"], ["review-fortuner-sigma4", "426"],
]);

function customStyle(model: string, style: PlateStyle) {
  const plate = normalizePlate(style);
  const unit = patrolUnits.get(model);
  if (unit && !plate.plateText) plate.plateText = "SD " + unit;
  if (plate.plateText || plate.plateColor !== STOCK_PLATE.plateColor || plate.plateInk !== STOCK_PLATE.plateInk) return plate;
}

/** The private fitted ambulance carries two conformal, reviewed surfaces.
 * No fallback to arbitrary bumper placement if an export loses either tag. */
function fittedAmbulancePlates(root: Object3D) {
  const sides=new Map<string,Mesh>();
  let invalid=false;
  root.traverse(node=>{
    if(!(node instanceof Mesh) || Array.isArray(node.material))return;
    const name=node.material.name;
    if(!name.startsWith("AvenskyPlayerPlate:"))return;
    const side=name.slice("AvenskyPlayerPlate:".length);
    const {position,uv,normal}=node.geometry.attributes;
    if(!["front","rear"].includes(side)||sides.has(side)||position?.count!==45||
      uv?.count!==45||normal?.count!==45||node.geometry.index?.count!==192){invalid=true;return;}
    sides.set(side,node);
  });
  return !invalid && sides.size===2 ? [...sides.values()] : undefined;
}

/** Keep all source geometry, UVs and material atlases intact. A mismatched
 * export or reduced-detail LOD receives no partial or floating override. */
export function mountLicensePlate(root: Object3D, model: string, style?: PlateStyle,
  trialRoad = false, lighting: "road" | "garage" = "road") {
  const holders = plateHolders(model);
  const ambulance=model===AMBULANCE_ID;
  const tagged=ambulance?fittedAmbulancePlates(root):undefined;
  if (!style || (ambulance ? !tagged : !holders.length && !trialRoad)) return;
  const plate = customStyle(model, style);
  if (!plate) return;
  const mounts: { host: Mesh; face: Face }[] = [];
  for (const { mesh, vertices, indices, faces } of holders) {
    const host = root.getObjectByName(mesh);
    if (!(host instanceof Mesh) || host.geometry.attributes.position?.count !== vertices ||
        host.geometry.index?.count !== indices) return;
    for (const face of faces) mounts.push({ host, face });
  }
  if (!ambulance && !holders.length) mounts.push(...trialPlateMounts(root, model));
  if (!tagged && !mounts.length) return;
  const ctx = globalThis.document?.createElement("canvas").getContext("2d");
  if (!ctx) return;
  const wide = !tagged && mounts[0].face.width > mounts[0].face.height * 3;
  drawPlate(ctx, plate, wide);
  const map = new CanvasTexture(ctx.canvas);
  map.colorSpace = SRGBColorSpace;
  if(tagged)map.flipY=false; // authored glTF UVs, not Three PlaneGeometry UVs
  map.anisotropy = 4;
  // The plate mounts after the garage's vehicle lighting pass. Give the
  // printed texture neutral fill even when the fixture probe is disabled.
  const fill = lighting === "garage" ? .22 : 0;
  const material = new MeshStandardMaterial({
    map, roughness: .43, metalness: .06, alphaTest: .5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: fill,
  });
  material.userData.playerRegistration=true;
  if(tagged)material.userData.ambulanceRegistration=true;
  const bindings=tagged?.map(mesh=>{
    const original=mesh.material;
    mesh.material=material;
    return {mesh,original};
  })??[];
  const meshes = mounts.map(({ host, face }) => {
    const geometry = faceGeometry(model, face);
    if (!supportsLicensePlate(model)) {
      // Trial meshes have non-identity pivots. Exclude the garage turntable
      // and physics parents when unprojecting a neutral-frame fit.
      geometry.applyMatrix4(plateFrame(host, root).invert());
    }
    const mesh = new Mesh(geometry, material);
    mesh.name = face.z < 0 ? "custom-rear-plate" : "custom-front-plate";
    host.add(mesh);
    return mesh;
  });
  return {
    // Typing and swatch drags keep the same texture, material and meshes.
    // Clearing a custom registration restores the issued unit number.
    update(style: PlateStyle) {
      const next = customStyle(model, style);
      if (!next) return false;
      drawPlate(ctx, next, wide);
      map.needsUpdate = true;
      return true;
    },
    setNight(night: boolean) {
      const intensity = night ? .42 : fill;
      if (material.emissiveIntensity === intensity) return;
      material.emissive.setHex(night ? 0xfff1cd : 0xffffff);
      material.emissiveIntensity = intensity;
    },
    dispose() {
      for(const {mesh,original} of bindings)if(mesh.material===material)mesh.material=original;
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      material.dispose();
      map.dispose();
    },
  };
}
