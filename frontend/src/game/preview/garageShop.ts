import { workshopPropCategories } from "./garageWorkshopProps.ts";
import { interiorPropCategories } from "./garageInteriorProps.ts";
import { vehicleLodUrl } from "../../vehicles/assetCatalog.ts";

// Floor sizes in metres. The parity test checks these against the World Builder measurements
// without pulling the entire city scenery manifest into the login scene. IDs are saved on accounts.
export const SHOP_LIBRARY = "/models/staging-evaluation/world/street-props/exterior-props-library.glb";
export const GARAGE_WORK_LIGHT_CODE = 186;
export type ShopModel = {
  code: number;
  label: string;
  size: [number, number, number];
  url: string;
  node?: number | string;
  displayLift?: boolean;
  /** Prepared metre geometry is centered on the floor without stretching it. */
  normalization?: "authored-meters";
};
function part(code: number, label: string, size: ShopModel["size"], file?: string): ShopModel {
  if (!file) return { code, label, size, url: SHOP_LIBRARY, node: code };
  const url = code <= 1003 ? `/open-art/garage/${file}/${file}.gltf` : `/models/world/garage-evaluation/${file}.glb`;
  return { code, label, size, url };
}

export const garageCategories = [
  { label: "Workshop", models: [
    part(1003, "Metal tool chest", [0.685, 0.652, 0.407], "metal-tool-chest"),
    part(1005, "Floor jack", [0.26, 0.34, 0.84], "car-jack"),
    part(1006, "Engine hoist", [1.1662, 2.15, 2.02555], "engine-crane"),
    part(217, "Workbench", [2.4623, 1.2295, 1.1067]),
    part(207, "Tool board", [3.6483, 1.8881, 0.2571]),
    part(105, "Toolbox", [0.5859, 0.3924, 0.3854]),
    part(95, "Hand Truck", [0.5844, 1.3331, 0.6835]),
    part(89, "Platform trolley", [2.1403, 1.1968, 0.6926]),
    part(202, "Pallet jack", [0.7704, 1.442, 1.9361]),
    part(91, "A-frame ladder", [0.6946, 2.3094, 0.5988]),
    part(92, "Folding ladder", [0.6946, 2.2373, 1.2878]),
    part(237, "Step ladder", [0.7393, 0.847, 0.5564]),
    part(243, "Wheelbarrow", [0.962, 0.8123, 2.0062]),
    part(218, "Hammer", [0.3025, 0.079, 0.63]),
    part(103, "Spirit Level", [0.0829, 0.03, 0.6031]),
  ] },
  { label: "Tires & power", models: [
    part(1001, "Service tire", [0.665, 0.68, 0.219], "service-tire"),
    part(232, "Tire Set 01", [2.2135, 1.7978, 1.373]),
    part(233, "Tire Set 02", [2.1372, 0.9147, 1.2999]),
    part(194, "Big Tire", [1.7171, 0.5265, 1.7163]),
    part(GARAGE_WORK_LIGHT_CODE, "Work light", [0.9979, 2.0811, 0.8676]),
    part(188, "Small generator", [0.8402, 0.7365, 0.5579]),
    part(201, "Generator", [0.6358, 0.5979, 0.8351]),
    part(115, "Large generator", [3.4675, 2.237, 1.6893]),
    part(131, "Wire spool 02", [1.583, 1.0232, 1.5535]),
    part(200, "Wire spool 01", [1.583, 1.0232, 1.5535]),
    part(129, "Power panel", [2.2704, 2.1863, 0.9635]),
    part(213, "Power box", [0.9615, 1.146, 0.7751]),
    part(45, "Turbo fan", [1.0385, 1.1709, 1.0376]),
    part(37, "EV charger", [2.0934, 3.5545, 0.8161]),
    part(39, "Waynes pump", [0.9886, 2.802, 0.5999]),
    part(40, "Vintage pump", [0.5037, 2.5097, 0.6038]),
    part(41, "Quality Fuels pump", [1.6242, 2.6099, 0.9473]),
  ] },
  { label: "Storage", models: [
    part(1002, "Metal shelf", [1.179, 2.197, 0.42], "metal-shelf"),
    part(1004, "Cabinet", [1.48, 1.93, 0.48], "cabinet"),
    part(99, "Metal Box", [0.8626, 0.9884, 0.5743]),
    part(100, "Metal Box 02", [1.0319, 1.0275, 0.4749]),
    part(101, "Metal Box 03", [0.5637, 1.2839, 0.4946]),
    part(71, "Crate 05", [1.03, 0.4391, 0.691]),
    part(72, "Crate 04", [1.0778, 0.3152, 0.7055]),
    part(73, "Crate 01", [0.7005, 0.3835, 0.46]),
    part(74, "Crate 02", [1.0284, 0.2366, 0.694]),
    part(75, "Crate 03", [1.0075, 0.3262, 0.6667]),
    part(93, "Box Tray", [1.7061, 1.4924, 0.9144]),
    part(94, "Box", [0.6568, 0.66, 0.6404]),
    part(145, "Big Wooden Box", [1.2341, 1.4538, 1.2594]),
    part(146, "Small Wooden Box", [1.2341, 1.282, 1.2594]),
    part(168, "Cardboard box 02", [0.5448, 0.4607, 0.5448]),
    part(169, "Cardboard box 01", [0.7578, 0.64, 0.9558]),
    part(198, "Loaded pallet", [1.4164, 1.185, 1.4915]),
    part(221, "Carton tray", [1.1121, 1.88, 0.93]),
    part(222, "Flat carton", [0.8774, 0.03, 1.1162]),
    part(229, "Euro pallet", [1.5354, 0.1996, 1.5713]),
  ] },
  { label: "Supplies", models: [
    part(68, "Barrel 03", [0.7241, 0.9342, 0.7241]),
    part(69, "Barrel 02", [0.7201, 1.0606, 0.7201]),
    part(70, "Barrel 01", [0.6582, 0.8866, 0.6582]),
    part(144, "Barrel Drums", [3.2819, 2.3, 3.0988]),
    part(193, "Water drum", [0.7829, 1.0475, 0.7905]),
    part(199, "Barrel", [0.6558, 0.9135, 0.5679]),
    part(197, "Tall cylinder", [0.4575, 1.5023, 0.4575]),
    part(223, "Gas can 01", [0.3497, 0.4629, 0.1967]),
    part(238, "Gas can 02", [0.4274, 0.5709, 0.1679]),
    part(102, "Paint Bucket 01", [0.3532, 0.3777, 0.3532]),
    part(106, "Paint Bucket 02", [0.3647, 0.4437, 0.3705]),
    part(107, "Paint Bucket 03", [0.3532, 0.3777, 0.3532]),
    part(104, "Spray Can", [0.1205, 0.257, 0.1205]),
    part(147, "Broom", [1.2579, 0.6144, 0.1606]),
  ] },
  { label: "Safety & bins", models: [
    part(211, "Fire Extinguisher", [0.3097, 0.7235, 0.2716]),
    part(212, "Wet floor sign", [0.4295, 0.786, 0.4587]),
    part(214, "Wheel Stop", [2.4052, 0.1582, 0.2722]),
    part(159, "Cone 01", [0.4486, 0.699, 0.4486]),
    part(160, "Cone 02", [0.4486, 0.699, 0.4486]),
    part(226, "Road cone", [0.3434, 0.7589, 0.3434]),
    part(191, "Plastic barrier", [1.7991, 1.0181, 0.6543]),
    part(196, "Traffic Barrel", [0.7135, 0.9018, 0.7135]),
    part(78, "Trash Bin 04", [0.5513, 0.8283, 0.5514]),
    part(79, "Trash bin 03", [0.7291, 1.2579, 0.7957]),
    part(80, "Trash Bin 01", [0.88, 1.2304, 0.9361]),
    part(81, "Trash Bin 02", [0.7783, 1.0001, 0.8285]),
    part(82, "Trash Bin 05", [0.6991, 0.9, 0.7317]),
    part(83, "Trash bin 06", [0.4718, 1.0435, 0.3812]),
    part(84, "Trash bin 07", [1.018, 0.7457, 1.1656]),
    part(85, "Trash bin 08", [0.4776, 0.8631, 0.4776]),
    part(246, "Large trash bin", [2.3655, 1.7423, 1.6308]),
  ] },
  { label: "Break area", models: [
    part(215, "Vending Machine", [1.2051, 2.1258, 0.9151]),
    part(121, "Candy Machine", [0.5147, 1.434, 0.6181]),
    part(164, "Table", [1.0374, 0.8643, 1.0374]),
    part(224, "Bench 01", [2.3264, 1.0151, 0.671]),
    part(225, "Bench 02", [1.5, 0.921, 0.6779]),
    part(180, "Tall plant", [0.6325, 1.4183, 0.5829]),
    part(181, "Potted plant", [0.5141, 0.7272, 0.522]),
    part(219, "Bike Rack", [2.6517, 0.7086, 0.8323]),
  ] },
  ...workshopPropCategories,
  ...interiorPropCategories,
  { label: "Display Lifts", models: [
    { code: 1201, label: "AE86 on lift", size: [2.48, 2.55, 4.60], url: vehicleLodUrl("ae86", "near"), displayLift: true },
    { code: 1202, label: "Camaro on lift", size: [2.58, 2.80, 5.05], url: vehicleLodUrl("camaro", "near"), displayLift: true },
  ] satisfies ShopModel[] },
];

export const shopModels = new Map(garageCategories.flatMap(group => group.models.map(model => [model.code, model] as const)));
export const MAX_GARAGE_EXTRAS = 32;
export type GarageShopId = `shop-${number}-${number}`;
export function isShopId(id: string): id is GarageShopId {
  const match = /^shop-([1-9]\d{0,3})-([1-9]\d?)$/.exec(id);
  return !!match && shopModels.has(Number(match[1])) && Number(match[2]) <= MAX_GARAGE_EXTRAS;
}
export function shopModel(id: GarageShopId) {
  return shopModels.get(Number(id.split("-")[1]))!;
}
