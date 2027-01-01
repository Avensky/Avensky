import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildCoronadoIslandRoute, islandStreets } from "../../worldBuilder/roads/coronadoIsland.ts";
import { coronadoCoastOutline, coronadoCoastStops } from "../../worldBuilder/roads/coronadoCoast.ts";
import { hotelDel } from "../../worldBuilder/roads/hotelDel.ts";
import trace from "../../worldBuilder/roads/coronadoTrace.json" with { type: "json" };
import { strandWaterRings } from "../../worldBuilder/roads/strandShore.ts";
import HotelDelElevation from "./HotelDelElevation.tsx";
import "./coronadoIslandCheck.css";

type Mode = "Intersections" | "Coastline" | "Hotel del";
type Direction = "toBridge" | "fromBridge";
type Point = readonly number[];
type MapStop = {name: string; point: Point};
type RoadLabel = {name:string; x:number; y:number; cost:number};
const modes: Mode[] = ["Intersections", "Coastline", "Hotel del"];
const coords = (points: readonly Point[]) => points.map(p => p.join(",")).join(" ");
const polygon = (ring: readonly Point[]) => "M" + ring.map(p => p.join(",")).join("L") + "Z";
const shoreline = strandWaterRings.map(polygon).join("");
const hotelFootprint = polygon(hotelDel.footprint) + polygon(hotelDel.courtyard);
const bridge = coords(trace.bridge);
const coastOutline = coords(coronadoCoastOutline);
const mapStreets = islandStreets.map(s => ({name:s.name, path:coords(s.points)}));
const geography = [
  {name: "Pacific Ocean", point: [-3550, 4220]},
  {name: "San Diego Bay", point: [-2360, 660]},
  {name: "Glorietta Bay", point: [-740, 4020]},
];

function frame(points: readonly Point[]) {
  const xs = points.map(([x]) => x), zs = points.map(([,z]) => z);
  const west = Math.min(...xs), east = Math.max(...xs);
  const north = Math.min(...zs), south = Math.max(...zs);
  return {x: (west + east) / 2, z: (north + south) / 2, width: east - west, height: south - north};
}

// Positions are measured on the selected carriageway. One-way arrows follow
// the bend into 4th or the separate return through Pomona and 3rd.
function routeArrows(points: Point[], spacing: number) {
  const arrows: {point: Point; angle: number}[] = [];
  let distance = 0, next = spacing / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1], b = points[i];
    const dx = b[0]-a[0], dz = b[1]-a[1], step = Math.hypot(dx,dz);
    if (!step) continue;
    while (next < distance + step) {
      const t = (next-distance)/step;
      arrows.push({point:[a[0]+t*dx, a[1]+t*dz], angle:Math.atan2(dx,-dz)*180/Math.PI});
      next += spacing;
    }
    distance += step;
  }
  return arrows;
}

function MapButton({x, y, label, onClick, children}: {
  x:number; y:number; label:string; onClick:()=>void; children: ReactNode;
}) {
  return <g className="ci-pin" role="button" tabIndex={0} aria-label={label}
    transform={`translate(${x} ${y})`} onClick={onClick} onKeyDown={e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); }
    }}>
    <title>{label}</title><circle className="ci-hit" r="10" fill="transparent"/>{children}
  </g>;
}

