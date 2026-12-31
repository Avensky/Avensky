import type { Object3D } from "three";
import { fitCheckedParts, type CheckedPart } from "./roadPartSlices.ts";

function kit(part: string, material = part) {
  return `tKit6_${part}_Geo_lodA_Kit6_${part}_Geo_lodA_Toyota_GRSupraTNR6_2020${material}_Material`;
}

// Full-detail A90. Half-open triangle runs follow the original material
// primitives, including hard-edge seams between adjoining panels. +X is left.
// The hood and plate stay whole so live paint and mounted text follow them.
const assemblies: readonly CheckedPart[] = [
  [["tHood6b_Paint_Geo_lodA_Hood6b_Paint_Geo_lodA_Toyota_GRSupraTNR6_2020PaintTNR_Material_002",5622,24990],49999897,"hood"],
  [[kit("ManufacturerPlate","ManufacturerPlateG"),47,192],2066789047,"rear"],
  [[kit("Paint","PaintTNR"),26183,110085],1932221017,[
    // Fascia, canards, upper return and fasteners. Leave the engine bay,
    // the rocker panels, roof and wide rear quarters on the chassis.
    ["front",4367,11153], ["front",12733,12795], ["front",13409,13449],
    ["front",15066,15110], ["front",15431,15493], ["front",15783,15827],
    ["rear",15827,18763],
    ["left",18763,18975], ["leftDoor",18975,20223], ["left",20223,20589], ["leftDoor",20589,22420],
    ["front",25088,25091], ["front",25675,25678], ["front",26236,26268], ["front",26878,26910],
    ["rear",30850,31124], ["rear",32771,33045],
    ["rightDoor",33045,35811], ["right",35811,36177], ["rightDoor",36177,36483], ["right",36483,36695],
  ]],
  [[kit("Coloured"),23661,83676],1787719254,[
    // The reflective faces, housings and stalks share a primitive with
    // the door seals, handles, diffuser, hood vents and bumper trim.
    ["right",2594,2630], ["rightDoor",2630,2699], ["right",2699,2980],
    ["rightDoor",2980,3046], ["right",3046,3111], ["rightDoor",3111,3251],
    ["right",3251,4082], ["rightDoor",4082,4196],
    ["rear",4196,4996], ["front",7626,7713], ["front",7795,7882],
    ["rear",8322,13966], ["hood",14538,14638], ["hood",15896,15996],
    ["leftDoor",20417,20507], ["left",20507,21432], ["leftDoor",21432,21498],
    ["left",21498,21786], ["leftDoor",21786,22019],
    ["hood",22019,22090], ["hood",22824,23332],
    ["front",23332,23390], ["front",24712,27892],
  ]],
  [["tInterior_Geo_lodA_Interior_Geo_lodA_Toyota_GRSupraTNR6_2020InteriorA_Material",47822,191241],857891676,[
    ["rightDoor",11109,16052], ["leftDoor",58402,63747],
  ]],
  [["tGrille9_Geo_lodA_Grille9_Geo_lodA_Toyota_GRSupraTNR6_2020Grille9A_Material",595,2418],2857185302,[
    ["rightDoor",0,276], ["leftDoor",530,806],
  ]],
  [[kit("Carbon1"),1334,6396],2633401840,[["hood",0,504], ["front",864,2132]]],
  [[kit("Badge","BadgeG"),118,342],2502664903,[["front",0,40], ["rear",40,74]]],
  [[kit("Grille1","Grille1G"),226,834],4125515377,"front"],
  [[kit("Grille2","Grille2G"),128,348],1988036211,[["rear",0,60], ["front",60,116]]],
  [[kit("Grille3","Grille3G"),49,126],4253166708,[["leftDoor",0,21], ["rightDoor",21,42]]],
  // Separate the mirror indicators and the low rear/plate lights from
  // the fixed main lamps. Doors carry both sides of the frameless glass.
  [[kit("Light","LightG"),9267,32544],614283354,[["right",0,23], ["left",23,46], ["rear",10360,10812]]],
  [["Mesh003",1875,6324],394902059,[
    ["rear",824,1668], ["leftDoor",1760,1858], ["right",1858,1931], ["left",1931,2004], ["rightDoor",2004,2108],
  ]],
  [["Mesh003_2",468,1878],1048501190,[["rear",0,128]]],
  [[kit("WindowInside"),502,1308],2859865069,[["leftDoor",0,59], ["rightDoor",59,118]]],
];

export function fitGrSupra(root: Object3D) {
  return fitCheckedParts(root, assemblies);
}
