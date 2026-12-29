import approved from "../../scripts/staging-fleet-driving.json" with { type: "json" };
import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { roadMetadata, type StagingTestVehicle } from "./stagingTestVehicles.ts";

const source = "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb";
const driving = "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb";

// Only reviewed pairs may opt in. A new registry row or a changed source must
// never switch a vehicle just because its basename matches a released file.
const reviewed = [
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
];

// The network renderer opts in. Garage inspection, local imports and trial
// admission keep the original URL and its independent source digest.
export function drivingModelUrl(vehicle: Pick<StagingTestVehicle, "id" | "url">) {
  if (!stagingAssetsEnabled || !assetAvailable(vehicle.url)) return vehicle.url;
  if (vehicle.id === "review-kawasaki-ninja-cyberpunk" && vehicle.url === source)
    return assetAvailable(driving) ? driving : vehicle.url;

  const pair = reviewed.find(item => vehicle.id === "review-" + item.slug);
  if (!pair || vehicle.url !== "/models/staging-evaluation/vehicles/normalized/" + pair.slug + ".glb")
    return vehicle.url;
  const original = roadMetadata.get(vehicle.id);
  if (original?.url !== vehicle.url || original.sha256 !== pair.sourceSha || original.size !== pair.sourceSize)
    return vehicle.url;
  const url = "/models/staging-driving/" + pair.slug + "-2k.glb";
  const candidate = approved.find(row => row.url === url);
  return candidate?.sha256 === pair.driveSha && candidate.size === pair.driveSize && assetAvailable(url)
    ? url : vehicle.url;
}
