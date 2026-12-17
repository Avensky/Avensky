import { staticVehicleBatchSources } from "../tools/staticVehicleBatches.ts";
import { BufferAttribute, BufferGeometry, Mesh, type Object3D } from "three";
import type { RoadPartKey } from "./roadParts.ts";

export type RoadPilot = "brz" | "camaro" | "ae86";
type MeshFit = readonly [name: string, vertices: number, indices: number];
type Bindings = Partial<Record<RoadPartKey, Mesh[]>>;

// Bind individual skins, trim and lamps. Never promote a group, empty export
// marker, interior mirror, crash beam, fender or door to a removable part.
const fits: Record<"brz" | "camaro", Record<RoadPartKey, MeshFit[]>> = {
  brz: {
    leftDoor: [
      ["Mesh138_black1_0",66,66], ["Mesh139_black1_0",8082,8106], ["Mesh140_black1_0",202,204],
      ["Mesh140_body_0",1354,1356], ["Mesh141_body_0",570,582], ["Mesh148_black1_0",306,330],
      ["Mesh149_black1_0",482,486], ["Mesh149_body_0",1120,1122],
      ["WINDOW_FRONT_LEFT",15,15], ["WINDOW_FRONT_LEFT_TINT",3,3],
      ["WINDOW_LEFT",184,186], ["WINDOW_LEFT_TINT",96,96],
    ],
    rightDoor: [
      ["Mesh150_black1_0",66,66], ["Mesh152_black1_0",78,78], ["Mesh153_black1_0",484,486],
      ["Mesh153_body_0",1120,1122], ["Mesh155_black1_0",200,204], ["Mesh155_body_0",1354,1356],
      ["Mesh156_body_0",754,768], ["Mesh161_black1_0",302,324], ["Mesh162_black1_0",6751,6783],
      ["WINDOW_FRONT_RIGHT",15,15], ["WINDOW_FRONT_RIGHT_TINT",3,3],
      ["WINDOW_RIGHT",184,186], ["WINDOW_RIGHT_TINT",96,96],
    ],
    hood: [["HOOD",10056,10062], ["HOOD_FRAME",2469,2517],
      ["HOOD_VENT",146,402], ["HOOD_VENT_FRAME",856,876]],
    left: [["Mesh142_black1_0",1290,1290], ["Mesh142_mirror_0",42,42], ["Mesh143_body_0",258,258]],
    right: [["Mesh154_black1_0",1290,1290], ["Mesh154_mirror_0",42,42], ["Mesh151_body_0",258,258]],
    front: [
      ["Mesh191_body_0",10627,10779], ["Mesh189_black1_0",731,777],
      ["Mesh189_black1_1_0",111,129], ["Mesh190_c201_0",74,276],
      ["Mesh192_black1_0",808,906], ["Mesh193_black1_0",804,906],
    ],
    rear: [
      ["BUMPER_REAR",3576,3612], ["Mesh175_black1_0",5728,5772],
      ["Mesh176_led_0",192,192], ["Mesh177_led_0",192,192],
      ["Mesh178_led_0",192,192], ["Mesh179_led_0",192,192],
      ["Mesh180__Color_C02_2_0",236,252], ["Mesh180_fl1_0",30,30], ["Mesh181_Color_B02_0",192,210],
    ],
  },
  camaro: {
    leftDoor: [
      ["DOOR_LEFT",682,2172], ["DOOR_LEFT_2",93,189], ["DOOR_LEFT_3",72,150],
      ["DOOR_LEFT_4",392,1410], ["DOOR_LEFT_5",44,108], ["DOOR_LEFT_6",583,1611],
      ["DOOR_LEFT_7",528,1308], ["DOOR_LEFT_LED",80,186], ["LEFT_WINDOW",22,48],
    ],
    rightDoor: [
      ["DOOR_RIGHT",694,2172], ["DOOR_RIGHT_2",89,189], ["DOOR_RIGHT_3",70,150],
      ["DOOR_RIGHT_4",396,1410], ["DOOR_RIGHT_5",44,108], ["DOOR_RIGHT_6",590,1611],
      ["DOOR_RIGHT_7",510,1308], ["DOOR_RIGHT_LED",80,186], ["RIGHT_WINDOWS",22,48],
    ],
    hood: [["HOOD",496,1314], ["HOOD_2",674,2292], ["HOOD_3",676,1770], ["HOOD_VENT",22,48]],
    left: [["MIRROR_LEFT",344,1182], ["MIRROR_LEFT_2",57,177],
      ["MIRROR_LEFT_3",13,27], ["MIRROR_LEFT_GLASS",144,726]],
    right: [["MIRROR_RIGHT",344,1182], ["MIRROR_RIGHT_2",57,177],
      ["MIRROR_RIGHT_3",13,27], ["MIRROR_RIGHT_GLASS",50,210]],
    front: [["FRONT_BUMPER",1816,6114], ["FRONT_BUMPER_2",3461,8181],
      ["GRILL",119,240], ["GRILL_2",241,675]],
    rear: [["REARBUMPER",148,408], ["REARBUMPER_2",1181,3672], ["REARBUMPER_badges",4,6],
      ["REARBUMPER_lights",184,444], ["REARBUMPER_LIP",1188,3378]],
  },
};

