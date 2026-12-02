import { GARAGE_BAY_DOORS } from "../../game/preview/garageDoorLayout.ts";
import { harborGateOrigin } from "../../game/preview/harborGateApproach.ts";
import type { LayoutObject, LayoutPart, V3, WorldLayout } from "../document/layoutDocument.ts";

// Small original block lettering is part of the editable sign, not a fetched
// font, commercial facade, or separate client-only representation of the yard.
const glyphs: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "11001", "10101", "10011", "10011", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
};

function signParts(text: string, width: number, height: number): LayoutPart[] {
  const parts: LayoutPart[] = [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }];
  const columns = text.length * 6 - 1, pitch = Math.min((width - .18) / columns, (height - .12) / 7);
  const left = -(columns - 1) * pitch / 2;
  for (const [letter, char] of [...text].entries()) {
    if (char === " ") continue;
    const glyph = glyphs[char];
    if (!glyph) throw Error("Missing Tech Yard sign letter " + char);
    glyph.forEach((row, y) => [...row].forEach((pixel, x) => {
      if (pixel === "1") parts.push({ shape: "box", color: "#efe5c8", solid: false,
        position: [(left + (letter * 6 + x) * pitch) / width, .5 + (3 - y) * pitch / height, .59],
        size: [pitch * .91 / width, pitch * .91 / height, .18] });
    }));
  }
  return parts;
}

/** Three public starter bays retain the canonical garage's shell and door datum.
 * Runtime vehicles and Uri are not baked props. All authority resolves these
 * editable source markers from the admitted layout and its full map revision. */
export function outfitTechYard(layout: WorldLayout) {
  const [ox, oy, oz] = harborGateOrigin;
  const add = (id: string, name: string, position: V3, size: V3, color: string,
    solid = true, yaw = 0): LayoutObject => {
    const item: LayoutObject = { id, name, piece: "block", position, size, color, solid, yaw, locked: false,
      parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }] };
    layout.objects.push(item);
    return item;
  };
  const sign = (id: string, text: string, position: V3, size: V3, color = "#304e52") => {
    const item = add(id, text, position, size, color, false);
    item.parts = signParts(text, size[0], size[1]);
  };

  // The western customer apron uses existing supported land. Keep the avenue,
  // all door throats and the open space in front of the bays free of furniture.
  add("gate-tech-yard-apron", "AVENSKY TECH customer apron", [-71, 0, -283], [14, .08, 24], "#555f60");
  add("gate-tech-yard-walk", "Uri customer walking area", [-67.5, .001, -273], [7, .08, 6], "#85908a");
  // An authored junction splits the avenue beyond the garage wall. Navigation
  // can enter the public yard without discarding the entire south road segment
  // because its far end passes through the garage's back wall.
  // Millimetre steps keep overlapping asphalt from fighting for the same depth
  // without introducing a curb or changing the supported anchor heights.
  add("gate-tech-yard-drive", "Tech Yard customer drive", [-64.5, .003, -267], [21, .08, 8], "#465359").piece = "coastal-road";
  // Meet the existing pit lane exactly at its south end. Overlapping farther
  // north would insert another junction into the circuit's established turn.
  add("gate-tech-yard-return", "Tech Yard return to the quay", [-71, .006, -264], [6, .08, 8], "#465359").piece = "coastal-road";
  add("gate-tech-yard-bench", "Mechanics workbench", [-73.5, oy, -286], [3.6, .85, .75], "#4d807e");
  add("gate-tech-yard-bench-top", "Mechanics bench top", [-73.5, oy + .85, -286], [3.8, .10, .9], "#c5b38f");
  add("gate-tech-yard-stock", "Bodyshop material cabinet", [-75.5, oy, -290], [1.4, 1.8, .65], "#806957");
  add("gate-tech-yard-visitor-line", "Customer stopping line", [-66.5, oy + .012, -268.5], [8, .02, .12], "#d8c591", false);
  sign("gate-tech-yard-brand", "AVENSKY TECH", [ox + .93, oy + 3.95, oz + 8.98], [14.8, .88, .12]);

  const labels = ["01 MECHANICS", "02 BODYSHOP", "03 STARTER BAY"];
  const arrivals = GARAGE_BAY_DOORS.map((bay, i) => {
    const x = ox + bay.position[0];
    const anchor = add("tech-yard-bay-" + (i + 1), "Shared starter bay " + (i + 1), [x, oy, oz + .8],
      [3.3, .02, 6.8], "#c2ad82", false);
    // Only an outline is permanent. The server owns occupancy and the loaner.
    anchor.parts = [
      { shape: "box", position: [-.49, .5, 0], size: [.025, 1, 1] },
      { shape: "box", position: [.49, .5, 0], size: [.025, 1, 1] },
      { shape: "box", position: [0, .5, -.49], size: [1, 1, .012] },
    ];
    const arrival = add("tech-yard-exit-" + (i + 1), "Bay " + (i + 1) + " clear arrival apron", [x, oy, -270],
      [.4, .02, 1.6], "#b6a67d", false);
    sign("gate-tech-yard-tenant-" + (i + 1), labels[i], [x, oy + 3.32, oz + 8.98], [3.5, .45, .10], "#5f5849");
    return arrival;
  });
  add("quest-uri", "Uri · shared Tech Yard host", [-64.6, oy, -273], [1.2, .02, 1.2], "#83b7ac", false, 90);
  add("tech-yard-uri-approach", "Uri · customer receiving position", [-62.6, oy, -273], [.75, .02, .75], "#d8c591", false, -90);

  // Red and blue are allocation pools, not extra physical bays. Each team uses
  // the same three exterior bay arrivals; the server checks shared occupancy.
  // The menu has already driven out before this handoff, so do not reveal its
  // car back inside. Interior bay markers remain separate parking destinations.
  // Overflow stays farther along the avenue, beyond the customer walking area.
  layout.spawns = (["red", "blue"] as const).flatMap(team => [
    ...arrivals.map((arrival, i) => ({ id: "spawn-" + team + "-" + i, team, position: [...arrival.position] as V3, yaw: arrival.yaw })),
    ...Array.from({ length: 7 }, (_, i) => ({ id: "spawn-" + team + "-" + (i + 3), team, yaw: 0,
      position: [ox + (i % 2 === 0 ? 0 : 7), oy, -260 + Math.floor(i / 2) * 8] as V3 })),
  ]);
}
