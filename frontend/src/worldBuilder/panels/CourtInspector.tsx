import { useState } from "react";
import type { Bay, Court } from "../generation/regionalCourts";
import { frontParking, parkingCount, storey } from "../generation/courtGeometry";
import { WorldButton } from "../components/WorldEditorChrome";

export function CourtInspector({ site, bays }: { site: Court; bays: Bay[] }) {
  const [selected, select] = useState(bays[0]);
  const level = selected.level;
  const half = site.rows[0].length * 6, edge = site.rows.length * 12 - 6;
  const count = frontParking(site);
  const cinema = site.id === "sd-chula-vista-center";
  const floor = bays.filter(b => b.level === level);
  const width = half * 2, height = level ? 28 : edge + (cinema ? 76 : 34);
  const left = -half - (cinema ? 16 : 6), top = cinema && !level ? -57 : -15;
  const hasRamp = site.upper.length > 0;
  const label = (n: number) => n === 0 ? "Ground" : "L" + n;
  return <>
    <div className="ww-route-summary"><strong>{site.title}</strong>
      <span>{bays.length} units · {parkingCount(site)} surface bays</span></div>
    {hasRamp && <div className="ww-route-steps">
      {[0, ...site.upper.map((_, i) => i + 1)].map(n =>
        <WorldButton key={n} selected={n === level} onPress={() => select(bays.find(b => b.level === n)!)}>
          {label(n)}
        </WorldButton>)}
    </div>}
    <svg width="100%" style={{ flexShrink: 0 }} viewBox={[left, top, -left * 2, height].join(" ")}
      role="img" aria-label={site.name + " " + label(level) + " plan, highlighting " + selected.tenant}>
      <rect x={left} y={top} width={-left * 2} height={height} fill="#172732"/>
      {level === 0 ? <>
        {cinema && <>
          <path d="M-57 -56H57V84H47V-16H-47V84H-57Z" fill="#425564"/>
          <path d="M-47 -16H47V-14H-42V-10H-47Z" fill="#d3c3a8"/>
          {[-53, -39, -33, -19].map(z => <g key={z}>{[-1, 1].map(side => <g key={side}>
            {Array.from({ length: 14 }, (_, n) => <path key={n} stroke="#b3c6c8" strokeWidth={.26}
              d={"M" + side * (3 + n * 3) + " " + (z - 2.9) + "v5.8"}/>)}
          </g>)}</g>)}
          <path d="M0 -55v39" stroke="white" strokeWidth={4} strokeDasharray=".5 .75"/>
        </>}
        <rect x={-half} y={-6} width={width} height={edge + 6} fill="#f2e8d4"/>
        {hasRamp && <rect x={-half - 5} y={-10} width={5} height={edge + 10} fill="#d3c3a8"/>}
        <rect x={-half - 5} y={edge} width={width + 10} height={4} fill="#d3c3a8"/>
        <rect x={-half - 5} y={edge + 4} width={width + 10} height={14} fill="#425564"/>
        {[-1, 1].map(side => <g key={side}>
          {Array.from({ length: count / 2 + 1 }, (_, i) => <path key={i} stroke="#b3c6c8"
            strokeWidth={.26} d={"M" + side * (3 + i * 3) + " " + (edge + 4) + "v6"}/>)}
        </g>)}
        <path d={"M0 " + (edge + 5) + "v12"} stroke="white" strokeWidth={4} strokeDasharray=".5 .7"/>
        {site.rows.map((row, r) => [...row].map((key, c) => {
          const x = c * 12 - half + 6, z = r * 12;
          if (!"o+:~".includes(key)) return null;
          return <g key={r + "-" + c} transform={"translate(" + x + " " + z + ")"}>
            {"+:".includes(key) && <rect x={-6} y={-6} width={12} height={12} fill="#c6d3ce"/>}
            {key !== "+" && <rect x={-2.8} y={-2 + (hasRamp && r === 1 ? 1.4 : 0)} width={5.6}
              height={4} rx={1} fill={key === "~" ? "#259fb8" : "#447f5d"}/>}
          </g>;
        }))}
      </> : <>
        <rect x={-half} y={6} width={width} height={4} fill="#f2e8d4"/>
        <rect x={level === 1 ? half : -half - 5} y={-14} width={5} height={24} fill="#f2e8d4"/>
      </>}
      {site.parkingRamp && level === 0 && <>
        <rect x={half} y={10} width={5} height={edge - 10} fill="#ddad68"/>
        <path d={"M" + (half + 2.5) + " " + (edge - 2) + "V12l-1.2 3m1.2 -3l1.2 3"}
          stroke="#593e27" strokeWidth={.5} fill="none"/>
      </>}
      {site.parkingRamp && level === 1 &&
        <path d={"M" + (half + 2.5) + " 13v-6l-1.3 3m1.3 -3l1.3 3"} stroke="#98662c" strokeWidth={.7} fill="none"/>}
      {hasRamp && site.upper.map((_, i) => Math.abs(level - i - .5) < 1 &&
        <g key={i} transform={"translate(0 " + (-8 - i * 4) + ") scale(" + (i ? -1 : 1) + " 1)"}>
          <rect x={-half} y={-2} width={width} height={4} fill="#ddad68"/>
          <path d={"M-" + (half - 2) + " 0H" + (half - 2) + "l-3 -1.1m3 1.1l-3 1.1"} stroke="#593e27" strokeWidth={.5} fill="none"/>
        </g>)}
      {floor.map((bay, i) => <g key={bay.id} transform={"translate(" + bay.x + " " + bay.z + ")"}>
        <rect x={-bay.span * 6 + .3} y={-5.7} width={12 * bay.span - .6} height={11.4}
          fill={selected === bay ? "#ffcf52" : site.accent}/>
        <path transform={"rotate(" + -bay.yaw + ")"} d="M-1.6 6h3.2v-1.4h-3.2Z" fill="white"/>
        <text y={1.55} fontSize={4.6} fontWeight="bold" textAnchor="middle"
          fill={selected === bay ? "#172732" : "white"}>{i + 1}</text>
      </g>)}
    </svg>
    <label className="ww-route-field">Directory · {label(level)} · {+(level * storey).toFixed(1)} m
      <select value={selected.id} onChange={e => select(floor.find(b => b.id === e.target.value)!)}>
        {floor.map((b, i) => <option key={b.id} value={b.id}>{i + 1}. {b.tenant} · {b.category}</option>)}
      </select>
    </label>
    <p className="ww-route-note">{site.signature[1]} · {label(bays.find(b => b.tenant === site.signature[1])?.level ?? 0)} · {site.landmark} court</p>
    <p className="ww-route-note">White marks show open entrances.{site.parkingRamp
      ? " Take the right ramp from parking for the shortest gallery walk. The left path leads to the rear ramp."
      : hasRamp && " Arrows follow the ramps up from the left side of the parking lot."} This is a local design study. Check grade and road access before placement.</p>
  </>;
}
