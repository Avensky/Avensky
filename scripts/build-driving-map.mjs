import fs from "node:fs";
import { buildDrivingMap } from "../frontend/src/navigation/lanes/drivingLanes.ts";
import { bindCircuit, layoutCircuit } from "../frontend/src/navigation/lanes/quayCircuit.ts";
const mapId = process.argv.slice(2).find(arg => !arg.startsWith("--")) ?? "harbor_gate";
if (!/^[a-z0-9_-]+$/.test(mapId))
  throw Error("Choose an installed map ID");
const source = new URL("../avenlab-server/src/assets/blocks/" + mapId + "_colliders.json", import.meta.url);
const layout = JSON.parse(fs.readFileSync(source)).authored_layout;
if (!layout)
  throw Error("This map has no authored road placements");
const graph = buildDrivingMap(layout.objects), circuits = [];
const course = layoutCircuit(layout);
if (course) {
  const circuit = bindCircuit(graph, layout.objects, course);
  if (!circuit)
    throw Error("The " + course.name + " cannot return to the gate on its authored roads");
  circuits.push(circuit);
}
const json = JSON.stringify({ map_id: mapId, ...graph, circuits }) + "\n";
const file = new URL("../avenlab-server/src/assets/navigation/" + mapId + ".json", import.meta.url);
if (process.argv.includes("--check")) {
  const installed = fs.readFileSync(file, "utf8");
  if (installed.trimEnd() !== json.trimEnd()) {
    // Keep CI output small even for a regional rebuild. Show where the drift begins.
    const before = JSON.parse(installed);
    for (const key of ["junctions", "lanes"]) {
      const rows = before[key] ?? [];
      const index = graph[key].findIndex((row, i) => JSON.stringify(row) !== JSON.stringify(rows[i]));
      if (index >= 0 || rows.length !== graph[key].length) {
        const i = index < 0 ? graph[key].length : index;
        console.error(key + "[" + i + "]", "installed", JSON.stringify(rows[i])?.slice(0, 500),
          "expected", JSON.stringify(graph[key][i])?.slice(0, 500));
      }
    }
    throw Error("Rebuild " + mapId + " lane map");
  }
}
else
  fs.writeFileSync(file, json);
