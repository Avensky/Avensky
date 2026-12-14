import { useEffect, useId, useRef, useState } from "react";
import { HARBOR_WORKSHOP_LAYOUT, HARBOR_WORKSHOP_LIFTS_LAYOUT } from "../../game/preview/harborWorkshopLayout";
import { garageFixture } from "../../game/preview/garageFixtureModels";
import { GarageShopArtwork } from "./GarageShopArtwork";
import {
  DEFAULT_GARAGE_LAYOUT, GARAGE_FLOOR_BOUNDS, GARAGE_PROP_IDS, garageObjectIds, garagePose, garagePropFootprint, type GaragePropId,
} from "../../game/preview/garageServiceLayout";

export type GarageArtworkKind = GaragePropId | "add" | "edit" | "layout" | "utilities" |
  "floor" | "lighting" | "neon" | "reflections" | "theme" | "harbor-workshop" | "harbor-workshop-lifts";

function portraitSubject(kind: GarageArtworkKind): GaragePropId | null {
  if (kind === "add") return "toolbox";
  if (kind === "edit") return "lockers";
  return GARAGE_PROP_IDS.includes(kind as GaragePropId) ? kind as GaragePropId : null;
}

/** One inert picture per tile. Visible furnishing cards share cached stills;
 * scrolling never creates a canvas or starts a continuous renderer. */
export function GarageTileArtwork({ kind }: { kind: GarageArtworkKind }) {
  const host = useRef<HTMLSpanElement>(null);
  const prop = portraitSubject(kind);
  const fixture = prop ? garageFixture(prop) : undefined;
  const [portrait, setPortrait] = useState<{ prop: GaragePropId; image: string } | null>(null);
  useEffect(() => {
    const element = host.current;
    if (!prop || fixture || !element || (!window.WebGLRenderingContext && !window.WebGL2RenderingContext)) return;
    let active = true;
    const render = () => {
      void import("./garagePropPortraits").then(module => module.garagePropPortrait(prop)).then(image => {
        if (active) setPortrait({ prop, image });
      }).catch(() => { /* Keep the matching illustration when the source cannot load. */ });
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer?.disconnect();
      render();
    }, { rootMargin: "32px" });
    if (observer) observer.observe(element);
    else render();
    return () => { active = false; observer?.disconnect(); };
  }, [prop, fixture]);
  if (fixture) return <GarageShopArtwork model={fixture.model}/>;
  const image = portrait?.prop === prop ? portrait?.image : undefined;
  return <span ref={host} className="garage-tile-artwork" aria-hidden="true">
    {image ? <img src={image} alt="" draggable={false} /> : <GarageIllustration kind={kind} />}
    {kind === "add" && <span style={{ position: "absolute", right: ".45rem", top: ".2rem", color: "var(--garage-menu-accent)", fontSize: "1.8rem", lineHeight: 1 }}>+</span>}
  </span>;
}

