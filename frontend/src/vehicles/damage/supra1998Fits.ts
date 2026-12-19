import type { Object3D } from "three";
import { fitCheckedParts, type CheckedPart } from "./roadPartSlices.ts";

// Full A80 only. Each door shares its paint primitive with a mirror cap.
// Keep original vertex IDs for the garage's 515-vertex mirror paint mask.
// The left door alone also shares its belt trim with the mirror base.
const sources: readonly CheckedPart[] = [
  [["door_lf_ok001",461,1077],3880079793,"leftDoor"],
  [["door_lf_ok001_1",182,447],884943742,[["left",0,45],["leftDoor",45,149]]],
  [["door_lf_ok001_2",178,522],1505210407,"left"],
  [["door_lf_ok001_3",1305,4527],488643126,[["left",0,615],["leftDoor",615,1509]]],
  [["stiv_r34_doorglass_L",60,213],2601122283,"leftDoor"],

  [["door_rf_ok001",458,1077],4160829843,"rightDoor"],
  [["door_rf_ok001_1",107,273],3350382671,"rightDoor"],
  [["door_rf_ok001_2",175,522],3136854693,"right"],
  [["door_rf_ok001_3",1305,4527],3977332352,[["right",0,615],["rightDoor",615,1509]]],
  [["stiv_r34_doorglass_R",60,213],1355310764,"rightDoor"],

  // The hood group includes the rear hatch badges (_2). Only take the
  // hood, its trim and latch. Leave both headlamp assemblies on the car.
  [["bonnet_ok001",38,90],1829204088,"hood"],
  [["bonnet_ok001_1",964,3222],1585991365,"hood"],
  [["bonnet_ok001_3",140,204],619684413,"hood"],

  // Keep the underbody and exhaust (bumper_r0001_1) fixed. The lower
  // indicators and rear plate lamps ride on their respective covers.
  [["bumper_f0001",632,1488],243833251,"front"],
  [["bumper_f0001_1",462,1314],2399410527,"front"],
  [["bumper_f0001_2",191,330],2089725479,"front"],
  [["bumper_f0001_3",1841,7965],2762073300,"front"],
  [["bumper_f0001_5",9,24],1683661400,"front"],
  [["bumper_r0001",186,486],2899404243,"rear"],
  [["bumper_r0001_2",80,180],160992630,"rear"],
  [["bumper_r0001_3",953,4104],1711008753,"rear"],
];

export function fitSupra1998(root: Object3D) {
  return fitCheckedParts(root, sources);
}
