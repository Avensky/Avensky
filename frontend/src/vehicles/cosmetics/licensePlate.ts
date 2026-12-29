import { discoverPlateMounts, type RegistrationMount } from "./plateDiscovery.ts";
import { type Matrix4, BoxGeometry, CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Object3D } from "three";
import { plateHolders, registrationFace } from "./plateFits.ts";
import { normalizePlate, type PlateStyle } from "./plateStyle.ts";

type Face = ReturnType<typeof plateHolders>[number]["faces"][number];

// Artwork is drawn once per custom registration and shared by both ends.
// All registrations have one physical size and one artwork aspect ratio.
function drawPlate(ctx: CanvasRenderingContext2D, style: Required<PlateStyle>) {
  const { plateText, plateColor, plateInk } = style;
  const height = 256;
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

  // Original split A marks flank the city header, outside the registration.
  for (const x of [148,364]) {
    ctx.beginPath();
    ctx.moveTo(x - 15, 50);
    ctx.lineTo(x - 1, 21);
    ctx.lineTo(x + 3, 29);
    ctx.lineTo(x - 7, 50);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 2, 43);
    ctx.lineTo(x + 5, 32);
    ctx.lineTo(x + 15, 50);
    ctx.lineTo(x + 7, 50);
    ctx.lineTo(x + 4, 43);
    ctx.fill();
  }
  ctx.font = "italic bold 44px Georgia, serif";
  ctx.fillText("Avensky", 256, 53, 168);
  ctx.font = "bold 21px Arial, sans-serif";
  ctx.fillText("S A N   D I E G O", 256, 234);
  for (const x of [108, 404]) {
    for (const y of [31, 225]) {
      ctx.fillStyle = "#252e39";
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c5cbd0";
      ctx.fillRect(x - 5, y - 1, 10, 2);
    }
  }
  const registration = plateText || "AVENSKY";
  const x = 256, y = 188, maxWidth = 456;
  ctx.font = "900 156px Arial, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,.48)";
  ctx.fillText(registration, x, y + 2, maxWidth);
  ctx.fillStyle = "rgba(0,0,0,.36)";
  ctx.fillText(registration, x, y - 2, maxWidth);
  ctx.fillStyle = plateInk;
  ctx.fillText(registration, x, y, maxWidth);
  ctx.restore();
}

function faceGeometry(model: string, face: Face, toHost?: Matrix4) {
  const { x, y, z, width, height, slope, profile } = face;
  const side = Math.sign(z);
  const half = (profile?.length ?? 1) - 1;
  const geometry = new PlaneGeometry(width, height, 2 * half || 1);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const dy = vertices.getY(i);
    const dz = profile?.[Math.abs(i % (2 * half + 1) - half)] ?? 0;
    // The rear faces -Z, so image right is model left.
    vertices.setXYZ(i, (x + side * vertices.getX(i)) / 1000, (y + dy) / 1000, (z + slope * dy + dz) / 1000);
  }
  // Undo the three non-identity export transforms. The resulting face is
  // local to its original holder even under a hinged or zero-scale parent.
  if (model === "brz") geometry.translate(.000153, 0, .039132).rotateY(-Math.PI + .003444);
  if (model === "ae86") geometry.translate(0, .004961, 0);
  if (model === "supra") geometry.rotateX(-Math.PI / 2);
  if (toHost) geometry.applyMatrix4(toHost);
  geometry.computeVertexNormals();
  return geometry;
}

/** Keep all source geometry, UVs and material atlases intact. A mismatched
 * export or reduced-detail LOD receives no partial or floating override. */
