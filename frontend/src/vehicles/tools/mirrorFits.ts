import { cityElectra, sheriffElectra, touringElectra } from "../electraFleet.ts";
import type { Mesh } from "three";

// Only dedicated glass primitives. The Camaro interior shares int1.001, and
// one Supra bumper part actually uses mirror.001. Neither is a mirror face.
type Face = [mesh: string, slot: string, vertices: number, indices: number, materialId?: string];

export function matchesMirrorFace(mesh: Mesh, [name, slot, vertices, indices, materialId]: Face) {
  const material = mesh.material;
  return !Array.isArray(material) && material.visible && mesh.name === name && material.name === slot &&
    (!materialId || material.userData.avenlab?.id === materialId) &&
    mesh.geometry.attributes.position?.count === vertices && mesh.geometry.index?.count === indices;
}

export const faces = new Map<string, Face[]>([
  // Separate glass confirmed on both Marisma and Camry exports. Marisma's
  // painted shells and rubber surrounds are distinct from material 44.
  ["review-civic-ek9-spoon", [
    ["MIRROR_R001", "mirrors", 57, 243, "material_44"],
    ["MIRROR_L001", "mirrors", 57, 243, "material_44"],
    ["MIRROR_C001", "mirrors", 37, 108, "material_44"],
  ]],
  ["review-camry-xv70-hybrid", [
    ["Mesh073_5", "Mirror", 57, 258, "material_15"],
    ["Mesh074_5", "Mirror", 57, 258, "material_15"],
    ["Mesh002_5", "Mirror", 96, 480, "material_15"],
  ]],
  ["review-wrx-sti-sti", [
    ["Plane065_2", "Mirror", 196, 864, "material_28"],
    ["Plane080_1", "Mirror", 246, 1248, "material_28"],
  ]],
  // The two original excavator faces have separate zero-specular slots.
  ["stage-zbl-excavator", [
    ["Rig0_M_Mirror_A_222073", "M_Mirror_A", 264, 264],
    ["Rig0_M_Mirror_B_222188", "M_Mirror_B", 264, 264],
  ]],
  ["review-wrangler-adventure-rubicon", [["Object_429", "black.039", 28, 78]]],
  ["brz", [
    ["Mesh142_mirror_0", "mirror", 42, 42],
    ["Mesh154_mirror_0", "mirror", 42, 42],
    ["Mesh125_mirror_0", "mirror", 90, 90],
  ]],
  ["camaro", [
    ["MIRROR_LEFT_GLASS", "int1.001", 144, 726],
    ["MIRROR_RIGHT_GLASS", "int1.001", 50, 210],
    ["REARVIEW_MIRROR", "int1.001", 100, 459],
  ]],
  ["ae86", [["Mirrors", "Mirror.002", 734, 1512]]],
  ["mini", [["TRIM_GEO_9", "Mirror", 228, 228]]],
  ["cx30", [["bottom001_7", "mirror", 114, 498], ["console_air_intake001_10", "mirror", 105, 495]]],
  ["fortuner", [["BODYWORK_GEO_29", "fortuner_mirror", 152, 492], ["INTERIOR_GEO_30", "fortuner_mirror", 39, 138]]],
  ["landcruiser", [["TRIM_GEO_10", "landcruiser_mirror", 96, 306]]],
  ["enforcer", [["Mesh020_16", "mirror", 33, 81]]],
  ["interceptor", [["Mesh083_17", "mirror", 44, 114]]],
  ["review-miata-mx5-mx5", [
    ["RLA_miata_headlight_R_popup_mirror_0", "mirror", 326, 426],
  ]],
  ["review-camry-stock-car-nascar-2015", [
    ["camry_intLOD_A_INT_MIRROR_GLASS_mm_int", "int1", 123, 564],
    ["camry_intLOD_A_INT_MIRROR_GLASS_LEFT_mm_int", "int1", 260, 1248],
  ]],
  ["supra-1998", [["int_2", "mirror.001", 166, 768]]],
]);

// Side glass embedded in other trim. Ranges are half-open triangle numbers
// on the published full meshes. Require the first indexed point as well
// as the slot and topology before applying any of these selections.
export type MirrorFit = {
  material: string; mesh?: string; vertices?: number; count: number; vertex: number;
  point: readonly number[]; ranges: readonly (readonly number[])[];
};

