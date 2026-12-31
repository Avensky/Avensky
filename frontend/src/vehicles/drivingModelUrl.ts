import pickupDistance from "../../scripts/staging-pickup-distance.json" with {type:"json"};
import miataBase from "../../scripts/staging-miata-base.json" with {type:"json"};
import { bajaDetail } from "./tacomaBaja.ts";
import packed from "../../scripts/staging-fleet-geometry.json" with { type: "json" };
import road from "../../scripts/staging-fleet-road.json" with { type: "json" };
import detail from "../../scripts/staging-fleet-detail.json" with { type: "json" };
import approved from "../../scripts/staging-fleet-driving.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { roadMetadata, raptorCrewId, stockTrxId, workshopMetadata, type StagingTestVehicle } from "./stagingTestVehicles.ts";

const source = "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb";
const driving = "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb";

// Only reviewed pairs may opt in. A new registry row or a changed source must
// never switch a vehicle just because its basename matches a released file.
const reviewed = [
  { slug: "miata-mx5-base", packed: true,
    sourceSize: 42611232, sourceSha: "cfa215fa1f557e0d5a335afac52eb9f93e558d27bad60e3b01fc03eefb55d825",
    driveSize: 27829012, driveSha: "356d4eb9c68aa30dcbeec1c9d9ab9ddf7b5e06110f10deb45dcde652594d2b42" },
  { slug: "miata-mx5-mx5", packed: true,
    sourceSize: 42611340, sourceSha: "1f44d46be81b18078d6a8a3aac365be89c497e705ae4c988bef6ab33400ceb22",
    driveSize: 27829120, driveSha: "b07899b24c1fa80741006e02c1b019df82513ac30abb082f9bc1c61482dea6dd" },
  { slug: "model-3-realistic-graphics", packed: true,
    sourceSize: 22854732, sourceSha: "ef3ae199a8ee2468f0fd45299c5f1452c217b9573f6ae4574b75abb63dc20461",
    driveSize: 17920504, driveSha: "67f87458b8e540e15152a0492d2aefe6f4dbba7c688835a92921889e35e33600" },
  { slug: "model-3-standard-source", packed: true,
    sourceSize: 15382124, sourceSha: "cdf65b2f993d67bfa09c6f299aebfdc82d5e638a51c81184260fafe58a2775ef",
    driveSize: 11677576, driveSha: "b8dddd6bec624446714911a54d12e857dde3ad91a50b98772811edebc6634551" },
  { slug: "tacoma-trd-pro-2024", packed: true,
    sourceSize: 16034672, sourceSha: "04e7929d2bc63f0a4b6d84ef77a98decaa1214cc3c786e00d079b522d24fb6db",
    driveSize: 13762736, driveSha: "142bda459bac09a5640aaa2d9f9949d6136fb8a3d46740522a4e104c3248717b" },
  { slug: "sprinter-2006",
    sourceSize: 37398900, sourceSha: "294312cde319bd0895c4ed7a19ad6b100959f1511328fb160fc3ce5a7b0a0381",
    driveSize: 11119012, driveSha: "58e9b1e0c9d3c4d062c4be60dc558984db485c582f190b1b990289a18e9601bb" },
  { slug: "camry-xv70-hybrid",
    sourceSize: 60849664, sourceSha: "f23c0c171ba7cee95b49efec9ed2a274195c0d2fabedaa9d8d1180aa76868690",
    driveSize: 47179664, driveSha: "39159d377d5df12493af2b49f110a80233adaf38b8b5f9855ff66deefad02283" },
  { slug: "land-cruiser-lc300-vxr",
    sourceSize: 55356832, sourceSha: "6cc5dba76283c6790a46a66b221e2b304a3553a1724ef9f97883a37cadbf5891",
    driveSize: 49778228, driveSha: "884cdef2778bb4dda03cfd5d7a5615e0983dc84759d00da21d7df58b2dcd1eb5" },
  { slug: "fortuner-sigma4",
    sourceSize: 55069708, sourceSha: "0091825e35c28b9b1254774ae5475f7048821fa10c8abcbf66557e65460b460d",
    driveSize: 53066576, driveSha: "27e656555f1993dbd114507a94ba7c86e351ce296bae53840bde9a0ffa1771ae" },
  { slug: "kawasaki-ninja-zx-6r",
    sourceSize: 20529236, sourceSha: "1443076ce24b71edef4bec8f0255c1706e106c747b1129b52a647909b5f8d09b",
    driveSize: 12572380, driveSha: "903657da84b3acab616ac965e2af8c8172031d4afbc827659fed9b6a9d9b3b2b" },
  { slug: "corvette-stingray-harlows",
    sourceSize: 23370256, sourceSha: "aa47571eee0a2c330d7a6f0a39c01afda7b72f6b7b743a7575110259ab2b0500",
    driveSize: 17618792, driveSha: "b47183b646accf965636932300077411c95c165bf7a12f3322f767c5dbf3c438" },
  { slug: "trueno-ae86-project-d",
    sourceSize: 5160616, sourceSha: "6191489bb5e66be108f93188946191ba860b5eb6b8b9d02d691ed0f18fd3ca6d",
    driveSize: 4819904, driveSha: "bc078d8f3495fbfd1da7d5ddca5f9d1fa2a83fc2943c7dfcf5ab78a5cfdb1fb0" },
  { slug: "bmw-m3-e46-m2-motoring", selective: true,
    sourceSize: 6155532, sourceSha: "20749d9f7d42f3fcbc54e43a28cc7a22dc25ad30aaecccc735ba1e75a0fe0e63",
    driveSize: 6059280, driveSha: "f17b856aed9ddf02711214f9395ff6688d80a854f3b1f9f8ec37c2a7b37d3efc" },
  { slug: "wrx-sti-spec-c", selective: true,
    sourceSize: 5997348, sourceSha: "0665cb0cff3286f0835cefffe589f5983cbff17dca4f528194f8df01c5d601a4",
    driveSize: 5186760, driveSha: "6b7209bde3a91700de91e62852f9591e1aca89e04b93338e903db07b199ac010" },
  { slug: "civic-ek9-spoon", selective: true,
    sourceSize: 21419368, sourceSha: "54af7aef858b1c3973af6355285b55ff6298b5edefc20b7cbab5fe2ef7f7cfb0",
    driveSize: 20005248, driveSha: "5f6af772b2248ff6f9feb4e036b7daadbe885d8df9e65d5ce8ae99cb04d54ef4" },
  { slug: "wrangler-rubicon-4xe-2024", selective: true,
    sourceSize: 40471140, sourceSha: "01bd9097c285407b7148b74194d3dc0fbad73d82d6c9b5620dba68f3a7c285d2",
    driveSize: 38295392, driveSha: "938ba047a96e8e728a0b82095e6b6f0d14b81e56c346f5d2fffd9dc2b69c66af" },
  { slug: "wrangler-sport-s-1941-2025", selective: true,
    sourceSize: 36774948, sourceSha: "574a0c91fbd99046fb30040cc6e58ce77aada2fd084dc8316bc8cfcb0caf0ace",
    driveSize: 34903052, driveSha: "acf664e4480af2f11847e6183f7d79018eaea0155afa08eebe6c8e579fcf01f9" },
];