export function mountLicensePlate(root: Object3D, model: string, style?: PlateStyle) {
  const holders = plateHolders(model);
  if (!holders.length) return;
  const mounts: RegistrationMount[] = [];
  for (const { mesh, vertices, indices, faces } of holders) {
    const host = root.getObjectByName(mesh);
    if (!(host instanceof Mesh) || host.geometry.attributes.position?.count !== vertices ||
        host.geometry.index?.count !== indices) return;
    for (const face of faces) {
      // The taller CX-30 front plate crosses the projecting lower bumper.
      // Fit its rigid spacer in the holder frame, independent of world pose.
      if (model==="cx30" && face.z>0) {
        const bumper=root.getObjectByName("bottom001");
        if (bumper instanceof Mesh) {
          host.updateWorldMatrix(true,false);
          bumper.updateWorldMatrix(true,false);
          if (!bumper.geometry.boundingBox) bumper.geometry.computeBoundingBox();
          const local=host.matrixWorld.clone().invert().multiply(bumper.matrixWorld);
          const front=bumper.geometry.boundingBox!.clone().applyMatrix4(local).max.z;
          const adapterDepth=Math.max(0, front*1000-face.z);
          mounts.push({host,face:{...face,adapterDepth}});
          continue;
        }
      }
      mounts.push({host,face});
    }
  }
  return installRegistration(mounts, model, style);
}

// Only for full-detail ground trials. A known topology mismatch must not
// silently fall back to an inferred mount.
export function mountTrialPlate(root: Object3D, model: string, style?: PlateStyle) {
  if (plateHolders(model).length) return mountLicensePlate(root,model,style);
  const { mounts } = discoverPlateMounts(root);
  if (mounts.length) return installRegistration(mounts, model, style);
}

function installRegistration(mounts: RegistrationMount[], model: string, style?: PlateStyle) {
  const plate = normalizePlate(style);
  const ctx = globalThis.document?.createElement("canvas").getContext("2d");
  if (!ctx) return;
  drawPlate(ctx, plate);
  const map = new CanvasTexture(ctx.canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const material = new MeshStandardMaterial({
    map, roughness: .43, metalness: .06, alphaTest: .5, emissive: 0xfff1cd, emissiveMap: map, emissiveIntensity: 0,
  });
  // Cover baked lettering as well as separate decals without hiding the
  // bumper or tailgate that may share their texture or draw call.
  const backing = new MeshStandardMaterial({color:0x23272c, roughness:.63, metalness:.26});
  const meshes = mounts.map(({ host, face, toHost }) => {
    const mesh = new Mesh(faceGeometry(model, registrationFace(face), toHost), material);
    mesh.name = face.z < 0 ? "custom-rear-plate" : "custom-front-plate";
    host.add(mesh);
    return mesh;
  });
  const masks = mounts.map(({host, face, toHost}) => {
    const mask = new Mesh(faceGeometry(model, {
      ...face, z: face.z + Math.sign(face.z) * .7,
    }, toHost), backing);
    mask.name = "registration-backing";
    host.add(mask);
    return mask;
  });
  // A rigid adapter supports the plate over a curved or narrower recess.
  const spacers:Mesh[]=[];
  const supports = mounts.map(({host, face, toHost}) => {
    const fit = registrationFace(face);
    const adapter = new Mesh(faceGeometry(model, {
      ...fit, width: fit.width + 4, height: fit.height + 4 / Math.hypot(1, fit.slope),
      z: fit.z - Math.sign(fit.z) * 1.1,
    }, toHost), backing);
    if (face.adapterDepth && face.adapterDepth>0) {
      const depth=fit.z-face.z-1.1;
      const spacer=new Mesh(new BoxGeometry(.28,.09,depth/1000),backing);
      spacer.name="registration-spacer";
      spacer.position.set(face.x/1000,face.y/1000,(face.z+depth/2)/1000);
      host.add(spacer);
      spacers.push(spacer);
    }
    adapter.name = "registration-adapter";
    host.add(adapter);
    return adapter;
  });
  return {
    // Typing and swatch drags keep the same texture, material and meshes.
    // Reset clears the custom layout and keeps donor lettering covered.
    update(style: PlateStyle) {
      drawPlate(ctx, normalizePlate(style));
      map.needsUpdate = true;
      return true;
    },
    setNight(night: boolean) { material.emissiveIntensity = night ? .42 : 0; },
    dispose() {
      for (const mesh of [...meshes, ...masks, ...supports, ...spacers]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      backing.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