function IslandMap({mode, route, stops, index, choose, showHotel, close, setClose}: {
  mode: Mode; route: ReturnType<typeof buildCoronadoIslandRoute>; stops: readonly MapStop[];
  index:number; choose:(index:number)=>void; showHotel:()=>void; close:boolean; setClose:(v:boolean)=>void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({width: 550, height: 430});
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      if (width > 0 && height > 0) setSize({width, height});
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const coast = mode === "Coastline";
  const extent = useMemo(() => frame(coast ?
    [...coronadoCoastOutline, ...trace.bridge] : [...route.points, hotelDel.point]), [coast, route]);
  const {width, height} = size;
  const stop = stops[index];
  const fit = Math.min(width / (extent.width * 1.13 + 220), height / (extent.height * 1.13 + 220));
  const scale = close ? Math.min(width, height) / (coast ? 1000 : 320) : fit;
  const cx = close ? stop.point[0] : extent.x, cz = close ? stop.point[1] : extent.z;
  const px = (x:number) => (x - cx) * scale + width / 2;
  const py = (z:number) => (z - cz) * scale + height / 2;
  const visible = (p: Point) => px(p[0]) > 8 && px(p[0]) < width-8 && py(p[1]) > 8 && py(p[1]) < height-8;
  // Label the street geometry in the local view. Keep the selected pin,
  // zoom control and perimeter clear and show each street name only once.
  const labels: RoadLabel[] = [];
  if (close && !coast) {
    const candidates: RoadLabel[] = [];
    for (const street of islandStreets) {
      for (let i = 1; i < street.points.length; i++) {
        const a = street.points[i-1], b = street.points[i];
        const ax = px(a[0]), ay = py(a[1]), bx = px(b[0]), by = py(b[1]);
        const dx = bx-ax, dy = by-ay, length2 = dx*dx+dy*dy;
        if (!length2) continue;
        // Place the name close to this visible portion even on long edges.
        const t = Math.max(.05,Math.min(.95, ((width*.68-ax)*dx+(height*.72-ay)*dy)/length2));
        const x = ax+t*dx, y = ay+t*dy;
        if (x < 45 || x > width-45 || y < 66 || y > height-40) continue;
        const distance = Math.hypot(x-width/2,y-height/2);
        if (distance < 65) continue;
        candidates.push({name:street.name,x,y,cost:Math.abs(distance-105)});
      }
    }
    candidates.sort((a,b)=>a.cost-b.cost);
    for (const candidate of candidates) {
      if (labels.some(s => s.name === candidate.name ||
        (Math.abs(s.x-candidate.x) < 95 && Math.abs(s.y-candidate.y) < 22))) continue;
      labels.push(candidate);
      if (labels.length === 4) break;
    }
  }
  const metre = [20, 50, 100, 200, 500, 1000, 2000].filter(m => m * scale < 88).at(-1) ?? 10;
  const arrows = useMemo(() => routeArrows(route.points, close ? 65 : 540), [route, close]);
  const selectedX = px(stop.point[0]), selectedY = py(stop.point[1]);
  const selectedOnLeft = selectedX < width / 2;
  const labelWidth = Math.min(width-18, stop.name.length * 7.1 + 8);
  const labelX = selectedOnLeft ? Math.max(9, Math.min(width-labelWidth-9, selectedX+14)) :
    Math.max(labelWidth+9, Math.min(width-9, selectedX-14));
  const labelY = Math.max(70, Math.min(height-48, selectedY-10));
  return <div className="ci-map" ref={box}>
    <svg className="ci-chart" viewBox={`0 0 ${width} ${height}`} aria-label={coast ? "North-up shoreline review of Coronado" : "North-up intersection map of Orange Avenue and the bridge landing"} role="group">
      <g transform={`translate(${width/2} ${height/2}) scale(${scale}) translate(${-cx} ${-cz})`}>
        <path d={shoreline} fillRule="evenodd" className="ci-water"/>
        {mapStreets.map((street,i) => <polyline key={i} className="ci-street" points={street.path}><title>{street.name}</title></polyline>)}
        <polyline points={bridge} className="ci-bridge"><title>San Diego–Coronado Bridge</title></polyline>
        <polyline points={coords(route.points)} className="ci-route-shadow"/>
        <polyline points={coords(route.points)} className="ci-route" opacity={coast ? .45 : 1}/>
        {coast && <polyline className="ci-shore-outline" points={coastOutline}/>}
        <path className="ci-hotel-footprint" d={hotelFootprint} fillRule="evenodd"/>
      </g>
      {labels.map(label => <text key={label.name} className="ci-street-label" textAnchor="middle"
        x={label.x} y={label.y-5} pointerEvents="none">{label.name}</text>)}
      {!coast && arrows.filter(a => visible(a.point)).map((a,i) => <path key={i} className="ci-heading"
        transform={`translate(${px(a.point[0])} ${py(a.point[1])}) rotate(${a.angle})`}
        d="M0 -5 4.5 4 0 2 -4.5 4Z"/>)}
      {coast && !close && geography.filter(s => visible(s.point)).map(s =>
        <text className="ci-water-label" key={s.name} x={px(s.point[0])} y={py(s.point[1])} textAnchor="middle">{s.name}</text>)}
      {stops.map((s,i) => visible(s.point) && <MapButton key={i} x={px(s.point[0])} y={py(s.point[1])}
        label={s.name} onClick={() => choose(i)}>
        <circle r={i === index ? 6 : 3.5} className={i === index ? "ci-marker active" : !coast && route.stops[i]?.signal ? "ci-marker signal" : "ci-marker"}/>
      </MapButton>)}
      {visible(hotelDel.point) && <MapButton x={px(hotelDel.point[0])} y={py(hotelDel.point[1])}
        label="Hotel del Coronado on the map" onClick={showHotel}>
        <path d="M0 -7 6 4 0 1 -6 4Z" className="ci-hotel-pin"/>
      </MapButton>}
      {visible(stop.point) && <g pointerEvents="none">
        <circle cx={selectedX} cy={selectedY} r="10" className="ci-focus"/>
        <text className="ci-map-label" x={labelX}
          y={labelY} textAnchor={selectedOnLeft ? "start" : "end"}>{stop.name}</text>
      </g>}
      <g className="ci-compass" transform={`translate(${width-23} 25)`} aria-hidden="true"><text textAnchor="middle">N</text><path d="M0 6 5 21 0 18 -5 21Z"/></g>
      <g className="ci-map-scale" transform={`translate(18 ${height-16})`} aria-hidden="true">
        <path d={`M0 -5V0H${metre*scale}V-5`}/><text y="-9">{metre >= 1000 ? (metre/1000)+" km" : metre+" m"}</text>
      </g>
    </svg>
    <button className="ci-zoom" type="button" aria-pressed={close} onClick={() => setClose(!close)}>
      {close ? (coast ? "Island overview" : "Route overview") : (coast ? "Shore detail" : "Street detail")}
    </button>
  </div>;
}

export default function CoronadoIslandCheck() {
  const [mode, setMode] = useState<Mode>("Intersections");
  const [direction, setDirection] = useState<Direction>("toBridge");
  const [roadIndex, setRoad] = useState(0), [coastIndex, setCoast] = useState(0), [featureIndex, setFeature] = useState(0);
  const [close, setClose] = useState(false);
  const route = useMemo(() => buildCoronadoIslandRoute(direction), [direction]);
  const coast = mode === "Coastline", hotel = mode === "Hotel del";
  const stops = hotel ? hotelDel.features : coast ? coronadoCoastStops : route.stops;
  const index = hotel ? featureIndex : coast ? coastIndex : roadIndex, stop = stops[index];
  const change = hotel ? setFeature : coast ? setCoast : setRoad;
  const roadStop = route.stops[roadIndex];
  const upcoming = route.stops[roadIndex+1];
  const extraStreets = roadStop.streets.slice(2).join(" and ");
  function choose(i:number) {
    change(i);
    if (mode === "Intersections") setClose(true);
  }
  function openMode(next:Mode) {
    setMode(next);
    setClose(false);
  }
  function locateHotel() {
    setRoad(route.stops.findIndex(s => s.id === "orange-adella"));
    setMode("Intersections");
    setClose(true);
  }
  const besideHotel = coast ? coastIndex === 0 : ["orange-del-sol","orange-adella"].includes(roadStop.id);
  const title = hotel ? "Hotel del Coronado" : coast ? "Island shoreline" : "Orange Avenue";
  return <main className="coronado-review" data-coronado="local">
    <header className="ci-header"><div><span>Coronado</span><h1>{title}</h1></div>
      <a href="#reviews" aria-label="Close island review">×</a></header>
    <nav className="ci-modes" aria-label="Island review">
      {modes.map(tab => <button key={tab} aria-pressed={mode === tab} onClick={() => openMode(tab)}>{tab}</button>)}
      <a href="#coronado-streets">Street network</a>
    </nav>
    {hotel ? <div className="ci-elevation"><HotelDelElevation featureIndex={featureIndex}/></div> :
      <IslandMap mode={mode} route={route} stops={coast ? coronadoCoastStops : route.stops} index={index}
        choose={choose} showHotel={() => openMode("Hotel del")} close={close} setClose={setClose}/>}
    <section className="ci-panel" aria-label="Selected stop">
      {!hotel && !coast && <div className="ci-directions" role="group" aria-label="Travel direction">
        {(["toBridge","fromBridge"] as const).map(id => <button key={id} aria-pressed={direction === id}
          onClick={() => {if (id !== direction) {setDirection(id); setRoad(0); setClose(false);}}}>
          {id === "toBridge" ? "To the bridge" : "From the bridge"}</button>)}
      </div>}
      <div className="ci-progress"><span>{hotel ? "Hotel feature" : coast ? "Shoreline stop" : "Route stop"} {index+1} of {stops.length}</span>
        {!hotel && !coast && <span>{(roadStop.distanceM / 1000).toFixed(2)} km</span>}</div>
      <div className="ci-progress-line" aria-hidden="true"><i style={{width: (index+1)*100/stops.length+"%"}}/></div>
      <div className="ci-stop" aria-live="polite" aria-atomic="true">
        <h2>{stop.name}</h2>
        <p>{hotel ? hotelDel.features[index].detail : coast ? coronadoCoastStops[index].detail :
          roadStop.note || (extraStreets ? extraStreets+" also joins this intersection." : upcoming ? Math.round(upcoming.distanceM-roadStop.distanceM)+" m to "+upcoming.name+"." : "")}</p>
        {!hotel && !coast && roadStop.streets.length>1 && <small className={roadStop.signal ? "ci-control" : "ci-unconfirmed"}>
          {roadStop.signal ? <><i/> Documented traffic signal</> : "Signal and lane layout to verify"}</small>}
      </div>
      {hotel ? <button className="ci-place-link" onClick={locateHotel}>Locate on Orange Avenue</button> :
        besideHotel && <button className="ci-place-link" onClick={() => openMode("Hotel del")}>Explore Hotel del Coronado</button>}
      <nav className="ci-steps" aria-label="Step through stops">
        <button disabled={index === 0} aria-label="Previous stop" onClick={() => choose(index-1)}>←</button>
        <button aria-label={index+1 < stops.length ? "Next stop" : "Return to first stop"} onClick={() => choose(index+1 < stops.length ? index+1 : 0)}>
          {index+1 < stops.length ? "Next · "+stops[index+1].name : "Back to first stop"} <span aria-hidden="true">→</span></button>
      </nav>
      <footer><a href="#strand-north">Silver Strand route</a><span>{hotel ? "Architectural study" : coast ? "Mapped waterline" : "Village drive unverified"}</span></footer>
    </section>
  </main>;
}
