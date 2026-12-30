import type { Mesh } from "three";
import { removeMarkIslands, type MarkFit } from "./markIslands.ts";

// Full Fortuner only. Half-open triangle and vertex intervals plus local metre
// bounds protect the grille, horizontal tailgate trim and wheel centre caps.
const chrome = "fortuner_ext_chrome";
const marks = new Map<string, MarkFit>([
  ["TRIM_GEO_3", [chrome, 633, 3204, [
    [0,1068,0,633, -.107,.110, -.081,.067, 2.326,2.382],
  ]]],
  ["TRIM_GEO_8", ["fortuner_chrome", 504, 1599, [
    [0,533,0,504, -.627,-.473, -.052,-.032, -2.288,-2.235],
  ]]],
  ["TRIM_GEO_9", ["fortuner_plastic_s", 147, 426, [
    [0,142,0,147, -.525,-.479, -.046,-.036, -2.286,-2.271],
  ]]],
  ["BODYWORK_GEO_3", [chrome, 2069, 9111, [
    [121,319,71,220, -.070,.073, .212,.304, -2.341,-2.298],
    [587,611,387,410, -.315,.318, .166,.188, -2.362,-2.329],
    [791,996,521,709, -.315,.318, .166,.188, -2.362,-2.329],
    [996,997,71,220, -.070,.073, .212,.304, -2.341,-2.298],
    [1207,1282,853,925, -.644,-.537, -.010,.022, -2.271,-2.232],
  ]]],
  ["BODYWORK_GEO_5", ["fortuner_ext_plastic_s", 1517, 6090, [
    [1570,1651,1082,1165, -.640,-.548, -.010,.021, -2.269,-2.235],
  ]]],
  ["SPIN_FL_GEO_2", [chrome, 1191, 3972, [
    [815,986,732,871, -.082,-.077, -.019,.019, -.027,.028],
  ]]],
  ["SPIN_FR_GEO_4", [chrome, 1209, 3957, [
    [807,987,739,893, .080,.085, -.019,.019, -.027,.028],
  ]]],
  ["SPIN_RL_GEO_2", [chrome, 1214, 4035, [
    [645,834,603,764, -.088,-.083, -.019,.019, -.027,.028],
  ]]],
  ["SPIN_RR_GEO_3", [chrome, 1212, 4059, [
    [327,509,271,421, .086,.091, -.019,.019, -.027,.028],
  ]]],
]);

export function removeFortunerMarks(mesh: Mesh) {
  return removeMarkIslands(mesh, marks.get(mesh.name));
}