// The AE86 shares material primitives across panels. Connected islands were
// measured on its full export. Ranges are half-open triangle IDs, including
// the closing triangles at the end of each buffer. Verify index order before
// splitting. The lamp lenses here are the two low front indicators only.
type Slice = readonly [part: RoadPartKey, start: number, end: number];
const ae86: readonly [MeshFit, number, Slice[]][] = [
  [["Plane012_5",45499,231324],1306477814, [
    ["right",0,2771], ["left",2771,5542], ["rear",6246,10017],
    ["rightDoor",29841,32959], ["rightDoor",34093,40159],
    ["leftDoor",40159,43277], ["leftDoor",44411,50477],
    ["rightDoor",55331,56417], ["leftDoor",56417,57503],
    ["front",64488,76015], ["front",77039,77054],
    ["leftDoor",77057,77059], ["rightDoor",77059,77061],
    ["leftDoor",77063,77067], ["leftDoor",77069,77071],
    ["rightDoor",77071,77075], ["rightDoor",77077,77079],
    ["rear",77103,77104], ["left",77104,77106], ["right",77106,77108],
  ]],
  [["Plane012",19888,89664],2333666773, [["rightDoor",21249,22045], ["rightDoor",29835,29837]]],
  [["Plane012_4",7503,40782],1136020384, [
    ["rightDoor",7184,7931], ["leftDoor",7931,8678], ["leftDoor",13587,13589], ["rightDoor",13589,13591],
  ]],
  [["Glass",7637,38790],4275264744, [
    ["rightDoor",2934,4660], ["leftDoor",6902,8628], ["leftDoor",12920,12922], ["rightDoor",12924,12926],
  ]],
  [["Cube002_1",10927,58776],2256929654, [
    ["rightDoor",5777,9488], ["leftDoor",10319,14030], ["leftDoor",19582,19583], ["rightDoor",19584,19585],
  ]],
  [["Cube002_2",62794,307170],3770412263, [
    ["rightDoor",44164,46069], ["leftDoor",46069,47974],
    ["rightDoor",47974,50161], ["leftDoor",50161,52348],
    ["rightDoor",57935,59139], ["leftDoor",59139,60343],
    ["leftDoor",102309,102311], ["rightDoor",102311,102313], ["leftDoor",102318,102323],
    ["rightDoor",102323,102328], ["leftDoor",102328,102331], ["rightDoor",102331,102334],
  ]],
  [["Cube002_3",45180,214224],3506552602, [
    ["rightDoor",14878,16026], ["leftDoor",16026,17174],
    ["rightDoor",49875,50354], ["leftDoor",50354,50833],
    ["leftDoor",71327,71328], ["rightDoor",71328,71329],
  ]],
  [["Mirrors",734,1512],1332947753, [["right",0,252], ["left",252,504]]],
  [["Plane012_3",16176,88128],2524010726, [
    ["rear",0,1338], ["front",1338,1910],
    ["rightDoor",10259,13906], ["leftDoor",13906,17448], ["hood",23355,26440],
    ["hood",29356,29357], ["leftDoor",29361,29365], ["rightDoor",29365,29368],
    ["front",29373,29375], ["rear",29375,29376],
  ]],
  [["LightLenses",8493,47040],1666273419, [
    ["front",0,1342], ["front",7832,9174], ["front",15670,15672], ["front",15678,15680],
  ]],
  [["Plane012_2",9000,25764],1257249654, [
    ["front",3448,4503], ["front",6580,7635], ["front",8575,8576], ["front",8577,8578],
  ]],
  [["Plane012_6",353,501],1678100192, [["front",0,167]]],
];

// Keep only the BRZ cockpit's door controls and camera anchors individually
// addressable. All remaining compatible parts stay in their normal batches
// until a first impact borrows the measured indices.
export function roadPartNames(model: string) {
  if (model === "ae86") return ae86.map(([[name]]) => name);
  if (model === "brz") return ["Mesh139_black1_0", "Mesh162_black1_0",
    "Mesh140_body_0", "Mesh155_body_0", "Mesh143_body_0", "Mesh151_body_0"];
  return [];
}

function matches(mesh: Mesh, spec: MeshFit) {
  return mesh.type === "Mesh" && mesh.geometry.attributes.position?.count === spec[1] &&
    mesh.geometry.index?.count === spec[2];
}

function identified(root: Object3D, spec: MeshFit) {
  const mesh = root.getObjectByName(spec[0]);
  if (mesh instanceof Mesh && mesh.parent && matches(mesh, spec)) return mesh;
}

function indexFingerprint(geometry: BufferGeometry) {
  let hash = 2166136261;
  const values = geometry.index!.array;
  for (let i = 0; i < values.length; ++i) hash = Math.imul(hash ^ values[i], 16777619);
  return hash >>> 0;
}

