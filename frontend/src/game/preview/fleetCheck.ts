import { miataFamilyTile } from "./miataPortrait.ts";
import { auditReviewLamps } from "../../vehicles/tools/reviewLamps.ts";
import { bajaDetail, isTrophyTruck, trophyFit } from "../../vehicles/tacomaBaja.ts";
import { checkTruenoCabin } from "./checkTruenoCabin.ts";
import { Group, Mesh, Box3, MeshStandardMaterial, Vector3 } from "three";
import { applyTrialPaint, finishes } from "../../vehicles/cosmetics/trialFinish.ts";
import { normalizedWheels } from "../../vehicles/tools/normalizedWheels.ts";
import { splitRoadWheels } from "../../vehicles/tools/packedRoadWheels.ts";
import { prepareTrialSurfaces } from "../../vehicles/tools/trialSurfaces.ts";
import { roadMetadata, singleCabFordId, platinumId, stockTrxId, coloradoId, centennialId, raptorCrewId, lightbodyId, tacticalId, usesPickupProfile, workshopMetadata, workshopPortraits, type StagingTestVehicle } from "../../vehicles/stagingTestVehicles.ts";
import { bayFrame, trialDisplayScale } from "./workshopFraming.ts";
import { DEFAULT_WINDOW_TONE, WINDOW_TONES } from "./windowTones.ts";
import centers from "./roadCenters.json" with {type:"json"};

// Check the resulting draws on a decoded model. A changed export can
// safely decline an edit in the garage, but must surface here for review.
function checkPickupTrim(root: Group, sparePair: boolean) {
  let letters=0, panel=0, centers=0, gate=0;
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
    const name=mesh.material.name, g=mesh.geometry;
    const count=g.getAttribute("position")?.count, indices=g.index?.count;
    if (name==="Red Detail" && count===414 && indices===1104 &&
        g.drawRange.start===852 && g.drawRange.count===252) centers++;
    if (!mesh.visible && (name==="Plastic_Black_R0.6_" && count===1414 && indices===5412 ||
        name==="Metal_Chrome_R0.0_" && count===5312 && indices===30600)) letters++;
    if (mesh.visible && name==="Matte_DarkBlack" && count===258 && indices===870) panel++;
    if (mesh.visible && count===2741 && indices===2328) gate++;
  });
  if (letters!==2 || !panel) throw Error("Pickup grille mismatch");
  if (centers!==(sparePair?6:4)) throw Error("Pickup hub trim mismatch");
  if (gate!==1) throw Error("Pickup tailgate mismatch");
}

// A neutral profile owns no cell. Keep rejecting missing slots on atlas
// trucks and check duplicates within each sheet, even during a mixed run.
export function reserveFleetPortrait(id:string, slots:Set<string>) {
  const pickup = workshopMetadata.get(id);
  const row = pickup ?? roadMetadata.get(id);
  if (!row) throw Error("Missing model metadata");
  if (usesPickupProfile(id) && pickup?.index === -1) return row;
  // A verified reference keeps its own model and reserves no second
  // physical cell. Still reject repeated Base requests in the same pass.
  const family = miataFamilyTile(id);
  const index = family ?? row.index;
  const slot = family !== undefined ? "family:" + id : (pickup ? "pickup" : "road") + index;
  if (!Number.isInteger(index) || index < 0 || index >= (pickup ? workshopPortraits.length : 42))
    throw Error("Missing portrait slot");
  if (slots.has(slot)) throw Error("Duplicate portrait slot");
  slots.add(slot);
  return row;
}

