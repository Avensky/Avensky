import { grSupraInstalled } from "../grSupraInstalled.ts";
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

// A91 factory shell. Keep the painted lids and plate whole. Numbers are
// half-open triangle runs on the prepared primitives, after the recessed
// front badge has been filled. Main lamps stay on the chassis, indicators
// ride with their mirrors and the low reflectors follow the bumper.
const factory: readonly CheckedPart[] = [
  [["SupraHood0a_Paint_Geo_lodA_Hood0a_Paint_Geo_lodA_Toyot_799a048",6109,26202],1457652609,"hood"],
  [["SupraHood0a_Grille1_Geo_lodA_Hood0a_Grille1_Geo_lodA_T_a5fb98b",128,390],350929553,"hood"],
  [["SupraHood0a_Coloured_Geo_lodA_Hood0a_Coloured_Geo_lodA_3f19d19",555,2724],364387555,"hood"],
  [["SupraKit0_ManufacturerPlate_Geo_lodA_Kit0_Manufacturer_9f67058",110,384],2256072293,"rear"],
  [["SupraKit0_Paint_Geo_lodA_Kit0_Paint_Geo_lodA_Toyota_GR_ec05b5e",23723,105732],3866486144,[
    ["leftDoor",161,3177], ["rightDoor",3177,5628], ["rear",10106,13861], ["front",15807,21171],
    ["leftDoor",23656,23879], ["rightDoor",23879,23962], ["rightDoor",24476,24568], ["leftDoor",26036,26136],
    ["rightDoor",26136,26240], ["front",27556,28500], ["rightDoor",28609,29275], ["leftDoor",29275,29472],
    ["rear",29493,29897], ["front",30348,31110], ["front",33853,34523], ["rear",34523,34632],
  ]],
  [["SupraKit0_Coloured_Geo_lodA_Kit0_Coloured_Geo_lodA_Toy_6e89c68",32283,132912],198401891,[
    ["leftDoor",254,378], ["rightDoor",378,502], ["leftDoor",784,1047], ["left",1047,1988],
    ["leftDoor",1988,2187], ["left",2187,2818], ["rightDoor",2818,2932], ["right",2932,3251],
    ["rightDoor",3251,3518], ["right",3518,4773], ["rightDoor",8763,8837], ["leftDoor",8837,8870],
    ["rightDoor",8870,8903], ["leftDoor",9145,9219], ["rear",9219,13980], ["rear",14772,15139],
    ["front",16403,16976], ["front",17148,19496], ["rear",29308,29685], ["front",31040,32051],
    ["rear",32051,32809], ["front",36597,37948], ["rear",38074,40733], ["right",42740,42822],
    ["rightDoor",42822,42965], ["left",42965,43044], ["leftDoor",43044,43106], ["rear",43464,43496],
    ["rear",43900,43972], ["rear",44016,44304],
  ]],
  [["SupraKit0_Carbon1_Geo_lodA_Kit0_Carbon1_Geo_lodA_Toyot_a2db18f",2305,10914],4125294978,[
    ["rear",238,912], ["front",2078,3498],
  ]],
  [["SupraKit0_GrilleAlpha2_Geo_lodA_Kit0_GrilleAlpha2_Geo__7d36eef",244,696],663795170,"front"],
  [["SupraKit0_GrilleNoAlpha1_Geo_lodA_Kit0_GrilleNoAlpha1__80e05b1",62,168],2743327405,[
    ["leftDoor",0,28], ["rightDoor",28,56],
  ]],
  [["SupraKit0_GrilleNoAlpha3_Geo_lodA_Kit0_GrilleNoAlpha3__790efbc",270,792],4144223969,"front"],
  [["SupraKit0_GrilleNoAlpha4_Geo_lodA_Kit0_GrilleNoAlpha4__173b29a",82,222],1745221939,"rear"],
  [["SupraKit0_GrilleNoAlpha5_Geo_lodA_Kit0_GrilleNoAlpha5__5fa3bf1",16,24],2367413117,"front"],
  [["SupraGrilleAlpha7_Geo_lodA_GrilleAlpha7_Geo_lodA_Toyot_d7f269d",408,1494],3060112966,[
    ["rightDoor",0,72], ["leftDoor",72,120], ["rightDoor",120,268], ["leftDoor",268,440],
  ]],
  [["Mesh003",55710,247116],915179614,[
    ["leftDoor",0,320], ["rightDoor",320,704], ["rightDoor",1216,1820], ["leftDoor",1820,1930],
    ["leftDoor",1989,2232], ["leftDoor",2352,4351], ["leftDoor",4475,4616], ["rightDoor",4616,4715],
    ["rightDoor",4759,5146], ["rightDoor",5346,7164], ["rightDoor",62452,63050], ["leftDoor",63050,63812],
    ["rightDoor",63812,63934], ["leftDoor",63934,64056], ["rightDoor",78235,79535], ["leftDoor",79535,80656],
    ["rightDoor",80656,80824], ["leftDoor",80824,80992],
  ]],
  [["SupraKit0_Light_Geo_lodA_Kit0_Light_Geo_lodA_Toyota_GR_0f382c4",11916,36528],183915755,[
    ["left",647,800], ["right",800,953], ["rear",3057,3095], ["rear",3133,3186],
    ["rear",3234,3325], ["rear",3331,3363], ["rear",11708,12108],
  ]],
  [["Mesh019",669,3024],1714621228,[
    ["leftDoor",0,114], ["rightDoor",114,228],
  ]],
  [["Mesh019_1",1730,8100],2097848000,[
    ["rear",0,22], ["rear",1142,2456], ["right",2456,2578], ["left",2578,2700],
  ]],
  [["Mesh019_4",800,3918],3425767712,[
    ["rear",984,1306],
  ]],
  [["Mesh019_3",140,528],3925646268,"front"],
  [["SupraKit0_WindowInside_Geo_lodA_Kit0_WindowInside_Geo__b1ce6db",629,2844],3704008002,[
    ["leftDoor",0,78], ["rightDoor",78,156],
  ]],
  [["SupraTextured_Geo_lodA_Textured_Geo_lodA_Toyota_GRSupr_57adaf5",84,210],1573014824,[
    ["rightDoor",0,14], ["leftDoor",14,70],
  ]],
];

export function fitGrSupra(root: Object3D) {
  return fitCheckedParts(root, grSupraInstalled ? factory : assemblies);
}
