import { buildRoadGraph, nearestRoad, pathDistance, roadRoute, type Point, type Road } from "../../navigation/roadNavigation";
import { buildDrivingMap } from "../../navigation/lanes/drivingLanes";
import { lanePath, locateLane, routePoints } from "../../navigation/lanes/laneRoute";
import { harborRoads, isHarbor } from "../../ui/Minimap/harborChartGeometry";
import type { MapSnapshot } from "../../store/world/worldStore";

export type NativeConsoleMapPose = { x: number | null; y: number | null; z: number | null; yaw: number | null };
type Mission = { title: string; objective: string; target: Point | null } | null;
export type NativeConsoleNavigationView = {
  /** Changes only when map, sampled position or navigation state changes. */
  revision: number;
  available: boolean;
  x: number | null;
  z: number | null;
  yaw: number | null;
  roads: readonly Road[];
  lanes: readonly { start: Point; end: Point; mode: "road" | "trolley" }[];
  blocks: readonly { x: number; z: number; hx: number; hz: number }[];
  destination: Point | null;
  objective: Point | null;
  title: string;
  route: readonly Point[] | null;
  metres: number | null;
};

/** The physical display uses the installed map and the same legal lane/closure
 * rules as the existing GPS. No second network listener, timer, decorative map
 * or straight-line route is introduced. Sample with the shared 10 Hz map pose. */
export function createNativeConsoleNavigation() {
  let previousMap: MapSnapshot | null | undefined, previousClosed = "", previousPose = "";
  let graph = buildRoadGraph([]), lanes: ReturnType<typeof buildDrivingMap> | null = null;
  let directed: ReturnType<typeof buildDrivingMap> | null = null;
  let blocks: NativeConsoleNavigationView["blocks"] = [];
  let view: NativeConsoleNavigationView = {
    revision: 0, available: false, x: null, z: null, yaw: null, roads: [], lanes: [], blocks: [],
    destination: null, objective: null, title: "FREE DRIVE", route: null, metres: null,
  };
  return {
    sample(map: MapSnapshot | null, pose: NativeConsoleMapPose, destination: (Point & { y?: number }) | null,
      mission: Mission, closedKey = ""): NativeConsoleNavigationView {
      const mapChanged = map !== previousMap || closedKey !== previousClosed;
      if (mapChanged) {
        previousMap = map;
        previousClosed = closedKey;
        const layout = map?.authored_layout, gate = map?.map_id === "harbor_gate";
        const closed = new Set(closedKey.split("|"));
        lanes = layout && layout.repeat === false ? buildDrivingMap(layout.objects, closed) : null;
        directed = lanes && (gate || lanes.junctions.length > 0) ? lanes : null;
        const harbor = gate || isHarbor(map?.map_id);
        const bridge = layout?.objects.find(object => object.piece === "canal-breakable");
        const boxes = layout && harbor ? harborRoads(layout, !!bridge && closed.has(bridge.id))
          : (map?.collider_chunks ?? []).flatMap(chunk => chunk.boxes);
        graph = buildRoadGraph(boxes);
        blocks = boxes.filter(box => box.kind === "building" && box.center.every(Number.isFinite) && box.half_extents.every(Number.isFinite))
          .map(box => ({ x: box.center[0], z: box.center[2], hx: box.half_extents[0], hz: box.half_extents[2] }));
      }
      const key = JSON.stringify([pose, destination, mission]);
      if (!mapChanged && key === previousPose) return view;
      previousPose = key;
      const { x, z, yaw } = pose;
      let route: Point[] | null = null;
      if (destination && x !== null && z !== null && Number.isFinite(x) && Number.isFinite(z)) {
        if (directed) {
          const start = locateLane(directed, { x, z, y: pose.y ?? undefined }, yaw === null ? undefined : yaw * Math.PI / 180);
          const end = locateLane(directed, destination);
          if (start && end && start.distance <= 80 && end.distance <= 80) {
            const path = lanePath(directed, start, end);
            if (path) route = routePoints(directed, path, start.point, end.point);
          }
          // A closed authored network still owns routing. Collider boxes must
          // never silently draw a path through a closed bridge or blocked exit.
        } else {
          const start = nearestRoad(graph, { x, z }), end = nearestRoad(graph, destination);
          if (start && end && start.distance <= 80 && end.distance <= 80) {
            const middle = roadRoute(graph, start.index, end.index);
            if (middle) route = [start.point, ...middle, end.point];
          }
        }
      }
      view = {
        revision: view.revision + 1, available: !!map, x, z, yaw, roads: graph.roads,
        lanes: lanes?.lanes ?? [], blocks, destination, objective: mission?.target ?? null,
        title: mission?.title || (destination ? "GPS DESTINATION" : "FREE DRIVE"),
        route, metres: route ? pathDistance(route) : null,
      };
      return view;
    },
  };
}
