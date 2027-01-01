import type { TireSetup } from "../../net/tireSetup";

// One static illustration per option. The live garage owns the only 3D model.
const steel = "#c6d5df", dark = "#111d2a", gold = "#ffbf61";
const grooves = {
  road: "M3 1l8 5v5M39 1l-8 5v5M17 1v10M25 1v10",
  rain: "M2 1l12 4 7 6 7-6 12-4M2 7l8 3M40 7l-8 3",
  track: "M11 0v12M31 0v12",
  "all-terrain": "M1 4h9l5 5h5V2h6l5 5h10M1 10h7M32 1h9",
  mud: "M0 1h11l8 9h6l6-7h11"
};

export function TireArt({compound}: Pick<TireSetup,"compound">) {
  const dirt = compound === "mud" || compound === "all-terrain";
  return <svg viewBox="0 0 140 82" fill="none" aria-hidden="true">
    <ellipse cx="69" cy="74" rx="59" ry="5" fill="#0007"/>
    <path d="M12 68h116" stroke={dirt ? "#b98955" : compound === "rain" ? "#58c6e5" : "#7891a3"} strokeWidth="3"/>
    <g transform="translate(46 3) skewX(-9)">
      <rect width="58" height="68" rx="15" fill={dark} stroke="#637786" strokeWidth="2"/>
      <path d="M9 5v58M48 5v58" stroke="#6a8090"/>
      {[0,1,2,3,4].map(i=><path key={i} d={grooves[compound]} transform={"translate(8 "+(4+12*i)+")"}
        stroke={dirt ? gold : steel} strokeWidth={compound==="mud"?5:dirt?3.3:1.7} strokeLinejoin="round"/>)}
    </g>
    {compound==="rain" && <path fill="#63cadf" d="M111 8q-12 16 0 16 12 0 0-16M126 25q-9 13 0 13 9 0 0-13"/>}
    {dirt && <path d={compound==="mud"?"M7 67l13-8 9 5 13 3m46 0 16-7 6-8 19 15":"M7 67l7-4 8 2 9-4 14 6m43 0 10-4 9 2 6-4 14 6"} fill="#c08d59"/>}
    {compound==="track" && <path d="M104 15h18v18h-18z" stroke={steel} strokeWidth="7" strokeDasharray="6 6"/>}
  </svg>;
}

export function RideArt({preset}: {preset:string}) {
  const lift = preset==="Rally" || preset==="Baja";
  const baja = preset==="Baja";
  const circuit = preset==="Circuit";
  const y = lift ? 7 : circuit ? 23 : 16;
  const coils = preset==="Rally" ? 4 : circuit ? 7 : 6;
  return <svg viewBox="0 0 140 82" aria-hidden="true">
    <path d="M10 73h120" stroke="#597180" strokeWidth="3"/>
    <rect x="24" y={y} width="94" height="7" rx="3" fill={steel}/>
    <rect x="39" y={y+7} width="9" height={57-y} fill="#61788d"/>
    <rect x="36" y="46" width="15" height="23" rx="3" fill={baja ? "#e78b31" : dark}/>
    {Array.from({length:coils},(_,i)=>
      <path key={i} d="M29 3L58 -2" transform={"translate(0 "+(y+11+i*(48-y)/(coils-1))+")"}
        stroke={gold} strokeWidth="4" strokeLinecap="round"/>)}
    <path d="M21 66h66" stroke={steel} strokeWidth="5"/>
    <circle cx="93" cy="55" r="19" fill={dark} stroke="#576d82" strokeWidth="2"/>
    <circle cx="93" cy="55" r="11" fill={steel}/><circle cx="93" cy="55" r="5" fill={dark}/>
    {baja && <rect x="63" y={y+9} width="8" height="27" rx="3" fill={gold}/>}
  </svg>;
}

export function TireSizeArt({tires}: {tires:TireSetup}) {
  const width=42+(tires.width??0)*3, radius=17-(tires.sidewall??0)*2;
  return <svg viewBox="0 0 140 82" aria-hidden="true">
    <rect x={37-width/2} y="12" width={width} height="56" rx="9" fill={dark} stroke={steel} strokeWidth="2"/>
    <path d={"M"+(37-width/2)+" 40h"+width+"m-6-5 6 5-6 5M"+(37-width/2+6)+" 35l-6 5 6 5"}
      stroke={gold} strokeWidth="3" fill="none"/>
    <circle cx="99" cy="40" r="28" fill={dark} stroke={steel} strokeWidth="2"/>
    <circle cx="99" cy="40" r={radius} fill="#557085" stroke={gold} strokeWidth="3"/>
    <path d="M99 40V27" transform={"rotate("+(tires.pressure??0)*28+" 99 40)"} stroke={steel} strokeWidth="3"/>
    <circle cx="99" cy="40" r="3" fill={steel}/>
  </svg>;
}