// Keep the full and lighter driving meshes on the same paint and glass contract.
// Lamps are measured per pair so mismatched tiers cannot pass independently.
const pickupSurfaces = new Map([
  [platinumId, { glass: 1, paint: ["F450_Body", "Tailgate_Shell"], lamps: [[120, 410]] }],
  [stockTrxId, { glass: 1, paint: ["TRX_Body", "TRX_Hood", "TRX_Tailgate"], lamps: [[359, 1721], [137, 379]] }],
  ["review-valley-32", { glass: 1, paint: ["Valley_Paint"], lamps: [[100, 114]] }],
  ["review-vito-ambulance", { glass: 2, paint: ["Body_Body"], lamps: [[304, 618]] }],
  ["review-shvan-92", { glass: 4, paint: ["Body", "Hood", "Ambulance_Stuff"], lamps: [[32, 152]] }],
  ["review-s730-2016", { glass: 1, paint: ["Body_carpaint", "Body_upperPanel", "SideDeflectors_carpaint", "RoofDeflector_carpaint"], lamps: [[166, 2352]] }],
  [tacticalId, { glass: 5, paint: ["Armor_Body", "Armor_Door_FL", "Armor_Door_FR", "Armor_Door_RL", "Armor_Door_RR"], lamps: [[8, 14]] }],
  [lightbodyId, { glass: 3, paint: ["LB85_Hood_Lightbody_Paint", "LB85_Tailgate_Lightbody_Paint",
    "LB85_Door_Left_Lightbody_Paint", "LB85_Door_Right_Lightbody_Paint", "LB85_Bumper_Lightbody_Paint",
    "LB85_Cab_Lightbody_Paint"], lamps: [[22, 24]] }],
  [coloradoId, { glass: 3, paint: ["Colorado_Body", "Tail_Paint", "Hood_Paint", "Left_Paint", "Right_Paint"], lamps: [[458, 614]] }],
  [centennialId, { glass: 1, paint: ["CEN_Body", "CEN_DoorLeft", "CEN_DoorRight"], lamps: [[232, 412]] }],
  [raptorCrewId, { glass: 1, paint: ["F150_Body"], lamps: [[222, 144]] }],
]);

