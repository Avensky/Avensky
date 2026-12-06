import type { ShopModel } from "./garageShop.ts";

function workshopPart(bundle: string, code: number, label: string, node: string, size: ShopModel["size"]): ShopModel {
  return { code, label, node, size, url: `/models/world/garage-workshop/${bundle}.glb` };
}

export const workshopPropCategories = [
  { label: "Workshop Furniture", models: [
    workshopPart("furniture", 1101, "Metal cabinet", "metal-cabinet", [1.1001, 1.8601, .3825]),
    workshopPart("furniture", 1102, "Five-tier shelving", "five-tier-shelving", [1.21, 2.2021, .4101]),
    workshopPart("furniture", 1103, "Red tool trolley", "red-tool-trolley", [1.0649, .9993, .5521]),
    workshopPart("furniture", 1104, "New workbench", "new-workbench", [1.5061, .955, .603]),
    workshopPart("furniture", 1105, "Worn workbench", "worn-workbench", [1.5068, .955, .603]),
    workshopPart("furniture", 1106, "Stocked parts shelf", "stocked-parts-shelf", [1.21, 2.2021, .4101]),
    workshopPart("furniture", 1107, "Worn workbench with tools", "worn-workbench-with-tools", [1.5068, 1.135, .603]),
  ] },
  { label: "Wheel Service", models: [
    workshopPart("wheel-service", 1111, "Complete wheel", "complete-wheel", [.9938, .9938, .3658]),
    workshopPart("wheel-service", 1112, "Rusty wheel rim", "rusty-wheel-rim", [.7141, .7141, .3549]),
    workshopPart("wheel-service", 1113, "Spare tire", "spare-tire", [.9938, .3658, .9938]),
    workshopPart("wheel-service", 1114, "Tall support stand", "tall-support-stand", [.3755, 1.34, .3759]),
    workshopPart("wheel-service", 1115, "Trolley floor jack", "trolley-floor-jack", [.3124, .9084, 1.0813]),
  ] },
  { label: "Parts & Tools", models: [
    workshopPart("tools-and-parts", 1121, "Oil can trio", "oil-can-trio", [.4987, .18, .1787]),
    workshopPart("tools-and-parts", 1122, "Brake rotor", "brake-rotor", [.3, .0428, .3001]),
    workshopPart("tools-and-parts", 1123, "Metal parts box", "metal-parts-box", [.2259, .2073, .3662]),
    workshopPart("tools-and-parts", 1124, "Rear-view mirror", "rear-view-mirror", [.2179, .0985, .065]),
    workshopPart("tools-and-parts", 1125, "Jack stand", "jack-stand", [.3081, .4058, .2181]),
    workshopPart("tools-and-parts", 1126, "Suspension spring", "suspension-spring", [.1879, .1893, .3998]),
    workshopPart("tools-and-parts", 1127, "Hand tool set", "hand-tool-set", [.8873, .0501, 1.2581]),
  ] },
];