// Leave the original in place for the panel, wrap, lamp and plate owners.
// The visible subsets borrow its attributes and finish. Only their indices
// belong to this instance. No vertex, UV or material buffers are rewritten.
function sliceMesh(source: Mesh, cuts: Slice[], bindings: Bindings) {
  const index = source.geometry.index!.array;
  const ranges = new Map<RoadPartKey | "fixed", [number, number][]>();
  function add(key: RoadPartKey | "fixed", start: number, end: number) {
    if (start >= end) return;
    const sections = ranges.get(key) ?? [];
    sections.push([start * 3, end * 3]);
    ranges.set(key, sections);
  }
  let cursor = 0;
  for (const [key, start, end] of cuts) {
    add("fixed", cursor, start);
    add(key, start, end);
    cursor = end;
  }
  add("fixed", cursor, index.length / 3);
  const visible = source.visible;
  source.visible = false;
  const views = [...ranges].map(([key, sections]) => {
    const selected = index.slice(0, sections.reduce((n, [a,b]) => n+b-a, 0));
    let offset = 0;
    for (const [a,b] of sections) {
      selected.set(index.subarray(a,b), offset);
      offset += b-a;
    }
    const geometry = new BufferGeometry();
    geometry.attributes = source.geometry.attributes;
    geometry.setIndex(new BufferAttribute(selected, 1));
    const view = source.clone(false);
    // Prefix the matching BRZ door side so the existing local inspection
    // hinge carries these views too. Never expose a subset as a full batch.
    delete view.userData.staticVehicleParts;
    const side = key === "leftDoor" || key === "left" ? "Mesh139_" :
      key === "rightDoor" || key === "right" ? "Mesh162_" : "";
    view.name = side + "road-" + key + "-" + source.name;
    view.visible = visible;
    view.geometry = geometry;
    source.parent!.add(view);
    if (key !== "fixed") (bindings[key] ??= []).push(view);
    return { view, geometry };
  });
  return {
    sync() {
      for (const { view, geometry } of views) {
        view.material = source.material;
        geometry.attributes = source.geometry.attributes;
      }
    },
    dispose() {
      source.visible = visible;
      for (const { view, geometry } of views) {
        view.removeFromParent();
        geometry.attributes = {};
        geometry.dispose();
      }
    },
  };
}

export function fitRoadParts(root: Object3D, model: RoadPilot) {
  const bindings: Bindings = {};
  const splits: ReturnType<typeof sliceMesh>[] = [];
  if (model === "ae86") {
    const sources = ae86.map(([spec]) => identified(root, spec));
    // Shared primitives span multiple parts. Fail atomically on a changed
    // export, including a remeshed asset with unchanged vertex/index counts.
    if (sources.every((mesh,i) => mesh && indexFingerprint(mesh.geometry) === ae86[i][1])) {
      sources.forEach((mesh,i) => splits.push(sliceMesh(mesh!, ae86[i][2], bindings)));
    }
  } else {
    // Merged opaque siblings retain the original primitive order. Resolve
    // from the batch owner's provenance only, never unchecked GLTF extras.
    const named = new Map<string, Mesh>();
    const batches = new Map<Mesh, {batch: Mesh; start: number; end: number}>();
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      named.set(node.name, node);
      const sources = staticVehicleBatchSources(node);
      if (!sources) return;
      let start = 0;
      for (const mesh of sources) {
        const end = start + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
        named.set(mesh.name, mesh);
        batches.set(mesh, {batch:node, start, end});
        start = end;
      }
    });
    const cuts = new Map<Mesh, Slice[]>();
    for (const key of Object.keys(fits[model]) as RoadPartKey[]) {
      const specs = fits[model][key];
      const meshes = specs.map(([name]) => named.get(name));
      if (!meshes.every((mesh,i): mesh is Mesh => !!mesh && matches(mesh,specs[i]))) continue;
      bindings[key] = [];
      for (const mesh of meshes) {
        const entry = batches.get(mesh);
        if (!entry) { bindings[key].push(mesh); continue; }
        const ranges = cuts.get(entry.batch) ?? [];
        ranges.push([key, entry.start, entry.end]);
        cuts.set(entry.batch, ranges);
      }
    }
    for (const [mesh, ranges] of cuts) {
      splits.push(sliceMesh(mesh, ranges.sort((a,b) => a[1]-b[1]), bindings));
    }
    if (model === "brz" && bindings.leftDoor && bindings.rightDoor) {
      const switches = root.getObjectByName("brz-door-switches");
      if (switches instanceof Mesh) bindings.leftDoor.push(switches);
      const decals = identified(root, ["DOOR_STICKERS",36,36]);
      if (decals && indexFingerprint(decals.geometry) === 3204996433) {
        splits.push(sliceMesh(decals, [
          ["rightDoor",0,6], ["leftDoor",6,9], ["rightDoor",9,10], ["leftDoor",10,11], ["rightDoor",11,12],
        ], bindings));
      }
    }
  }
  return {
    bindings,
    sync() { for (const split of splits) split.sync(); },
    dispose() { for (const split of splits.splice(0)) split.dispose(); },
  };
}
