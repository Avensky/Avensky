import { LongbedCall } from "./LongbedCall";
import { bayLoopOrder, bayLoopView, loganRevision, departureName, districtLabels, bayView, cityFit, cityScale, cityFreeDrive, closestStops, relativePosition, type CityPoint, type CityStop } from "./cityChart";
import { referenceNames, streetAt, streetLabels, streetReference } from "./streetReference";
import { projectMinimapContact } from "./minimapContacts";
import { useHubStore } from "../../game/hub/hubStore";
import { useSocialStore } from "../../store/social/socialStore";
import { soloTravelMember, soloTravelVehicle, travelMode, travelOverview, type TravelSession } from "./testTravel";
import { MapTeleports } from "./MapTeleports";
import { useCityChart } from "./cityChartStore";
import { armSummitTrial, leaveSummitTrial, summitReadout, useSummitTrial } from "./summitTrialSession";
import { useViaductLap, lapReadout } from "./viaductLapSession";
import { cityServiceRoutes, selectedServiceStop, serviceDestination } from "../../navigation/lanes/cityServiceRoutes";
import { districtPlaces } from "../../navigation/lanes/districtPlaces";
import { destroyedAssetKey } from "../../world/destroyedAssets";
import { railGaps, nearbyGaps } from "../../navigation/lanes/railGaps";
import { liveCircuit, liveDrivingMap, liveSummitTrial, roadClosures, trailStops } from "../../navigation/lanes/liveDrivingMap";
import { drivingDirections } from "../../navigation/lanes/drivingDirections";
import { locateLane } from "../../navigation/lanes/laneRoute";
import { linePoints } from "../../navigation/lanes/lanePilot";
import { useMotionView } from "../../store/session/networkViews";
import {useRenderSettingsStore} from '../../store/presentation/renderSettingsStore';
import { DispatchMarkers, DispatchReadout, YardNavigation } from "./DispatchMap";
import { HarborChart } from "./HarborChart";
import { harborRoads, isHarbor } from "./harborChartGeometry";
import {MapPlayerMarkers} from "./MapPlayerMarkers";
import { useHudPanelsStore } from "../../store/hud/hudPanelsStore";
import { useMapTelemetryStore } from "../../store/telemetry";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useWorldStore } from "../../store/world/worldStore";
import { startVehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { MatchClock } from "../Cockpit/CabinClock";
import {
  buildRoadGraph,
  nearestRoad,
  roadRoute,
  pathDistance,
} from "../../navigation/roadNavigation";
import {type DebugAabbBox} from "../../store/session/networkStore";
import { activeLocalPing,mapTapValid } from "../../../../packages/dialogue-catalog/tactical.mjs";
import { placePersonalMapPing,tacticalSession,tacticalInputAllowed,useTacticalStore } from "../Tactical/tacticalStore";

const RoadLayer = memo(function RoadLayer({
  roads,
}: {
  roads: ReturnType<typeof buildRoadGraph>["roads"];
}) {
  return (
    <>
      {roads.map((r, i) => (
        <rect
          key={i}
          x={r.x - r.hx}
          y={r.z - r.hz}
          width={r.hx * 2}
          height={r.hz * 2}
          fill="var(--gps-road, #293e4b)"
          stroke="var(--gps-road-edge, #59717f)"
          strokeWidth="1"
        />
      ))}
    </>
  );
});
// The city uses a shared road slab per chunk. Its actual building footprints
// supply the cross streets and blocks at minimap scale.
const BlockLayer = memo(function BlockLayer({ boxes, x, z, radius }: {
  boxes: DebugAabbBox[]; x: number; z: number; radius: number;
}) {
  return <g className="gps-blocks" aria-hidden="true">{boxes.map(box => {
    const [bx, , bz] = box.center, [hx, , hz] = box.half_extents;
    if (Math.abs(bx - x) > radius + hx || Math.abs(bz - z) > radius + hz) return null;
    return <rect key={`${box.id}/${bx}/${bz}`} x={bx - hx} y={bz - hz} width={hx * 2} height={hz * 2}
      fill="#263138" stroke="#627075" strokeWidth=".5" vectorEffect="non-scaling-stroke" />;
  })}</g>;
});
const MissionReadout = memo(function MissionReadout() {
  const mission = useNavigationStore((s) => s.mission),
    hasDestination = useNavigationStore((s) => s.destination !== null),
    sandbox = useUIStore((s) => s.screen === "sandbox");
  const match = useMotionView(s => Boolean(s.snapshot?.match_state));
  if (match && !mission && !hasDestination) return null;
  const title = mission?.title ?? (sandbox ? "SANDBOX" : "NAVIGATION"),
    objective =
      mission?.objective ??
      (hasDestination ? "REACH GPS DESTINATION" : "FREE DRIVE");
  const content = (
    <>
      <strong>{title}</strong>
      <span>{objective}</span>
    </>
  );
  return (
    <div className="map-mission" aria-label="Mission information">
      {mission?.target ? (
        <button
          type="button"
          aria-label="Navigate to mission objective"
          title={`${title}: ${objective}`}
          onClick={() =>
            useNavigationStore.getState().setDestination(mission.target)
          }
        >
          {content}
        </button>
      ) : (
        <div title={`${title}: ${objective}`}>{content}</div>
      )}
    </div>
  );
});
function MapContent({ circular = false, tacticalMap = false, phoneMap = false }: {
  circular?: boolean; tacticalMap?: boolean; phoneMap?: boolean;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const aspect = size.height > 0 ? size.width / size.height : 1;
  const [pan, setPan] = useState<{ x: number; z: number } | "follow" | "city" | "loop" | "streets" | null>(null);
  useEffect(() => {
    if (!phoneMap || !viewport.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [phoneMap]);
  const [placesOpen,setPlacesOpen] = useState(false);
  const placesButton = useRef<HTMLButtonElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (placesOpen) directory.current?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});
  },[placesOpen]);
  const [showCircuit,setShowCircuit]=useState(false);
  const localPlayer=useMotionView(s=>s.playerId);
  const room=useMotionView(s=>s.room_id);
  const walker=useHubStore(s=>room!=null && room===s.world ? s.actors[localPlayer] : undefined);
  const carHeight=useMapTelemetryStore(s=>s.y);
  const height=walker?.feet[1]??carHeight;
  const press=useRef<{id:number;x:number;y:number;maxTravel:number;time:number;session:string|null;point:{x:number;z:number};cancelled:boolean}|null>(null);
  const trailButton=useRef<HTMLButtonElement>(null);
  const [cursor,setCursor]=useState({u:.5,v:.5});
  const ping=useTacticalStore(s=>s.ping),session=useTacticalStore(s=>s.session);
  const currentPing=activeLocalPing(ping,session,performance.now())?ping:null;
  useEffect(()=>{
    if(!tacticalMap)return;
    function move(e:Event){
      const action=(e as CustomEvent<string>).detail;
      if (action==="down" && cursor.v>=.96 && (placesButton.current || trailButton.current)) {
        (placesButton.current ?? trailButton.current)?.focus({preventScroll:true});
        return;
      }
      setCursor(p=>({u:Math.max(.04,Math.min(.96,p.u+(action==="right" ? .06 : action==="left" ? -.06 : 0))),v:Math.max(.04,Math.min(.96,p.v+(action==="down" ? .06 : action==="up" ? -.06 : 0)))}));}
    window.addEventListener("avensky:map-cursor",move);return()=>window.removeEventListener("avensky:map-cursor",move);
  },[tacticalMap,cursor.v]);
  useEffect(startVehicleTelemetry, []);
  const map = useWorldStore((s) => s.map),
    x = useMapTelemetryStore((s) => walker?.feet[0] ?? s.x),
    z = useMapTelemetryStore((s) => walker?.feet[2] ?? s.z),
    yaw = useMapTelemetryStore((s) => walker ? walker.yaw*180/Math.PI : s.yaw),
    mile = usePreferencesStore((s) => s.speedUnit === "mph");
  const destination = useNavigationStore((s) => s.destination),
    set = useNavigationStore.getState().setDestination,
    [driverRange, setDriverRange] = useState(!circular && isHarbor(map?.map_id)?850:600),
    [lapRange, setLapRange] = useState<number>(),
    [notice, setNotice] = useState("");
  const objective = useNavigationStore((s) => s.mission?.target);
  const modern = usePreferencesStore(s => s.hudGroups.futuristic);
  const city = useMotionView(s => cityFreeDrive(map?.map_id, !!s.snapshot?.match_state));
  const plan = useCityChart(s => city && s.view?.world === map?.combat_world_id && s.view?.revision === map?.map_revision ? s.view : null);
  const streets = plan?.streets;
  const access = phoneMap && streets && map?.combat_allowed === false ? plan?.travel : undefined;
  const member = useSocialStore(s => soloTravelMember(access, s));
  const vehicle = useMotionView(s => soloTravelVehicle(access, member, s));
  const mode=travelMode(access,vehicle,walker);
  // A room or driver change invalidates the picker, even if the peer
  // later leaves or the previous vehicle is selected again.
  const solo = useMemo(() => access && member && vehicle && mode
    ? {access, player:member, vehicle,walking:mode==="walking"} : null, [access,member,vehicle,mode]);
  const [travel,setTravel] = useState<{session:TravelSession;site:string}|null>(null);
  const showTravel = !!solo && travel?.session === solo;
  const [guide, setGuide] = useState<{ chart: NonNullable<typeof streets>; reverse: boolean } | null>(null);
  const inBay = phoneMap && !!streets && plan?.revision === loganRevision;
  const loop = inBay && streets?.bay && guide && guide.chart === streets ? bayLoopOrder(streets.bay, guide.reverse) : null;
  const loopFit = loop && pan === "loop" ? bayLoopView(loop, aspect) : null;
  const [comparison, setComparison] = useState<{ chart: NonNullable<typeof streets>; name: string } | null>(null);
  const selected = inBay && comparison?.chart === streets ? comparison : null;
  const reference = useMemo(() => selected ? streetReference(selected.name, aspect) : null, [selected, aspect]);
  const streetFit = pan === "streets" ? reference : null;
  const gate=map?.map_id==="harbor_gate";
  const dispatch = useMotionView(s => map?.map_id === "harbor_loop" && map.land_tornado === true && !s.snapshot?.match_state);
  const harbor = gate || isHarbor(map?.map_id)?map?.authored_layout:undefined;
  const layout=map?.authored_layout;
  const closed=useMotionView(s=>roadClosures(layout,s.snapshot));
  const damage = useMotionView(s => destroyedAssetKey(s.snapshot?.asset_health));
  const gaps = useMemo(() => railGaps(map, damage), [map, damage]);
  const directed=liveDrivingMap(map,closed,x,z);
  const summit=liveSummitTrial(directed);
  const selectedTrial=useSummitTrial(s=>s.active);
  const trial=map && selectedTrial?.world===map ? selectedTrial : null;
  const trialCourse=trial?.course;
  const summitLine=useMemo(()=>summit ? linePoints(summit.frames.map(f=>f.point)) : "",[summit]);
  const places = districtPlaces(directed);
  const services = cityServiceRoutes(directed);
  const {route: activeService, stop: serviceStop} = selectedServiceStop(directed, destination) ?? {};
  const serviceLine = useMemo(() => activeService ? linePoints(activeService.points) : "", [activeService]);
  const cityStops = useMemo(() => phoneMap && plan && x !== null && z !== null
    ? closestStops(plan.stops, {x,z}) : [], [phoneMap, plan, x, z]);
  const fuel = cityStops.find(stop => stop.fuel);
  const activeStop = destination?.placeId ? plan?.stops.find(stop => stop.placeId === destination.placeId
    && stop.x === destination.x && stop.z === destination.z) : undefined;
  const hasDirectory = cityStops.length > 0 || places.length > 0 || services.length > 0;
  const activePlace = destination?.placeId ? places.find(p=>p.placeId===destination.placeId) : undefined;
  const trails=useMemo(()=>trailStops(directed),[directed]);
  const activeTrail=trails.find(t=>t.trailId===destination?.trailId);
  const nextTrail=trails.length ? trails[(trails.findIndex(t=>t===activeTrail)+1)%trails.length] : undefined;
  const openRoads=useMemo(()=>directed?.lanes.some(l=>l.mode==="road")??false,[directed]);
  const itinerary=liveCircuit(directed), circuit=itinerary?.track;
  const lapReading=useViaductLap(), timing=showCircuit ? circuit?.timing : undefined;
  const courseLine=useMemo(()=>circuit?linePoints(circuit.points):"",[circuit]);
  const networkLines=useMemo(()=>{
    const paths={road:[] as string[],trolley:[] as string[]};
    for(const l of directed?.lanes??[]) paths[l.mode].push(`M${l.start.x} ${l.start.z}L${l.end.x} ${l.end.z}`);
    return {road:paths.road.join(""),trolley:paths.trolley.join("")};
  },[directed]);
  const trailLines=useMemo(()=>{
    const ids=new Set(trails.map(t=>t.trailId)), seen=new Set<string>();
    return (directed?.lanes??[]).flatMap(l=>{
      if (!ids.has(l.road)) return [];
      const key=[Math.min(l.from,l.to),Math.max(l.from,l.to)].join("/");
      if (seen.has(key)) return [];
      seen.add(key);
      const a=directed!.junctions[l.from], b=directed!.junctions[l.to];
      return [`M${a.x} ${a.z}L${b.x} ${b.z}`];
    }).join("");
  },[directed,trails]);
  const boxes = useMemo(() => harbor ? harborRoads(harbor,closed) : (map?.collider_chunks ?? []).flatMap(chunk => chunk.boxes), [map,harbor,closed]);
  const graph = useMemo(() => buildRoadGraph(boxes), [boxes]);
  const lowDetail = useRenderSettingsStore(s => s.lowDetail);
  const showBuildings = (phoneMap || (modern && circular)) && !lowDetail;
  const buildings = useMemo(() => showBuildings ? boxes.filter(box => box.kind === "building") : [], [boxes,showBuildings]);
  const hasRoads=directed ? openRoads : graph.roads.length>0;
  const navigating = destination !== null && !directed && !destination.parkingBayId && !destination.trailId && !destination.placeId && !destination.serviceRouteId;
  const directions = useMemo(() => directed && destination && x !== null && z !== null ?
    drivingDirections(directed, { x, z, y: height ?? undefined }, yaw === null ? undefined : yaw * Math.PI / 180, destination)
    : null, [directed, destination, x, z, height, yaw]);
  const start = useMemo(
    () => navigating && x !== null && z !== null ? nearestRoad(graph, { x, z }) : null,
    [graph, navigating, x, z],
  );
  const end = useMemo(() => destination ? nearestRoad(graph, destination) : null, [graph, destination]);
  const si = start?.index ?? -1,
    ei = end?.index ?? -1;
  const middle = useMemo(() => roadRoute(graph, si, ei), [graph, si, ei]);
  const route = useMemo(() => {
    if(directed) {
      if (!directions) return null;
      const points = directions;
      return {points:linePoints(points),metres:pathDistance(points)};
    }
    if (!start || !end || !middle || start.distance > 80 || end.distance > 80) return null;
    const points = [start.point, ...middle, end.point];
    return { points: points.map(p => `${p.x},${p.z}`).join(" "), metres: pathDistance(points) };
  }, [start, end, middle, directed, directions]);
  const metres = route?.metres ?? null;
  const units =
    metres === null
      ? "NO ROUTE"
      : metres < 8
        ? "ARRIVED"
        : mile
          ? metres >= 1609
            ? `${(metres / 1609.344).toFixed(1)} MI`
            : `${Math.round(metres * 3.28084)} FT`
          : metres >= 1000
            ? `${(metres / 1000).toFixed(1)} KM`
            : `${Math.round(metres)} M`;
  const serviceStatus = activeService && serviceStop && destination?.stopIndex !== undefined
    ? destination.serviceComplete ? activeService.name + " · ROUTE COMPLETE" : [
        serviceStop.name, (destination.stopIndex + 1) + "/" + activeService.stops.length,
        activeService.minutes && "+" + activeService.minutes[destination.stopIndex] + " min",
        units === "ARRIVED" ? "STOP AT CURB" : units,
      ].filter(Boolean).join(" · ")
    : undefined;
  // Frame the whole selected drive on the full map. The dash keeps its
  // own driver-centred view even when a distant trail has been selected.
  const overview = useMemo(() => {
    if (circular || harbor) return null;
    const lap = showCircuit && circuit;
    const points = trialCourse ? trialCourse.frames.map(f=>f.point) : lap ? lap.points : activeService ? activeService.points : (activeTrail || activePlace) && x !== null && z !== null
      ? [...(directions ?? []), ...(activePlace ? [activePlace] : trails), {x,z}] : null;
    if (!points?.length) return null;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const point of points) {
      left = Math.min(left,point.x); right = Math.max(right,point.x);
      top = Math.min(top,point.z); bottom = Math.max(bottom,point.z);
    }
    return {x: (left+right)/2, z: (top+bottom)/2, range: Math.max(150,Math.max(right-left,bottom-top)*1.15)};
  }, [showCircuit,circuit,circular,harbor,trialCourse,activeService,activeTrail,activePlace,directions,trails,x,z]);
  // The M map opens on the whole installation, including a late chart response.
  // A manual pan, place or zoom takes ownership until Full map is pressed.
  const fullCity = phoneMap && !!streets && (pan === "city" || (pan === "loop" && !loop) || (pan === "streets" && !reference) || (pan === null && !overview));
  const range = streetFit ? streetFit.range : loopFit ? loopFit.range : fullCity && streets ? cityFit(streets.width, streets.depth, aspect)
      : overview ? lapRange ?? overview.range : driverRange,
    setRange = overview ? setLapRange : setDriverRange,
    center = fullCity ? streets : pan === "streets" ? streetFit : pan === "loop" ? loopFit : pan === "follow" || pan === "city" ? null : pan ?? overview,
    px = center?.x ?? (harbor && !circular && !phoneMap ? 0 : x ?? 0),
    pz = center?.z ?? (harbor && !circular && !phoneMap ? 0 : z ?? 0),
    span = range * Math.max(1, aspect),
    depth = range / Math.min(1, aspect),
    extent = Math.max(span, depth),
    cell = extent / 2,
    cx = Math.floor(px / cell),
    cz = Math.floor(pz / cell);
  const mapUnit = size.width > 0 ? span / size.width : range / 390;
  const startName = inBay && plan ? departureName(plan.start, plan.homes) : "";
  const labels = reference && plan ? streetLabels(reference, { x: px, z: pz }, size.width, size.height,
    mapUnit, [...plan.homes, plan.start, ...plan.stops, ...(x === null || z === null ? [] : [{ x, z }])])
    : !loop && inBay && plan ? districtLabels(plan.revision, {x:px, z:pz},
    size.width, size.height, mapUnit, plan.homes, plan.start,
    x === null || z === null ? null : {x,z}, plan.stops.find(s => s.placeId === "point-loma-start"),
    plan.saturn) : [];
  const scaleBar = phoneMap && streets && size.width > 0 ? cityScale(mapUnit, size.width, mile) : null;
  const visibleRoads = useMemo(
    () =>
      graph.roads.filter(
        (r) =>
          Math.abs(r.x - (cx + 0.5) * cell) <= extent + r.hx &&
          Math.abs(r.z - (cz + 0.5) * cell) <= extent + r.hz,
      ),
    [graph, cx, cz, cell, extent],
  );
  function compareStreets(name: string) {
    if (!inBay || !streets) return;
    setGuide(null); setPlacesOpen(false); setNotice("");
    setComparison({ chart: streets, name }); setPan("streets");
  }
  function showPosition(point: CityPoint | "follow", distance = 600) {
    setComparison(null); setGuide(null); setPan(point); setRange(distance); setNotice("");
  }
  function zoom(factor: number, anchor?: CityPoint) {
    const maximum = phoneMap ? Math.max(12800, overview?.range ?? 0, streets?.range ?? 0) : 1600;
    const next = factor < 1 ? Math.max(150, range * factor) : Math.min(maximum, range * factor);
    if (anchor) {
      setPan({ x: anchor.x + (px - anchor.x) * next / range, z: anchor.z + (pz - anchor.z) * next / range });
    } else if (fullCity || loopFit || streetFit) setPan({ x: px, z: pz });
    else if (phoneMap && plan && !streets && pan === null && !overview) setPan("follow");
    setRange(next);
  }
  function markStop(stop: CityStop) {
    if (x === null || z === null || (tacticalMap && !tacticalInputAllowed())) return;
    set({ placeId: stop.placeId, x: stop.x, z: stop.z });
    setShowCircuit(false);
    const fit = Math.max(Math.abs(stop.x - x) / Math.max(1, aspect), Math.abs(stop.z - z) * Math.min(1, aspect));
    showPosition({ x: (x + stop.x) / 2, z: (z + stop.z) / 2 }, Math.max(300, fit * 1.25));
    if (placesOpen) {
      setPlacesOpen(false);
      placesButton.current?.focus({ preventScroll: true });
    }
  }
  const stopMarker = activeStop && circular ? projectMinimapContact(activeStop, px, pz, range, true) : null;
  const cityPin = !!streets && !hasRoads;
  const cityPosition = plan && x !== null && z !== null && plan.homes.length
    ? plan.homes.map(home => ({ home, distance: Math.hypot(home.x - x, home.z - z) }))
      .sort((a,b) => a.distance - b.distance)[0].home : null;
  function mapPoint(svg:SVGSVGElement,clientX:number,clientY:number){
    const matrix=svg.getScreenCTM();if(!matrix)return null;
    const p=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse());
    const u=(p.x-px+span/2)/span,v=(p.y-pz+depth/2)/depth;
    if(!Number.isFinite(u)||!Number.isFinite(v)||u<0||u>1||v<0||v>1||(circular&&(u-.5)**2+(v-.5)**2>.25))return null;
    return {x:p.x,z:p.y};
  }
  function selectPoint(point:{x:number;z:number},key:string|null){
    if(!map||key!==tacticalSession())return;
    if(!Number.isFinite(point.x)||!Number.isFinite(point.z))return;
    if(tacticalMap&&!tacticalInputAllowed())return;
    if (reference) {
      const name = streetAt(reference, point, mapUnit);
      if (name) compareStreets(name);
      return;
    }
    if (loop) {
      setGuide(null);
      if (loopFit) { setRange(range); setPan({ x: px, z: pz }); }
    }
    if (cityStops.length) {
      const closest = closestStops(cityStops, point)[0];
      if (Math.hypot(point.x - closest.x, point.z - closest.z) < Math.max(12 * mapUnit, range * .015)) {
        markStop(closest);
        return;
      }
    }
    if(!phoneMap&&key&&tacticalInputAllowed()){
      if(!placePersonalMapPing(point,key)){setNotice("WAIT BEFORE PINGING");return;}
      setNotice("PERSONAL PING · NOT SHARED");
    }else setNotice("");
    // The marker records the displayed map coordinate, including off-road clicks.
    // Road navigation still snaps to a known road, and never changes on an off-road miss.
    const p=directed?locateLane(directed,{...point,y:height??undefined}):nearestRoad(graph,point);
    if (cityPin && phoneMap) set(point);
    else if(p&&p.distance<=80)set(p.point);
    else if(!key || phoneMap)setNotice("SELECT A ROAD");
  }
  const nearby = !destination && x!==null && z!==null ? trails.find(t=>Math.hypot(t.x-x,t.z-z)<130) : undefined;
  const idlePrompt = !trial && !timing && modern && circular && map && hasRoads && x !== null && !destination && !notice && !nearby;
  return (
    <>
      <div ref={viewport} className="map-viewport" data-circular={circular}>
        <svg
          className="gps-map"
          viewBox={`${px - span / 2} ${pz - depth / 2} ${span} ${depth}`}
          role="img"
          aria-label={reference ? "Compare streets. Drag to pan or tap a dashed street to inspect it." : phoneMap && cityPin ? "City map. Drag to pan or tap to mark a location." : phoneMap ? "Road map. Drag to pan or tap a road to route." : "GPS map; tap to place a personal ping. Nearby roads also set a GPS destination."}
          onWheel={e => {
            if (!phoneMap || !streets || press.current || !e.deltaY) return;
            const point = mapPoint(e.currentTarget, e.clientX, e.clientY);
            if (point) zoom(e.deltaY > 0 ? 1.25 : .8, point);
          }}
          onPointerDown={e=>{
            if(press.current){press.current.cancelled=true;return;}
            if(e.button!==0||!e.isPrimary)return;
            const point=mapPoint(e.currentTarget,e.clientX,e.clientY);if(!point)return;
            press.current={id:e.pointerId,x:e.clientX,y:e.clientY,maxTravel:0,time:performance.now(),session:tacticalSession(),point,cancelled:false};
            e.currentTarget.setPointerCapture(e.pointerId);e.stopPropagation();
          }}
          onPointerMove={e=>{
            const p = press.current;
            if (!p || p.cancelled || p.id !== e.pointerId) return;
            p.maxTravel = Math.max(p.maxTravel, Math.hypot(e.clientX - p.x, e.clientY - p.y));
            if (!phoneMap || p.maxTravel < 8) return;
            const matrix = e.currentTarget.getScreenCTM();
            if (!matrix) return;
            const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
            if (fullCity || loopFit || streetFit) setRange(range);
            setPan({ x: px + p.point.x - point.x, z: pz + p.point.z - point.y });
          }}
          onPointerCancel={()=>{press.current=null;}}
          onLostPointerCapture={()=>{press.current=null;}}
          onPointerUp={e=>{
            const p=press.current;if(!p||p.id!==e.pointerId)return;press.current=null;
            const inside=!!mapPoint(e.currentTarget,e.clientX,e.clientY);
            if((!phoneMap || p.maxTravel < 8) && mapTapValid({durationMs:performance.now()-p.time,travelPx:Math.max(p.maxTravel,Math.hypot(e.clientX-p.x,e.clientY-p.y)),inside,cancelled:p.cancelled}))selectPoint(p.point,p.session);
            e.stopPropagation();
          }}
        >
          {harbor && <g fill="#41504f">{harbor.objects.filter(o=>o.piece==="coastal-land").map(o=><rect key={o.id}
             x={o.position[0]-o.size[0]/2} y={o.position[2]-o.size[2]/2} width={o.size[0]} height={o.size[2]}/>)}</g>}
          {reference && <g aria-label="Census street reference" pointerEvents="none" fill="none"
            stroke="#fbb97f" strokeLinejoin="round" strokeDasharray="6 4">
            {reference.lines.map((part, i) => <path key={i} d={part.d} vectorEffect="non-scaling-stroke"
              strokeWidth={part.deck ? 3.5 : 2}><title>{part.name}</title></path>)}
          </g>}
          {streets && <g aria-label="Free Drive streets" pointerEvents="none" stroke="#92afbd"
            fill="none" strokeLinecap={phoneMap && mapUnit > streets.step ? "square" : "butt"}
            strokeWidth={Math.max(streets.step + .4, phoneMap ? mapUnit * 1.5 : range / (circular ? 105 : 450))}>
            {streets.strips.map(strip => strip.z <= pz + depth / 2 && strip.z + 1000 + streets.step >= pz - depth / 2
              ? <path key={strip.z} d={strip.d}/> : null)}
          </g>}
          {loop && streets && <g aria-label="Bay Loop district pavement" pointerEvents="none"
            fill="none" stroke="#ffd07a" strokeWidth={Math.max(streets.step + .4, mapUnit * 1.5)}>
            {loop.map(mark => <path key={mark.name} d={mark.pavement} />)}
          </g>}
          <RoadLayer roads={visibleRoads} />
          {harbor && !gate && <HarborChart layout={harbor} range={range}/>}
          {showBuildings && (!phoneMap || extent <= 3200) && <BlockLayer boxes={buildings} x={(cx + .5) * cell} z={(cz + .5) * cell} radius={extent} />}
          {networkLines.road && <path d={networkLines.road} fill="none" stroke="#7a939e" strokeWidth=".8" pointerEvents="none"/>}
          {networkLines.trolley && <path d={networkLines.trolley} fill="none" stroke="#6bd9ba" strokeWidth="1.5" pointerEvents="none"/>}
          {trailLines && <g pointerEvents="none">
            <path d={trailLines} fill="none" stroke="#f2b965" strokeWidth={Math.max(2,range/165)} strokeLinecap="round"/>
            {trails.map(t=><circle key={t.trailId} cx={t.x} cy={t.z} fill="#ffdb93" stroke="#513820" strokeWidth={range/260} r={range/78}>
              <title>{t.name}</title></circle>)}
          </g>}
          {!circular && places.map(p=><circle key={p.placeId} cx={p.x} cy={p.z} r={range/140}
            fill="#c1edcc" stroke="#1e4636" strokeWidth={range/360} pointerEvents="none"><title>{p.name}</title></circle>)}
          {trial && <g pointerEvents="none" aria-label="La Jolla Summit time trial">
            <polyline points={summitLine} fill="none" stroke="#f6c65d" strokeWidth={Math.max(2,range/155)}/>
            {trial.course.gates.map((g,i)=><circle key={i} cx={g.point.x} cy={g.point.z} r={range/105}
              fill={i===trial.course.gates.length-1?"white":i===0?"#58d3aa":"#ffcd68"} stroke="#32453d" strokeWidth={range/400}>
              <title>{i===0?"Mount Soledad start":i===trial.course.gates.length-1?"La Jolla Shores finish":"Checkpoint "+i}</title></circle>)}
          </g>}
          {showCircuit && circuit && <g pointerEvents="none"><polyline points={courseLine} fill="none" stroke="#efb568" strokeWidth={range/140}/>
            {timing?.gates.slice(1).map((g,i)=><circle key={i} cx={g.point.x} cy={g.point.z} r={range/170}
              fill={lapReading.next===i+1?"#ffdf78":"#edb568"}><title>Gate {i+2}</title></circle>)}
            <circle cx={circuit.timing?.gates[0].point.x??circuit.points[0].x} cy={circuit.timing?.gates[0].point.z??circuit.points[0].z} r={range/110} fill="white"><title>{circuit.name} starting grid</title></circle></g>}
          {activeService && !circular && <g pointerEvents="none" aria-label={activeService.name}>
            <polyline points={serviceLine} fill="none" stroke="#e4ae60" strokeWidth={range/170} strokeLinejoin="round"/>
            {activeService.stops.map(({name, position})=><circle key={name} cx={position.point.x} cy={position.point.z}
              r={range/120} fill="#ffdb93" stroke="#513820" strokeWidth={range/360}><title>{name}</title></circle>)}
          </g>}
          {route && (
            <polyline
              points={route.points}
              stroke="#8ee7ff"
              strokeWidth={range / 90}
              fill="none"
              strokeLinejoin="round"
            />
          )}
          {nearbyGaps(gaps, x, height, z, range).map(gap => (
            <g key={gap.id} pointerEvents="none" role="img" aria-label="Broken guardrail"
              transform={`translate(${gap.x} ${gap.z}) scale(${range / (circular ? 35 : 65)})`}>
              <title>Broken guardrail</title>
              <path d="M0 -1.15L1 .8H-1Z" fill="#ffc45c" stroke="#322511" strokeWidth=".16" strokeLinejoin="round"/>
              <path d="M0 -.55V.14M0 .32V.55" stroke="#322511" strokeWidth=".23"/>
            </g>
          ))}
          {labels.length > 0 && <g aria-label={reference ? "Street names" : "Bay landmarks"} pointerEvents="none">
            {labels.map(l => <g key={l.name + l.z} transform={`translate(${l.x} ${l.z}) scale(${mapUnit})`}>
              <line x2={l.dx} y2={l.dy} stroke={reference ? "#fbb97f" : "#a4cddd"} strokeWidth="1" />
              <circle r="2.2" fill={reference ? "#fbb97f" : "#bde4f2"} stroke="#07121d"/>
              <text x={l.dx} y={l.dy} dominantBaseline="central" textAnchor={l.dx < 0 ? "end" : "start"}
                fontSize="12" fontWeight="600" fill={reference ? "#ffdab5" : l.name === "I-5" ? "#ffda95" : "#d1efff"}
                stroke="#07121d" strokeWidth="3.5" strokeLinejoin="round" paintOrder="stroke">{l.name}</text>
            </g>)}
          </g>}
          {plan && <g pointerEvents="none">
            {cityStops.map(stop => stop === activeStop ? null : <g key={stop.placeId}
              transform={`translate(${stop.x} ${stop.z}) scale(${mapUnit})`}>
              <title>{stop.name}</title>
              <circle r={stop.fuel ? 7 : 4} fill={stop.fuel ? "#95ebbb" : "#b9e5fa"} stroke="#07121d" strokeWidth="1.5"/>
              {stop.fuel && <text y="3.5" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#07121d">F</text>}
            </g>)}
            {plan.homes.map(home => <g key={home.name} aria-label={home.name + " garage"}
              transform={`translate(${home.x} ${home.z}) scale(${phoneMap ? mapUnit * 1.2 : range / (circular ? 175 : 390)})`}>
              <title>{home.name} garage</title>
              <path d="M-6 -1L0 -6L6 -1V5H-6Z" fill="#76dfb8" stroke="#102630" strokeWidth="1.2"/>
              <rect x="-3" y="0" width="6" height="4" fill="#102630"/>
              {!circular && !loop && <text x="0" y="-10" textAnchor="middle" fontSize="9" fill="white"
                stroke="#07121d" strokeWidth="3" paintOrder="stroke">{home.name}</text>}
            </g>)}
            <g aria-label="Drive start" transform={`translate(${plan.start.x} ${plan.start.z}) scale(${phoneMap ? mapUnit * 1.2 : range / (circular ? 175 : 390)})`}>
              <title>Drive start</title>
              <circle r="7" fill="none" stroke="#ffd07a" strokeWidth="1.5"/>
              {!circular && !loop && <text x="0" y="19" textAnchor="middle" fontSize="9" fill="#ffd07a" stroke="#07121d"
                strokeWidth="3" paintOrder="stroke">Start</text>}
            </g>
          </g>}
          {loop && <g aria-label="Bay Loop landmarks" pointerEvents="none">
            {loop.map((mark, i) => <g key={mark.name} transform={`translate(${mark.x} ${mark.z}) scale(${mapUnit})`}>
              <title>{(i + 1) + " · " + mark.name}</title>
              <line x2={mark.dx} y2={mark.dy} stroke="#ffd07a" strokeWidth="1.4" />
              <circle cx={mark.dx} cy={mark.dy} r="10" fill="#ffd07a" stroke="#07121d" strokeWidth="1.5" />
              <text x={mark.dx} y={mark.dy} textAnchor="middle" dominantBaseline="central"
                fontSize="13" fontWeight="800" fill="#07121d">{i + 1}</text>
            </g>)}
          </g>}
          {destination && (
            <circle
              cx={stopMarker?.x ?? destination.x}
              cy={stopMarker?.z ?? destination.z}
              r={phoneMap ? mapUnit * 7 : range / (activeStop && circular ? 36 : 65)}
              fill="#ffb75b"
              stroke={activeStop ? "#241809" : "none"} strokeWidth={phoneMap ? mapUnit : range / 300}
            >{activeStop && <title>{activeStop.name}</title>}</circle>
          )}
          {currentPing && <g pointerEvents="none" aria-label="Personal ping, not shared" transform={`translate(${currentPing.x} ${currentPing.z}) scale(${range/95})`}>
            <title>Personal ping · not shared</title><path d="M0 -8 6 -2 0 7 -6 -2Z" fill="var(--app-accent,#efb265)" stroke="#121212" strokeWidth="1.3"/><circle cy="-2" r="2" fill="#121212"/>
          </g>}
          {tacticalMap&&<g pointerEvents="none" aria-hidden="true" transform={`translate(${px-range/2+cursor.u*range} ${pz-depth/2+cursor.v*depth}) scale(${range/95})`} fill="none" stroke="var(--app-text,#fff)" strokeWidth="1.4"><circle r="4"/><path d="M-8 0h4m8 0h4M0 -8v4m0 8v4"/></g>}
          {objective && (
            <g
              transform={`translate(${objective.x} ${objective.z}) scale(${range / 100})`}
              aria-label="Mission objective marker"
            >
              <path
                d="M0 -2.5 2.5 0 0 2.5-2.5 0z"
                fill="#ffce70"
                stroke="#3b2811"
                strokeWidth=".6"
              />
            </g>
          )}
          {dispatch && <DispatchMarkers centerX={px} centerZ={pz} range={range} aspect={aspect} circular={circular} />}
          {x !== null && z !== null && <MapPlayerMarkers x={x} z={z} centerX={px} centerZ={pz} range={range} aspect={aspect} circular={circular}/> }
          {x !== null && z !== null && (
            <g
              aria-label="Your position and heading"
              transform={`translate(${x} ${z}) scale(${phoneMap && city ? mapUnit * 1.6 : range / (!circular && city ? 325 : 170)}) rotate(${180 - (yaw ?? 0)})`}
            >
              <path
                d="M0 -7L5 6 0 3-5 6z"
                fill="var(--gps-self, #e3fbff)"
                stroke="#061019"
                strokeWidth="1.5"
              />
            </g>
          )}
        </svg>
        {showTravel && travel && <MapTeleports session={travel.session} selected={travel.site}
          centerX={px} centerZ={pz} unit={mapUnit} width={size.width} height={size.height}
          choose={site=>{setTravel({session:travel.session,site:site.id});showPosition({x:site.x-span*.225,z:site.z},range);}}
          close={()=>setTravel(null)} finish={name=>{setTravel(null);showPosition("follow",280);setNotice(name);}}/>}
        <span className="map-north">N</span>
        {scaleBar && <span className="city-scale" aria-label={"Map scale · " + scaleBar.label}>
          {scaleBar.label}<span style={{ width: scaleBar.pixels }} />
        </span>}
        {phoneMap && (plan?.loading || plan?.retry) && <div className="city-load" role="status">
          {plan.loading ? "Loading city streets…" : <>Street overview unavailable
            <button type="button" onClick={plan.retry}>Retry</button></>}
        </div>}
        {!phoneMap && (dispatch ? <DispatchReadout x={x} z={z} miles={mile}><MissionReadout /></DispatchReadout> : <MissionReadout />)}
      </div>
      {harbor && !gate && !circular && !phoneMap && <small className="harbor-chart-key">F · FUEL ·  R · REPAIR ·  DARK SECTORS · UNSURVEYED</small>}
      {!circular && placesOpen && hasDirectory && <div className="gps-place-list" ref={directory} role="group" aria-label={cityStops.length ? "Nearby places" : "District places and routes"}
        onKeyDown={e=>{if (e.key==="Escape") {e.preventDefault();e.stopPropagation();setPlacesOpen(false);placesButton.current?.focus();}}}>
        {cityStops.length > 0 && <small className="city-stop-guide">Nearest first · Straight-line distance</small>}
        {x !== null && z !== null && cityStops.map(stop => <button type="button" key={stop.placeId}
          data-gps-place aria-pressed={stop === activeStop} onClick={() => markStop(stop)}>
          <small>{stop.fuel ? "Fuel" : "Street pin"} · {relativePosition({x,z}, stop, mile)}</small>
          {stop.name}
        </button>)}
        {services.map(route=><button key={route.id} type="button" data-gps-place aria-pressed={activeService?.id===route.id}
          onClick={()=>{
            if (tacticalMap && !tacticalInputAllowed()) return;
            set(serviceDestination(route, 0)); setNotice(""); setShowCircuit(false); setPan(null);setLapRange(undefined); setPlacesOpen(false);
            placesButton.current?.focus({preventScroll:true});
          }}><small>{route.vehicle}</small>{route.name}
          {route.minutes && <small>Planned every 15 min · :00, :15, :30, :45</small>}
        </button>)}
        {places.map(place=><button key={place.placeId} type="button" data-gps-place aria-pressed={activePlace?.placeId===place.placeId}
          onClick={()=>{
            if (tacticalMap && !tacticalInputAllowed()) return;
            set(place); setNotice(""); setShowCircuit(false); setPan(null);setLapRange(undefined); setPlacesOpen(false);
            placesButton.current?.focus({preventScroll:true});
          }}><small>{place.category}</small>{place.name}</button>)}
      </div>}
      <div className="gps-controls">
        {solo?.walking && !showTravel && <LongbedCall compact/>}
        {solo && <button type="button" data-teleports aria-expanded={showTravel} onClick={()=>{
          if (showTravel) { setTravel(null); return; }
          setPlacesOpen(false);
          const {sites} = solo.access;
          const fit = travelOverview(sites,aspect);
          showPosition({x:fit.x,z:fit.z},fit.range);
          const first = sites.find(s=>s.id==="palm-launch") ?? sites[0];
          setTravel({session:solo,site:first.id});
        }}>Test travel</button>}
        {phoneMap && streets && <button type="button" data-full-city aria-pressed={fullCity}
          onClick={() => { setTravel(null); setGuide(null); setComparison(null); setPlacesOpen(false); setPan("city"); setNotice(""); }}>Full map</button>}
        {inBay && streets?.bay && <button type="button" data-bay-loop aria-pressed={!!loop}
          onClick={() => {
            setPlacesOpen(false); setNotice("");
            setComparison(null);
            setGuide(loop ? null : { chart: streets, reverse: false });
            setPan(loop ? "city" : "loop");
          }}>Bay Loop</button>}
        {loop && guide && <button type="button" data-loop-direction aria-pressed={guide.reverse}
          aria-label="Reverse Bay Loop landmark order"
          onClick={() => { setGuide({ ...guide, reverse: !guide.reverse }); setPan("loop"); }}>Reverse</button>}
        {inBay && <button type="button" data-street-reference aria-pressed={!!reference}
          aria-label="Compare Barrio Logan streets and Coronado Bridge"
          onClick={() => {
            if (reference) showPosition({ x: px, z: pz }, range);
            else compareStreets("");
          }}>Streets</button>}
        {inBay && <button type="button" data-bay-view aria-label="Show Barrio Logan, Downtown edge, Coronado Bridge and I-5"
          onClick={() => { const area = bayView(aspect); setPlacesOpen(false); showPosition(area, area.range); }}>Bay</button>}
        {phoneMap && plan && <button type="button" data-follow-driver aria-pressed={pan === "follow"}
          onClick={() => { setPlacesOpen(false); showPosition("follow"); }}>Follow</button>}
        {!circular && hasDirectory && <button type="button" ref={placesButton} data-map-places aria-expanded={placesOpen}
          onClick={()=>{if (!tacticalMap || tacticalInputAllowed()) setPlacesOpen(!placesOpen);}}>{services.length ? (places.length ? "Places & routes" : "Routes") : "Places"}</button>}
        {fuel && <button type="button" data-nearest-fuel aria-label={"Nearest fuel · " + fuel.name}
          title={"Nearest fuel · " + fuel.name} onClick={() => markStop(fuel)}>Fuel</button>}
        {dispatch && !circular && <YardNavigation />}
        {!circular && summit && <button type="button" aria-pressed={!!trial} onClick={()=>{
          if(tacticalMap && !tacticalInputAllowed())return;
          if(trial)leaveSummitTrial();
          else if(map){setShowCircuit(false);setPan(null);setLapRange(undefined);setNotice("");armSummitTrial(summit,map);}
        }}>{trial?"Leave Summit trial":"Summit time trial"}</button>}
        {itinerary && <button type="button" aria-label={"Show "+itinerary.name} title={circuit?itinerary.name:"Circuit closed"} aria-pressed={showCircuit && !!circuit} disabled={!circuit} onClick={()=>{setPan(null);setLapRange(undefined);setShowCircuit(!showCircuit);}}>{circular?"⚑":"Circuit"}</button>}
        {!circular && nextTrail && <button type="button" ref={trailButton} data-map-trails
          aria-label={"Route to "+nextTrail.name}
          onClick={()=>{
            if (tacticalMap && !tacticalInputAllowed()) return;
            setNotice(""); setPan(null);setLapRange(undefined); setShowCircuit(false);
            set(nextTrail);
          }}>Trails</button>}
        {tacticalMap&&<button type="button" data-map-cursor aria-label="Place personal ping at map cursor" onClick={()=>selectPoint({x:px-range/2+cursor.u*range,z:pz-depth/2+cursor.v*depth},tacticalSession())}>PING</button>}
        {tacticalMap&&<button type="button" onClick={()=>{useTacticalStore.getState().clearPing();setNotice("");}}>CLEAR PING</button>}
        {phoneMap && plan && <>
          <button type="button" onClick={() => showPosition(plan.start)}>Start</button>
          {plan.homes.map(home => <button type="button" key={home.name} aria-label={"Show " + home.name + " garage"}
            onClick={() => showPosition(home)}>{home.name === "Imperial Beach" ? "IB" : "Logan"}</button>)}
        </>}
        {phoneMap ? !plan && <button type="button" onClick={() => { setPan("follow"); setNotice(""); }}>Center</button> :
        <button
          aria-label="GPS destination ahead"
          disabled={x === null || !hasRoads}
          onClick={() => {
            const a = ((yaw ?? 0) * Math.PI) / 180,
              ahead = {x:(x??px)+Math.sin(a)*250,z:(z??pz)+Math.cos(a)*250},
              p = directed?locateLane(directed,{...ahead,y:height??undefined}):nearestRoad(graph,ahead);
            if (p) set(p.point);
          }}
        >
          {circular ? "⌖" : "GPS"}
        </button>}
        <button aria-label="Clear GPS destination" onClick={() => { set(null); setNotice(""); }}>
          {circular ? "×" : phoneMap ? "Clear" : "CLEAR"}
        </button>
        <button
          data-tactical-zoom="in" aria-label="Map zoom in"
          onClick={() => zoom(.5)}
        >
          +
        </button>
        <button
          data-tactical-zoom="out" aria-label="Map zoom out"
          onClick={() => zoom(2)}
        >
          −
        </button>
      </div>
      {loop && <output className="gps-status city-loop-key">
        <strong>{guide?.reverse ? "Counterclockwise" : "Clockwise"} landmarks</strong>
        {loop.map((mark, i) => <span key={mark.name}><b>{i + 1}</b> {mark.name}</span>)}
      </output>}
      {reference && selected && <div className="gps-status city-reference-key" role="group" aria-label="Street comparison">
        <select value={selected.name} aria-label="Zoom to a street" onChange={e => compareStreets(e.target.value)}>
          <option value="">Streets + bridge</option>
          <option value="district">Barrio Logan</option>
          {referenceNames.map(name => <option key={name}>{name}</option>)}
        </select>
        <span><b>Installed pavement</b> <b>2025 Census</b> Dashed lines may be missing in game.</span>
      </div>}
      {!idlePrompt && !loop && !reference && <output className="gps-status" data-trails={trails.length ? "true" : undefined}>
        {notice || (trial && summitReadout(trial)) || (timing && lapReadout(lapReading,timing.gates.length)) ||
          (!map
            ? "MAP UNAVAILABLE"
            : activeStop && x !== null && z !== null
              ? circular ? relativePosition({x,z}, activeStop, mile)
                : activeStop.name + " · " + relativePosition({x,z}, activeStop, mile)
                  + (activeStop.fuel ? mile ? " · Stop within 39 ft for fuel" : " · Stop within 12 m for fuel" : "")
            : cityPin && x !== null && z !== null && destination
              ? "Pin · " + relativePosition({x,z}, destination, mile)
            : startName && fullCity && !destination && plan && x !== null && z !== null
              ? "Start · " + startName + "  /  " + relativePosition(plan.start, {x,z}, mile)
            : cityPosition && x !== null && z !== null && !destination
              ? (Math.hypot(x - cityPosition.x, z - cityPosition.z) < 120 ? cityPosition.name + " garage" :
                relativePosition(cityPosition, {x,z}, mile) + " of " + cityPosition.name)
            : !hasRoads
              ? "ROAD DATA UNAVAILABLE"
              : x === null
                ? "GPS UNAVAILABLE"
                : destination
                  ? serviceStatus ?? (activePlace ? activePlace.name+" · "+units : activeTrail ? activeTrail.name+" · "+units : units)
                  : nearby ? nearby.name+" · "+nearby.surface.toUpperCase() : trails.length && !circular ? "TRAILS · DIRT & SAND" : phoneMap ? "Tap a road to navigate" : "SELECT DESTINATION")}
      </output>}
    </>
  );
}
export const Minimap = memo(function Minimap({
  forceExpanded = false, tacticalMap = false, phoneMap = false,
}: {
  forceExpanded?: boolean; tacticalMap?: boolean; phoneMap?: boolean;
}) {
  const visible = usePreferencesStore((s) => s.hudGroups.minimap);
  const expanded = useHudPanelsStore((s) => s.map);
  const scale = usePreferencesStore((s) => s.minimapScale);
  const open = forceExpanded || expanded;
  if (!visible && !forceExpanded) return null;
  return (
    <section
      className={`hud-minimap ${forceExpanded ? "map-full" : ""}`}
      data-hud-group="minimap"
      data-expanded={open}
      style={
        forceExpanded
          ? undefined
          : ({ "--minimap-scale": scale } as CSSProperties)
      }
      aria-label="Minimap and GPS"
    >
      <div className="map-rim">
        {!forceExpanded && (
          <button
            type="button"
            className="map-toggle"
            title={open ? "Minimize map" : "Open map"}
            aria-label={open ? "Minimize map" : "Open map"}
            aria-expanded={open}
            onClick={() => useHudPanelsStore.getState().toggle("map")}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              {open ? (
                <path d="M4 10h6V4M20 14h-6v6M4 4l6 6m10 10-6-6" />
              ) : (
                <>
                  <circle cx="12" cy="12" r="9" />
                  <path d="m14 5 2 10-10 3 8-13Z" />
                </>
              )}
            </svg>
          </button>
        )}
        <MatchClock />
      </div>
      {open && <MapContent circular={!forceExpanded} tacticalMap={tacticalMap} phoneMap={phoneMap} />}
    </section>
  );
});

/** The head-unit glance uses the same installed roads, route and mission source.
 * Its enclosing console button opens the full map; this copy owns no input. */
export const ConsoleNavigationGlance = memo(function ConsoleNavigationGlance() {
  return <div className="console-navigation-glance" aria-hidden="true" inert>
    <MapContent circular />
  </div>;
});
