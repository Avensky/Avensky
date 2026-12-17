import { useReverseGuide } from "../../game/hub/useReverseGuide";
import { memo, type ReactNode } from "react";
import { dispatchDestination, inTowYard } from "../../navigation/dispatchDestination";
import { selectDispatchPatrol, selectDispatchTarget, useDispatchStore } from "../../store/missions/dispatchStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { towYard } from "../../world/towYard";
import { projectMinimapContact } from "./minimapContacts";

type Position = readonly [number, number, number];
type View = { range: number; centerX: number; centerZ: number; circular: boolean; aspect?: number; survey?: boolean };
const colors = { rideshare: "#c3abff", vehicle: "#80dbfc", yard: "#f7bc62", patrol: "#ffde77", rescue: "#ff9365", freight: "#59eed5" };
const icons = {
  rideshare: "M0-3a1.35 1.35 0 1 1 0 2.7A1.35 1.35 0 0 1 0-3ZM-2.5 2.8v-.65a2.5 2.5 0 0 1 5 0v.65Z",
  vehicle: "M-3 0-2-1.6H1.2L2.4-.3 3 .2V1.6H2V2.2H1V1.6H-1.5V2.2H-2.5V1.6H-3Z",
  yard: "M-3 2.5V-1L0-3L3-1V2.5H1.4V0H-1.4V2.5Z",
  patrol: "M-3-2H.25V-1H2L3 .4V1.5H-3Z M-2 1v1.5 M2 1v1.5",
  rescue: "M-1-3H1V-1H3V1H1V3H-1V1H-3V-1H-1Z",
  freight: "M0-3 3-1.5 0 0-3-1.5ZM-3-.6-.45.75V3L-3 1.6ZM3-.6.45.75V3L3 1.6Z",
};

// Only the dispatcher’s assignment is projected to the rim. The survey
// overlay uses real coordinates inside its existing discovery mask.
function Pin({ view, kind, label, position, active }: {
  view: View; kind: keyof typeof colors; label: string; position: Position; active: boolean;
}) {
  const [x, , z] = position;
  const { range, centerX, centerZ, circular, survey } = view;
  const pin = survey ? { x, z, edge: false } :
    projectMinimapContact({ x, z }, centerX, centerZ, range * (circular ? .80 : .9), circular, view.aspect);
  if (!pin || (pin.edge && !active)) return null;
  const bearing = Math.atan2(z - centerZ, x - centerX) * 180 / Math.PI;
  const size = range / (survey ? 250 : circular ? 85 : 145);
  return <g data-dispatch={kind} data-edge={pin.edge} aria-label={label}
    transform={`translate(${pin.x} ${pin.z}) scale(${size})`}>
    <title>{label}{pin.edge ? " · beyond map edge" : ""}</title>
    <circle r="4.6" fill="#081921" stroke={colors[kind]} strokeWidth=".85" />
    <path d={icons[kind]} fill={colors[kind]} stroke={colors[kind]} strokeWidth={kind === "patrol" ? ".75" : ".1"}/>
    {pin.edge && <path d="M5.6-2.6 8.5 0 5.6 2.6Z" fill={colors[kind]} transform={`rotate(${bearing})`}/>}
  </g>;
}

const YardPlan = memo(function YardPlan() {
  const { center: [x, , z], size: [w, d], entrance: [gx, , gz], gateWidth,
    office: [ox, , oz], officeSize: [ow, od], load: [lx, , lz], bays } = towYard;
  return <g aria-label="Tow yard plan">
    <title>Harbor Tow Yard · enter from South Avenue</title>
    <path d={`M${gx - gateWidth/2} ${gz}H${x-w/2}V${z-d/2}h${w}v${d}H${gx + gateWidth/2}`}
      fill="#2a383e" stroke={colors.yard} strokeWidth="1" />
    <path d={`M${gx-3} ${gz-4}l3-4 3 4`} stroke={colors.yard} strokeWidth="1.4" fill="none" />
    <g fontSize="4.5" textAnchor="middle" fontWeight="bold" fill="white">
      {bays.map(([bx, , bz], i) => <g key={i} aria-label={`Recovery bay ${i+1}`}>
        <rect x={bx-3.5} y={bz-6} width="7" height="12" fill="none" stroke="#d7e6ec" strokeWidth=".5" />
        <text x={bx} y={bz+1.5}>{i+1}</text>
      </g>)}
      <rect x={ox-ow/2} y={oz-od/2} width={ow} height={od} fill={colors.yard} />
      <text x={ox} y={oz+1.5} fill="#14222a" fontSize="3.3">OFFICE</text>
      <rect x={lx-6} y={lz-6} width="12" height="12" fill="#173c39" stroke={colors.freight} />
      <text x={lx} y={lz+1.3} fontSize="3.5" fill={colors.freight}>LOAD</text>
    </g>
  </g>;
});

export function DispatchMarkers(view: View) {
  const target = useDispatchStore(selectDispatchTarget);
  const patrol = useDispatchStore(selectDispatchPatrol);
  const near = view.range <= (view.survey ? 620 : view.circular ? 180 : 300);
  const activeYard = target && inTowYard(target.position);
  return <g pointerEvents="none" aria-label="Harbor dispatch">
    {near && <YardPlan />}
    {!near && !activeYard && <Pin view={view} position={towYard.center} kind="yard" label="Harbor Tow Yard" active={false} />}
    {target && <Pin view={view} position={target.position} kind={target.kind} label={target.label} active />}
    {patrol && <Pin view={view} position={patrol.position} kind="patrol" label={`Tow truck · ETA ${patrol.eta}s`} active />}
  </g>;
}

function distance(position: Position, x: number | null, z: number | null, miles: boolean) {
  if (x === null || z === null) return "";
  const m = Math.hypot(position[0]-x, position[2]-z);
  if (miles) return m >= 1609 ? `${(m/1609.344).toFixed(1)} mi` : `${Math.round(m*3.28084)} ft`;
  return m >= 1000 ? `${(m/1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

// This readout never mutates mission or personal GPS state. Distances show
// straight-line range to the actual vehicle/bay, separate from road routing.
export function DispatchReadout({ x, z, miles, children }: {
  x: number | null; z: number | null; miles: boolean; children: ReactNode;
}) {
  const target = useDispatchStore(selectDispatchTarget);
  const patrol = useDispatchStore(selectDispatchPatrol);
  const dock = useReverseGuide();
  if (dock && !patrol) return <div className="map-mission" aria-label="Reverse guidance">
    <strong>{dock.title}</strong><span>{dock.instruction}</span>
  </div>;
  const focus = patrol ?? target;
  if (!focus) return children;
  const title = patrol ? `Tow · ${Math.ceil(patrol.eta)}s` : target?.label;
  const range = distance(focus.position, x, z, miles);
  return <div className="map-mission" aria-label="Dispatch guidance">
    <strong>{title}</strong>
    {range && <span>{range} direct</span>}
  </div>;
}

export function YardNavigation() {
  return <button type="button" aria-label="Route to Harbor Tow Yard entrance"
    onClick={() => useNavigationStore.getState().setDestination(dispatchDestination(towYard.entrance))}>
    Tow yard
  </button>;
}