const pickupPairs = new Map([
  [stockTrxId, {
    slug: "ram-1500-trx",
    sourceSize: 7450516, sourceSha: "4e192a510fdb50c0160d315cb7e488955ceafa7e0c1b2beac09b99843ce0be8f",
    driveSize: 3924992, driveSha: "eaba2acafc4a4fa481ca8e41c80bfadbfee28205a2b0645c4786f8249a81d459",
  }],
  [raptorCrewId, {
    slug: "f150-raptor-crew",
    sourceSize: 16235080, sourceSha: "1147a416863930689009ac2d6d82da1e8ad7812200c1b19f80182e2561e6c553",
    driveSize: 9230412, driveSha: "ca3adcee1cf90b43746b3c9d91011f70ccf11f5098da4e09a3a919d62ebf71b4",
  }],
]);

// The Baja upgrade also serves inspection. Other derivatives are driving only.
// Admission and local imports keep the registered source and digest.
export function drivingModelUrl(vehicle: Pick<StagingTestVehicle, "id" | "url">) {
  if (!stagingAssetsEnabled || !assetAvailable(vehicle.url)) return vehicle.url;
  const pickup = pickupPairs.get(vehicle.id);
  if (pickup) {
    const near = workshopMetadata.get(vehicle.id);
    const far = pickupDistance.find(row => row.id === vehicle.id);
    return near?.url === vehicle.url && near.url === "/models/staging-detail/trucks/" + pickup.slug + ".glb" &&
      near.sha256 === pickup.sourceSha && near.size === pickup.sourceSize &&
      far?.url === "/models/staging-driving/trucks/" + pickup.slug + "-distance.glb" &&
      far.sha256 === pickup.driveSha && far.size === pickup.driveSize && assetAvailable(far.url) ? far.url : vehicle.url;
  }
  const baja = bajaDetail(vehicle);
  if (baja) return baja.url;
  if (vehicle.id === "review-kawasaki-ninja-cyberpunk" && vehicle.url === source)
    return assetAvailable(driving) ? driving : vehicle.url;

  const pair = reviewed.find(item => vehicle.id === "review-" + item.slug);
  if (!pair || vehicle.url !== "/models/staging-evaluation/vehicles/normalized/" + pair.slug + ".glb")
    return vehicle.url;
  const original = roadMetadata.get(vehicle.id);
  if (original?.url !== vehicle.url || original.sha256 !== pair.sourceSha || original.size !== pair.sourceSize)
    return vehicle.url;
  const suffix = pair.packed ? "-packed.glb" : pair.selective ? "-1k.glb" : "-2k.glb";
  const url = "/models/staging-driving/" + pair.slug + suffix;
  const candidate = pair.slug === "miata-mx5-base" ? miataBase.find(row => row.url === url) : pair.packed ? packed.find(row => row.url === url) :
    pair.selective ? road.find(row => row.url === url) :
    approved.find(row => row.url === url) ?? detail.find(row => row.url === url);
  return candidate?.sha256 === pair.driveSha && candidate.size === pair.driveSize && assetAvailable(url)
    ? url : vehicle.url;
}
