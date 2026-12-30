import type { Mesh } from "three";
import { removeMarkIslands, type Island, type MarkFit } from "./markIslands.ts";

// The full Mini has a sequential index. Each badge shares its draw with
// unrelated trim except for the four red inserts. Keep the side repeaters.
function mark(first: number, end: number, x0: number, x1: number, y0: number,
  y1: number, z0: number, z1: number): Island {
  return [first / 3, end / 3, first, end, x0, x1, y0, y1, z0, z1];
}
const marks = new Map<string, MarkFit>([
  ["TRIM_GEO_1", ["Brightwork", 34740, 34740, [
    mark(0, 5613, -.061, .061, .105, .157, -1.841, -1.814),
    mark(5613, 11226, -.061, .061, -.049, -.005, 1.790, 1.833),
    mark(23070, 23703, -.833, -.810, .003, .033, .716, .759),
    mark(23703, 24336, .812, .831, .003, .033, .716, .759),
    mark(29712, 33726, -.497, -.337, -.121, -.074, -1.834, -1.799),
  ]]],
  ["TRIM_GEO_2", ["ExteriorBlack", 74775, 74775, [
    mark(2694, 2922, -.024, .024, .110, .154, -1.839, -1.819),
    mark(2922, 3150, -.024, .024, -.043, -.008, 1.796, 1.830),
  ]]],
  ["TRIM_GEO_3", ["BumperTrim", 11637, 11637, [
    mark(9666, 10299, .296, .354, -.182, -.136, 1.860, 1.885),
  ]]],
  ["TRIM_GEO_8", ["BadgeRed", 600, 600, [
    mark(0, 150, -.495, -.458, -.120, -.086, -1.814, -1.805),
    mark(150, 300, .300, .351, -.180, -.138, 1.867, 1.884),
    mark(300, 450, -.833, -.810, .003, .033, .716, .759),
    mark(450, 600, .812, .831, .003, .033, .716, .759),
  ]]],
]);

export function removeMiniMarks(mesh: Mesh) {
  return removeMarkIslands(mesh, marks.get(mesh.name));
}
