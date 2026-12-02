// Build the free-drive edition from the installed canal district. Keep the team
// map and its carrier spawns intact; the hub has its own editable map ID.
import { readFileSync, writeFileSync } from "node:fs";
import { exportedSpawns } from "../frontend/src/worldBuilder/document/spawnDocument.ts";
import { garageDoorWallPanels } from "../frontend/src/game/preview/garageDoorLayout.ts";
import { gateApproachBoxes, harborGateOrigin } from "../frontend/src/game/preview/harborGateApproach.ts";
import { outfitFirstDelivery } from "../frontend/src/worldBuilder/generation/harborFirstDelivery.ts";
const blocks = new URL("../avenlab-server/src/assets/blocks/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("harbor_canal_blue_colliders.json", blocks)));
const layout = map.authored_layout;
const [ox, oy, oz] = harborGateOrigin;
function output(path, data) {
    const serialized = JSON.stringify(data) + "\n";
    if (process.argv.includes("--check")) {
        if (readFileSync(path, "utf8").replaceAll("\r\n", "\n") !== serialized)
            throw Error("Stale " + path.pathname);
    }
    else {
        writeFileSync(path, serialized);
    }
}
delete map.quickplay;
map.map_id = layout.map_id = "harbor_gate";
layout.title = "Harbor Gate";
map.metadata = { ...map.metadata, name: layout.title, description: "The starting quay. Meet Inez at the parts workshop and collect a shared shipment beside the canal." };
function box(id, name, pos, size, color, solid = true) {
    const item = { id: "gate-" + id, name, piece: "block", position: [ox + pos[0], oy + pos[1], oz + pos[2]],
        size, color, solid, yaw: 0, locked: false, parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }] };
    layout.objects.push(item);
}
// The public garage stands behind arrivals. All three open bays face the quay.
box("back", "Garage back wall", [.93, 0, -6.17], [15.14, 4.98, .18], "#514a42");
for (const x of [-6.64, 8.50])
    box("wall-" + (x < 0 ? "west" : "east"), "Garage side wall", [x, 0, 1.29], [.18, 4.98, 15.1], "#58544f");
box("roof", "Garage roof", [.93, 4.98, 1.29], [15.4, .24, 15.35], "#403f41");
garageDoorWallPanels.forEach(({ center: [x, y, z], size }, i) => box("bay-" + i, "Garage bay frame", [x, y - size[1] / 2, z], size, "#5e5851"));
// A clear start straight and a signal gantry. All paint sits on top of the
// quayside avenue; only the supports and overhead beam have collision.
for (const x of [-8.6, 8.6]) {
    box("signal-leg-" + (x < 0 ? "west" : "east"), "Start gantry upright", [x, 0, 57], [.66, 6.5, .84], "#c98144");
}
box("signal-beam", "Harbor start gantry", [0, 6.5, 57], [18.4, .85, .9], "#353c43");
for (let i = 0; i < 5; i++)
    box("lamp-" + i, "Amber start lamp", [(i - 2) * 1.1, 6.67, 56.51], [.56, .39, .08], "#f4b963", false);
for (let i = 0; i < 16; i++)
    box("line-" + i, "Race grid paint", [i - 7.5, .028, 57 + (i % 2) * .6], [1, .025, .6], "#e9dfc8", false);
for (let i = 0; i < 6; i++)
    box("lane-" + i, "Apron lane marking", [.5, .025, 18 + i * 6], [.13, .025, 2.5], "#c3ac78", false);
// Put a waterside crane in the driver's sightline from the moment the doors lift.
for (const [i, x] of [12, 19].entries()) {
    for (const [j, z] of [75, 83].entries())
        box("crane-leg-" + i + "-" + j, "Quay crane leg", [x, 0, z], [1.1, 20, 1.3], "#ab623b");
    box("crane-rail-" + i, "Quay crane rail", [x, 19.6, 79], [1.4, 1.15, 10], "#dd955a");
}
box("crane-boom", "Quay crane boom", [23, 20.75, 78], [29, 1.1, 1.6], "#d58a4f");
box("crane-cab", "Quay crane cab", [17, 18.2, 78], [3, 2.5, 3.2], "#66594b");
box("crane-cable", "Container hoist", [34, 12.5, 78], [.14, 8.2, .14], "#525250", false);
box("crane-load", "Suspended container", [34, 10, 78], [5.8, 2.5, 2.45], "#a7654b");
// A narrow quay service loop rejoins behind the gantry. Both streets are normal
// editable placements with the same pavement for the lane map and Rapier.
for (const [id, x, z, width, depth] of [
    ["west-pit-lane", -71, -248, 8, 24],
    ["west-pit-return", -62.5, -260, 17, 8],
]) {
    layout.objects.push({id, name: id === "west-pit-lane" ? "Quay pit lane" : "Grid return",
        piece: "coastal-road", position: [x, 0, z], size: [width, .08, depth],
        yaw: 0, color: "#454c50", locked: false, solid: true,
        parts: [{shape: "box", position: [0,.5,0], size: [1,1,1]}]});
}
outfitFirstDelivery(layout);
// The authored parking rig and road cars face +Z at zero yaw. Both teams draw from the same collision-checked queue.
layout.spawns = ["red", "blue"].flatMap(team => Array.from({ length: 10 }, (_, i) => ({
    id: "spawn-" + team + "-" + i, team, yaw: 0, position: [ox + (i % 2 === 0 ? 0 : 7), oy, oz + 13 + Math.floor(i / 2) * 8],
})));
map.team_spawns = exportedSpawns(layout);
map.visuals = []; // The authored district supplies its own service garages.
output(new URL("harbor_gate_colliders.json", blocks), map);
// Bake only the nearby silhouette for the private garage, in garage metres.
// It uses the actual placed parts; no full map or building GLBs at sign-in.
const preview = new URL("../frontend/src/game/preview/harborGatePreview.json", import.meta.url);
output(preview, gateApproachBoxes(layout));
