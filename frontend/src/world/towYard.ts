import layout from "../../../avenlab-server/src/assets/harbor-tow-yard.json" with { type: "json" };

const point = ([x, y, z]: number[]) => [x, y, z] as const;
const size = ([width, depth]: number[]) => [width, depth] as const;

// The server admits the yard as one block of the installed Harbor Loop. Keep
// minimap positions, road markings and the counter tied to the same survey.
export const towYard = {
  center: point(layout.center),
  size: size(layout.size),
  entrance: point(layout.entrance),
  gateWidth: layout.gateWidth,
  office: point(layout.office),
  officeSize: size(layout.officeSize),
  counter: point(layout.counter),
  bays: layout.bays.map(point),
  load: point(layout.load),
};