const tacoma: readonly MirrorFit[] = [
  { material: "Metal_Chrome_R0.0_", vertices: 111, count: 333, vertex: 49,
    point: [3609,3612,6860], ranges: [[40,91]] },
  { material: "Metal_Chrome_R0.0_", vertices: 111, count: 333, vertex: 49,
    point: [3053,3612,6860], ranges: [[40,86],[94,99]] },
];

// Both police liveries and the civilian touring fairing share the same
// 32-vertex steering glass. Other trim changes the primitive ordinal.
const electra: readonly MirrorFit[] = [
  { material: "mirorglass__env_50_spec_", vertices: 32, count: 108, vertex: 0,
    point: [-.51445293,.93501532,-.64434814], ranges: [[0,18],[18,36]] },
];

export const mirrorFits: Record<string, readonly MirrorFit[]> = {
  [sheriffElectra]: electra,
  [cityElectra]: electra,
  [touringElectra]: electra,
  // Measured rear-facing islands in the commercial body atlases. Preserve
  // the separate angled spot mirrors on the split truck assemblies.
  "stage-tatra-815": [
    { material: "mirrors", mesh: "Object_12", vertices: 1254, count: 2736, vertex: 721,
      point: [1.513583,2.360835,2.750104], ranges: [[429,437],[525,541],[637,645]] },
  ],
  // The cab panes tilt down toward the operator. Exclude the higher work lights.
  "stage-forklift": [
    { material: "Forklift1_01", mesh: "Mesh_1", vertices: 5020, count: 14016, vertex: 1119,
      point: [-2585.920166,2743.675781,-438.331543],
      ranges: [[1225,1227],[1234,1236],[1243,1247],[1255,1257],[1266,1268],[1275,1277],
               [1310,1312],[1320,1323],[1329,1332],[1341,1344],[1353,1356]] },
  ],
  "stage-medium-truck": [
    { material: "MediumTruck01", mesh: "MediumTruck01_MediumTruck01_0", vertices: 5190, count: 11469, vertex: 26,
      point: [124.81339,-376.30542,203.40717], ranges: [[18,26],[68,76],[134,142],[184,192]] },
  ],
  "stage-van": [
    { material: "Van01", mesh: "Van01_Van01_0", vertices: 3826, count: 9831, vertex: 179,
      point: [-109.07971,-143.75241,145.7883], ranges: [[124,133],[169,178]] },
  ],
  "stage-city-bus": [
    { material: "CityBus01", mesh: "CityBus01_CityBus01_0", vertices: 7403, count: 16344, vertex: 3603,
      point: [-165.19029,-515.02802,178.87225], ranges: [[2967,2975],[3043,3051]] },
  ],
  "stage-garbage-truck": [
    { material: "GarbageTruck01", mesh: "GarbageTruck01_GarbageTruck01_0", vertices: 6258, count: 13338, vertex: 465,
      point: [142.26146,-284.88007,229.23213], ranges: [[338,350],[399,411],[2522,2524],[2958,2960]] },
  ],
  "stage-heavy-truck-01": [
    { material: "BigTruck0101", mesh: "BigTruck0101Main_BigTruck0101_0", vertices: 4216, count: 9432, vertex: 142,
      point: [125.29024,-120.89747,211.44934], ranges: [[108,118],[182,188],[228,238],[302,308]] },
  ],
  "stage-heavy-truck-02": [
    { material: "BigTruck02", mesh: "BigTruck01_BigTruck02_0", vertices: 7800, count: 17181, vertex: 134,
      point: [115.62845,-232.1888,208.75218], ranges: [[140,148],[188,194],[269,277],[317,323]] },
  ],
  "stage-heavy-truck-03": [
    { material: "BigTruck03", mesh: "BigTruck002_BigTruck03_0", vertices: 6704, count: 15477, vertex: 2686,
      point: [-129.52409,-206.9384,196.40105], ranges: [[2262,2268],[2490,2496]] },
  ],
  // Only the inside rear-facing surfaces, excluding both chrome rims.
  "stage-semi-truck-white-trailer": [
    { material: "TR2x_027_chrome", vertices: 34020, count: 122118, vertex: 10960,
      point: [-1.30606,2.7128,6.9868], ranges: [[16826,16898],[16994,17066]] },
  ],
  "stage-supra-1998": [
    { material: "mirror.001", vertices: 178, count: 522, vertex: 0,
      point: [0.784719,0.747126,0.226331], ranges: [[0,79],[94,101],[130,133],[139,146],[151,155]] },
    { material: "mirror.001", vertices: 175, count: 522, vertex: 0,
      point: [-0.77106,0.747126,0.226331], ranges: [[0,36],[42,49],[54,104],[133,140]] },
  ],
  "review-corvette-grand-sport-1962": [
    { material: "Vehicle Exterior_mm_misc", vertices: 24, count: 66, vertex: 0,
      point: [-0.7144,0.0057,-0.9334], ranges: [[0,22]] },
  ],
  "review-camry-stock-car-nascar-2015": [
    { material: "camry:Vehicle_Exterior_mm_ext1", vertices: 36, count: 144, vertex: 0,
      point: [0.7881,0.2736,-0.9346], ranges: [[0,48]] },
  ],
  "review-wrangler-unlimited-rubicon-2013": [
    { material: "car_suv_jeep_wrangler_rubicon:None1", vertices: 676, count: 1524, vertex: 536,
      point: [0.82215,1.344937,0.418583], ranges: [[372,378]] },
    { material: "car_suv_jeep_wrangler_rubicon:None1", vertices: 697, count: 1518, vertex: 503,
      point: [-0.944692,1.506119,0.382234], ranges: [[356,362]] },
  ],
  "review-wrangler-rubicon-4xe-2024": [
    { material: "Gls", vertices: 276, count: 0, vertex: 0,
      point: [85.916405,128.618515,51.719204], ranges: [[0,46],[46,92]] },
  ],
  // Both ZX-6R resolutions keep these two isolated 96-triangle faces
  // in one draw with the stalks and the surrounding shell.
  "review-kawasaki-ninja-zx-6r": [
    { material: "Mesh", mesh: "Side_Mirror", vertices: 4645, count: 21072, vertex: 2873,
      point: [.66017,.9414,1.53322], ranges: [[1048,1144],[4560,4656]] },
  ],
  "review-wrx-sti-spec-c": [
    { material: "mat_0", vertices: 27, count: 57, vertex: 0,
      point: [0.013186,0.052861,-0.089669], ranges: [[0,19]] },
    { material: "mat_0", vertices: 29, count: 57, vertex: 0,
      point: [-0.013141,0.052861,-0.089669], ranges: [[0,19]] },
  ],
  "review-gr86-zn8-xeno-rz": [
    { material: "GT86_1:Toyota_GR86TNR1_2023Coloured_Material2", vertices: 31105, count: 131454, vertex: 1945,
      point: [0.828789,0.289036,-0.771142], ranges: [[2581,2605],[2858,2882]] },
  ],
  "review-gr86-zn8-xeno-wide": [
    { material: "GT86_1:Toyota_GR86TNR1_2023Coloured_Material1", vertices: 31239, count: 131844, vertex: 1945,
      point: [0.828789,0.289036,-0.771142], ranges: [[2581,2605],[2858,2882]] },
  ],
  "review-gr86-zn8-pandem-v1": [
    { material: "PANDEM:Toyota_GR86TNR3_2023Coloured_Material1", vertices: 34772, count: 142131, vertex: 96,
      point: [0.976156,0.173675,-0.791974], ranges: [[83,99],[341,357],[4043,4053],[4060,4061],[4063,4064],[4068,4069],[4072,4073],[4075,4076],[4078,4079],[4080,4081],[4086,4087],[4089,4090],[4095,4096],[4099,4115],[4122,4123],[4127,4128],[4130,4131],[4133,4134],[4135,4136],[4138,4139],[4140,4141],[4143,4144],[4147,4149],[4151,4152],[4156,4157],[4158,4159],[4160,4161],[4163,4164],[4166,4167],[4169,4170],[39073,39082],[39083,39085],[39087,39088],[39090,39091],[39093,39094],[39095,39096],[39101,39103],[39105,39106],[39111,39112],[39113,39114],[39116,39118],[39119,39120],[39124,39128],[39129,39130],[39132,39133],[39134,39135],[39136,39137],[39143,39144],[39145,39147],[39149,39150],[39151,39152],[39155,39157],[39159,39161],[39162,39163],[39168,39169],[39170,39171],[39172,39173],[39179,39180],[39184,39185],[39189,39190],[39193,39194],[39195,39196],[39198,39199],[39201,39202],[39204,39205],[39207,39208]] },
  ],
  "review-gr-supra-lb-silhouette": [
    { material: "GR:Toyota_LBGRSupraRewardRecycled_2020Coloured_Material1", vertices: 24834, count: 88080, vertex: 3990,
      point: [-0.974101,0.055636,-0.987612], ranges: [[3685,3721],[13740,13776]] },
  ],
  "review-gr-supra-a91-cf": [
    { material: "Supra:Toyota_GRSupraV2TNR0_2021Coloured_Material1", vertices: 32283, count: 132912, vertex: 1976,
      point: [0.968964,0.052267,-0.994329], ranges: [[2252,2290],[2932,2970]] },
  ],
  "review-supra-jza80-bomex": [
    { material: "T:Toyota_SupraMKIVF1_1994Coloured_Material1", vertices: 24920, count: 82827, vertex: 3542,
      point: [0.898926,0.23938,-0.774987], ranges: [[3544,3575],[4009,4040]] },
  ],
  "review-supra-jza80-versus": [
    { material: "supra:FnF_SupraMKIVF2_1994Coloured_Material1", vertices: 25194, count: 89265, vertex: 4528,
      point: [0.952138,0.253959,-0.777261], ranges: [[4470,4519],[4529,4578],[28533,28536],[28592,28614],[28635,28638],[28694,28716]] },
  ],
  "review-supra-jza80-varis": [
    { material: "S:Toyota_SupraMKIVVaris_1994Coloured_Material1", vertices: 25458, count: 78195, vertex: 2125,
      point: [0.787934,0.273568,-0.764803], ranges: [[1987,2029],[6631,6673]] },
  ],
  "review-trueno-ae86-project-d": [
    { material: "sprinter:MAT_Details_MAT_016", vertices: 4094, count: 17082, vertex: 1972,
      point: [-0.739024,0.489169,-0.817174], ranges: [[1612,1649],[1649,1686],[5388,5391],[5392,5393],[5394,5395],[5396,5397],[5398,5399],[5400,5401],[5402,5403],[5404,5405],[5406,5407],[5408,5409],[5410,5411],[5412,5413],[5414,5415],[5416,5417],[5544,5547],[5548,5549],[5550,5551],[5552,5553],[5554,5555],[5556,5557],[5558,5559],[5560,5561],[5562,5563],[5564,5565],[5566,5567],[5568,5569],[5570,5571],[5572,5573]] },
  ],
  "review-sprinter-2006": [
    { material: "Vitre", vertices: 130, count: 318, vertex: 12,
      point: [23.572271,-22.485268,-23.185144], ranges: [[0,10],[10,20],[102,104],[104,106]] },
    { material: "Vitre", vertices: 130, count: 318, vertex: 92,
      point: [-18.083405,-22.327404,-31.022331], ranges: [[0,2],[2,4],[86,96],[96,106]] },
  ],
  "review-tacoma-trd-pro-2024": tacoma,
  "review-tacoma-single-cab": tacoma,
  "review-tacoma-baja-sprint": tacoma,
  "review-strand-rescue-08": tacoma,
  "review-w09-trx-recovery": [
    { material: "RAM_1500TRX_2021Base_Material", vertices: 1702, count: 4140, vertex: 74,
      point: [1.04742,1.564397,.850027], ranges: [[64,75],[333,344]] },
  ],
  "review-w09-wrecker": [
    { material: "Tow | body Material", vertices: 6403, count: 15648, vertex: 103,
      point: [-1.292826,1.567104,.737216], ranges: [[3,9],[4937,4943]] },
  ],
  "review-tacoma-baja": [
    // The trophy detail uses the shared Tacoma cab. The original fallback has its own trim.
    ...tacoma,
    { material: "color_4342338", vertices: 1820, count: 1956, vertex: 1591,
      point: [52.110901,66.380997,38.370602], ranges: [[49,50],[61,62],[74,75],[77,78],[120,121],[187,190],[191,192],[205,206],[273,274],[276,277],[285,286],[289,290],[291,292],[298,299],[360,361],[434,435],[526,527],[535,536],[543,544]] },
  ],
  "review-sierra-2500-hd-double-cab": [
    { material: "Material.001", vertices: 796, count: 3633, vertex: 166,
      point: [0.182928,0.208045,0.219001], ranges: [[222,236],[1205,1206]] },
    { material: "Material.001", vertices: 796, count: 3633, vertex: 140,
      point: [-0.182928,0.208045,0.219001], ranges: [[191,206]] },
  ],
};
