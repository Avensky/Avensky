import { assetAvailable, assetReleaseId, stagingAssetsEnabled } from "../../assets/runtimeAssets.ts";
import truckPreviews from "../../../scripts/staging-truck-previews.json" with { type: "json" };
import { roadMetadata, stagingTestVehicle, workshopPortraits } from "../../vehicles/stagingTestVehicles.ts";
import { fleetFamilyLabel } from "../../vehicles/fleetFamilies.ts";

// The original private sheets are static. Match these cells to the model
// revisions reviewed with them. A rebuilt car needs a new sheet or a clean
// capture of its own. Later renamed builds already bypass the road sheet.
const sheetModels: Record<string, string> = {
  "review-bmw-m3-e46-m2-motoring": "20749d9f7d42f3fcbc54e43a28cc7a22dc25ad30aaecccc735ba1e75a0fe0e63",
  "review-supra-jza80-varis": "46891c078febf51fa3be7db533edfb767b92137022ccb09c7ce37f6c0715f7ef",
  "review-gr86-zn8-pandem-v1": "ed0bcb759220a0fb1d2ddaa835543ec6eb39d3bc36efe0a125836868292888f0",
  "review-gr-supra-a91-cf": "f6e7dceff1d86faf35cd095466975d5f7624bf77355c087d5b8c7b87a5897bda",
  "review-gr86-zn8-xeno-rz": "1d93fb0362bb65847ad5d684e22887d378e16217210c4a923ad7daa1305ee75a",
  "review-gr86-zn8-xeno-wide": "eb708668ef620c9c99742653932f31ad83d811c027c51cc159f02d92fbe69f12",
  "review-w09-wrecker": "7c9b319c9df924c97ad0de7561cb9fb2aa800fdfffe90b187a41993bbe1773e9",
  "review-w09-trx-recovery": "90b223a6022d9617db3c3feb5a48c3cd8559f461f7fda591fe2c562a0216f274"
};
// The two W09 previews have pictures without regional driving profiles.
const trucks=new Map(truckPreviews.map(row=>[row.id,row]));
const failedSheets = new Set<string>();
const model = (id:string) => roadMetadata.get(id) ?? trucks.get(id);

export function portraitRevision(id:string) {
  const revision=model(id)?.sha256 ?? stagingTestVehicle(id)?.url;
  return JSON.stringify([id, revision, assetReleaseId]);
}

export function sheetMatches(id:string) {
  const pin=sheetModels[id];
  return !pin || pin===model(id)?.sha256;
}

export function markSheetFailure(id:string) {
  failedSheets.add(portraitRevision(id));
}

// No thumbnail-triggered model loads. Use only the actual installed model
// on its first preparation, before player equipment, tint, plates or paint.
export function needsFamilyPhoto(id:string, url:string) {
  const road=roadMetadata.get(id);
  const row=model(id);
  if (!row || row.url!==url || !fleetFamilyLabel(id)) return false;
  if (road?.make==="Avensky") return true;
  if (!sheetModels[id]) return false;
  const atlas=road ? "/textures/vehicles/normalized-portraits.webp" : "/textures/vehicles/workshop-trucks.webp";
  const slot=road?.index ?? workshopPortraits.indexOf(id);
  return slot<0 || !sheetMatches(id) || !stagingAssetsEnabled || !assetAvailable(atlas) ||
    failedSheets.has(portraitRevision(id));
}