// Destructive rigging check. Call only on a freshly loaded diagnostic model.
export function checkRoadModel(root:Group, vehicle:StagingTestVehicle) {
  const pickup=workshopMetadata.get(vehicle.id);
  const row=pickup ?? roadMetadata.get(vehicle.id);
  if (!row) throw Error("Missing model metadata");
  const ford = row.id === singleCabFordId;
  const surfaces = pickupSurfaces.get(row.id);
  const trophy=isTrophyTruck(vehicle.id,root);
  if (bajaDetail(vehicle) && !trophy) throw Error("Missing No. 27 hierarchy");
  const center=pickup && !usesPickupProfile(row.id) ? [0, pickup.dimensions[1]/2 - .001386, pickup.id === "review-tacoma-baja-sprint" ? .081209 : .015221]
    : trophy ? trophyFit.center : (centers as Record<string,number[]>)[row.sha256];
  const bounds=new Box3().setFromObject(root,true);
  const size=bounds.getSize(new Vector3());
  if (!center || size.distanceTo(new Vector3().fromArray(trophy ? trophyFit.dimensions : row.dimensions))>.003 ||
      bounds.getCenter(new Vector3()).distanceTo(new Vector3().fromArray(center))>.003)
    throw Error("Model dimensions differ from catalog");
  const span=Math.hypot(size.x,size.z);
  const scale=trialDisplayScale(span,size.y);
  if (!(scale>0 && span*scale<=bayFrame.radius*2+.001 && size.y*scale<=bayFrame.halfHeight*2+.001))
    throw Error("Outside platform");
  const steering=new Group();
  let wheels=splitRoadWheels(root,row.id,steering);
  if(!wheels.length)wheels=normalizedWheels(root,vehicle,steering);
  root.add(steering);
  if(wheels.length!==(row.kind==="Motorcycle"?2:4) || !wheels.every(w=>w.definition.center.every(Number.isFinite)))
    throw Error("Incomplete wheel rig");
  if (trophy && ["SPARE_L","SPARE_R"].some(name=>!root.getObjectByName(name)?.children.length || steering.getObjectByName(name)))
    throw Error("No. 27 spare tire placement");
  const release=prepareTrialSurfaces(row.id,root);
  try {
    if (ford) {
      const grille = root.getObjectByName("Street grille");
      if (!(grille instanceof Mesh) || !grille.visible || grille.parent?.name !== "F150_Graphite")
        throw Error("F-150 grille mismatch");
    } else if (pickup && !surfaces || trophy || row.id==="review-tacoma-trd-pro-2024") {
      checkPickupTrim(root,trophy || row.id==="review-tacoma-baja-sprint");
    }
    const cab = ford || row.id === "review-tacoma-single-cab";
    const optics = cab || surfaces ? auditReviewLamps(row.id,root) : null;
    if (cab && (!optics?.ok || optics.headlights !== (ford ? 222 : 2488) || optics.brakes !== (ford ? 144 : 1608)))
      throw Error("Single-cab headlight or brake lens mismatch");
    if (surfaces && (!optics?.ok || !surfaces.lamps.some(([head, brake]) =>
      optics.headlights === head && optics.brakes === brake)))
      throw Error("Pickup headlight or brake lens mismatch");
    if (row.id==="review-granvia-hybrid") {
      const grille=root.getObjectByName("BODY_84");
      if (!(grille instanceof Mesh) || !grille.visible || grille.material.name!=="Granvia grille insert" ||
          grille.material.transparent || ["BODY_42","HBX_40"].some(name=>root.getObjectByName(name)?.visible!==false))
        throw Error("Granvia grille or hatch mismatch");
    }
    checkTruenoCabin(root,row.id);
    const original=new Map<Mesh,Mesh["material"]>();
    let windows=0, opticalCovers=0, flake=0, roof=0, plainCenters=0;
    root.traverse(mesh=>{
      if(!(mesh instanceof Mesh))return;
      original.set(mesh,mesh.material);
      if (row.id==="review-gr-supra-a91-cf" && mesh.visible && mesh.material instanceof MeshStandardMaterial &&
          mesh.material.customProgramCacheKey().endsWith("|a91-cap-disc-v2")) plainCenters++;
      for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        if(row.id==="review-model-3-standard-source" && m.name==="AL_MATERIAL_00010"){
          if(!m.transparent || m.depthWrite || m.userData.cabinWindow)throw Error("Optical cover mismatch");
          opticalCovers++;
        }
        if (trophy && m.userData.opaqueRoof && !m.transparent && m.depthWrite && !m.transmission) roof++;
        if (trophy && m instanceof MeshStandardMaterial && m.name==="Midnight blue | TRD metallic" &&
            m.normalMap && m.roughnessMap && m.metalnessMap && mesh.geometry.hasAttribute("uv")) flake++;
        if (!m.userData.cabinWindow)continue;
        if (!m.transparent || m.depthWrite || m.opacity!==WINDOW_TONES[DEFAULT_WINDOW_TONE].opacity)throw Error("Tint mismatch");
        windows++;
      }
    });
    if(trophy){
      if(windows!==5 || roof!==1)throw Error("No. 27 glazing mismatch");
      if(flake!==15)throw Error("No. 27 paint maps missing");
      const lamps=auditReviewLamps(row.id,root);
      if(!lamps?.ok || lamps.headlights!==2488 || lamps.brakes!==1048)throw Error("No. 27 lamp mismatch");
    }
    if ((cab || surfaces) && windows !== (surfaces?.glass ?? (ford ? 1 : 5))) throw Error("Pickup glazing mismatch");
    if(!windows && row.kind!=="Motorcycle" && row.id!=="review-tacoma-baja")throw Error("Missing glazing");
    if(row.id==="review-gr-supra-a91-cf" && plainCenters!==4)throw Error("A91 wheel center mismatch");
    if(row.id==="review-model-3-standard-source" && opticalCovers!==4)throw Error("Missing optical covers");
    let paintedParts=0;
    for(const finish of Object.keys(finishes) as (keyof typeof finishes)[]){
      const reset=applyTrialPaint(root,row.id,{color:"#dd1100",finish});
      try {
        const changed=[...original].filter(([m,v])=>m.material!==v);
        if(!changed.length)throw Error("No paintable panels");
        paintedParts=changed.length;
        if (ford) {
          if (changed.length !== 1 || changed[0][0].name !== "F150_Body") throw Error("F-150 paint coverage");
        } else if (surfaces) {
          const expected = surfaces.paint;
          if (changed.length !== expected.length || !expected.every(name => changed.some(([m])=>m.name === name)))
            throw Error("Pickup paint group mismatch");
        } else if ((pickup || trophy) && changed.length!==15) throw Error("Pickup paint coverage");
        if(row.id==="review-wrx-sti-spec-c" && changed.length!==13)throw Error("Spec C paint coverage");
        if(row.id==="review-model-3-standard-source" && (changed.length!==9 ||
          changed.some(([m])=>Array.isArray(m.material) || m.material.vertexColors)))throw Error("Model 3 shell coverage");
      } finally { reset(); }
      if([...original].some(([m,v])=>m.material!==v))throw Error("Paint restore failed");
    }
    return {wheels:wheels.length,windows,paintedParts,finishes:Object.keys(finishes).length, trophy, ...(optics && {optics})};
  } finally { release(); }
}