function GarageIllustration({ kind }: { kind: GarageArtworkKind }) {
  const id = useId();
  const subject = portraitSubject(kind);
  const plan = kind === "harbor-workshop" ? HARBOR_WORKSHOP_LAYOUT :
    kind === "harbor-workshop-lifts" ? HARBOR_WORKSHOP_LIFTS_LAYOUT : DEFAULT_GARAGE_LAYOUT;
  const accent = "var(--garage-menu-accent, #e9b461)";
  return <svg viewBox="0 0 240 144" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-back`} x2="0" y2="1"><stop stopColor="#342b22"/><stop offset="1" stopColor="#151515"/></linearGradient>
      <linearGradient id={`${id}-metal`} x2=".8" y2="1"><stop stopColor="#8f8d7f"/><stop offset=".46" stopColor="#444742"/><stop offset="1" stopColor="#252b28"/></linearGradient>
      <linearGradient id={`${id}-red`} x2=".7" y2="1"><stop stopColor="#a9533a"/><stop offset="1" stopColor="#52251f"/></linearGradient>
      <radialGradient id={`${id}-light`}><stop stopColor={accent} stopOpacity=".38"/><stop offset="1" stopColor={accent} stopOpacity="0"/></radialGradient>
    </defs>
    <rect width="240" height="144" fill={`url(#${id}-back)`}/>
    <path d="M0 118 240 102V144H0Z" fill="#2e2b25"/>
    <ellipse cx="128" cy="125" rx="79" ry="9" fill="#050505" opacity=".5"/>
    {subject === "toolbox" && <g>
      <path d="M72 41 166 32 182 45 85 55Z" fill="#af624c"/>
      <path d="m166 32 16 13v72l-16 7Z" fill="#4d2722"/>
      <path d="M72 41h94v80H72Z" fill={`url(#${id}-red)`} stroke="#bc775b"/>
      <path d="m72 41 9-24h83l2 24" fill="#612c23" stroke="#ac634a"/>
      {[57, 72, 87, 102].map(y => <g key={y}><path d={`M77 ${y}h83v12H77Z`} fill="#672b23" stroke="#a9634b"/><path d={`M83 ${y + 4}h72`} stroke="#c8c2ad" strokeWidth="3"/></g>)}
      <path d="M68 122h105" stroke="#8e8877" strokeWidth="4"/>
      {[83, 158].map(x => <circle key={x} cx={x} cy="127" r="6" fill="#131615" stroke="#77786c"/>)}
    </g>}
    {subject === "shelf" && <g stroke="#b0a08b" strokeWidth="3" fill="none">
      <path d="M68 125V28h100v97M78 125V35h81v90"/>
      {[40, 64, 88, 112].map(y => <path key={y} d={`M68 ${y}h100l-9 7H78Z`} fill="#4c4940"/>)}
      {[84, 106, 128, 150].map(x => <ellipse key={x} cx={x} cy="27" rx="8" ry="16" fill="#252827" stroke="#6a6a60" strokeWidth="4"/>)}
    </g>}
    {subject === "lockers" && <g>
      {[46, 84, 122].map(x => <g key={x}><rect x={x} y="20" width="36" height="101" fill={`url(#${id}-metal)`} stroke="#999584"/>
        {[32, 38, 44, 99, 105].map(y => <path key={y} d={`M${x + 8} ${y}h20`} stroke="#252b27" strokeWidth="2"/>)}
        <path d={`M${x + 27} 66v12`} stroke="#c3ad7f" strokeWidth="3"/></g>)}
      <path d="M170 20h30v100h-30Z" fill="#a4997e"/><path d="M173 23h24v93h-24Z" fill="#373e38"/>
      <path d="m174 66 23-17m-23 29 23-17" stroke="#9b875f" opacity=".7"/>
    </g>}
    {subject === "desk" && <g>
      <path d="M67 75v49m98-59v53M88 85v46m93-56v49" stroke="#5e5c51" strokeWidth="7"/>
      <path d="m57 63 107-18 31 31-109 22Z" fill="#9c7955" stroke="#c3a276" strokeWidth="3"/>
      <path d="m75 64 76-13 23 22-79 16Z" fill="#3a4d4c" stroke="#beb99b"/>
      <path d="m93 69 32-9 9 6 15-8 13 11-35 10-13-4-16 5Z" fill="none" stroke="#d7c793" strokeWidth="2"/>
      <path d="m166 56 5-28-30-9-9 13" fill="none" stroke="#9e8b69" strokeWidth="4"/>
      <path d="m132 23-12 14 25 2Z" fill="#8e7d5f"/>
    </g>}
    {subject === "jack" && <g>
      <path d="m64 112 88-10 30 13-93 13Z" fill={`url(#${id}-red)`} stroke="#bd7656" strokeWidth="3"/>
      <path d="m91 108 54-19 15 5-47 22Z" fill="#9d5140" stroke="#bd7656"/>
      <ellipse cx="149" cy="89" rx="17" ry="5" fill="#686b60"/>
      <path d="m89 109-30-72" stroke="#a3a28e" strokeWidth="4"/><path d="m59 38-8-20" stroke="#252b29" strokeWidth="8"/>
      {[78, 171].map(x => <circle key={x} cx={x} cy="121" r="8" fill="#171b19" stroke="#727669"/>)}
    </g>}
    {subject === "crane" && <g strokeLinecap="round" strokeLinejoin="round">
      <path d="m72 121 24-31 68 31m-68-31-9-62 67 8" fill="none" stroke="#aa4f3b" strokeWidth="9"/>
      <path d="m96 90 19-52m39-12 35 5" stroke="#93907c" strokeWidth="5"/>
      <path d="m189 41v25q-12 15-16 0" fill="none" stroke="#bcaf8e" strokeWidth="3"/>
      {[72, 164].map(x => <circle key={x} cx={x} cy="125" r="6" fill="#171b19" stroke="#727669"/>)}
    </g>}
    {(kind === "layout" || kind === "harbor-workshop" || kind === "harbor-workshop-lifts") && <g transform="translate(59 12)">
      <rect width="122" height="120" fill="#242521" stroke="#d0c4a6" strokeWidth="2"/>
      <g transform={`scale(${122 / (GARAGE_FLOOR_BOUNDS.maxX - GARAGE_FLOOR_BOUNDS.minX)} ${120 / (GARAGE_FLOOR_BOUNDS.maxZ - GARAGE_FLOOR_BOUNDS.minZ)}) translate(${-GARAGE_FLOOR_BOUNDS.minX} ${-GARAGE_FLOOR_BOUNDS.minZ})`}>
        {garageObjectIds(plan).map(prop => {
          const box = garagePropFootprint(prop, garagePose(plan, prop)!);
          return <rect key={prop}
          transform={`translate(${box.x} ${box.z}) rotate(${-box.yaw * 180 / Math.PI})`} x={-box.halfWidth} y={-box.halfLength}
          width={box.halfWidth * 2} height={box.halfLength * 2} fill={prop === "toolbox" || prop.startsWith("shop-") ? accent : "#979081"}/>; })}
      </g>
      <path d="M22 120h31m25 0h24" stroke="#e6b76b" strokeWidth="4"/>
    </g>}
    {(kind === "utilities" || kind === "lighting") && <g>
      <ellipse cx="120" cy="64" rx="91" ry="71" fill={`url(#${id}-light)`}/>
      <path d="M120 92v31m0-16-27 24m27-24 27 24" fill="none" stroke="#8c8068" strokeWidth="4"/>
      <rect x="84" y="14" width="72" height="81" rx="3" fill="#342b22" stroke="#a18b65" strokeWidth="3"/>
      {[0, 1, 2, 3].flatMap(row => [0, 1, 2].map(col => <circle key={`${row}-${col}`} cx={98 + col * 22} cy={27 + row * 18} r="7" fill="#ffcf82"/>))}
    </g>}
    {kind === "neon" && <g>
      <ellipse cx="136" cy="70" rx="100" ry="65" fill={`url(#${id}-light)`}/>
      <text x="21" y="91" fontFamily="monospace" fontWeight="bold" fontSize="59" letterSpacing="-4" fill="#36332b">0</text>
      <text x="57" y="91" fontFamily="monospace" fontWeight="bold" fontSize="59" letterSpacing="-4" fill={accent}>999</text>
    </g>}
    {(kind === "floor" || kind === "reflections") && <g>
      <path d="m0 62 240-19v101H0Z" fill={`url(#${id}-metal)`}/>
      {[42, 90, 138, 186].map(x => <path key={x} d={`M120 54 ${x} 144`} stroke="#ada18a" opacity=".2"/>)}
      {[78, 105, 135].map(y => <path key={y} d={`M0 ${y}h240`} stroke="#ada18a" opacity=".2"/>)}
      <path d="m53 46 116-8" stroke={accent} strokeWidth="5"/>
      <path d="m43 98 133-9m-126 14 119-8m-106 16 88-7" stroke={accent} strokeWidth={kind === "reflections" ? "6" : "2"} opacity=".32"/>
    </g>}
    {kind === "theme" && <g>
      {["#6c4935", "#74756c", "#435567", "#58465f"].map((color, i) => <path key={color} transform={`translate(${32 + i * 43} 38)`}
        d="M12 0H44L32 69H0Z" fill={color} stroke={i === 0 ? accent : "#a69c85"} strokeWidth="2"/>)}
    </g>}
  </svg>;
}
