// Static profiles keep the live rig and its loading budget on the garage stage.
const steel = "#c5d3df", glass = "#24394b", dark = "#101923", gold = "#ffc369";
const sides = ["translate(0)", "translate(220) scale(-1 1)"];

export function KitProfile({kind, value, color}: {kind:string; value?:string; color?:string}) {
  const sport = value === "sport", track = value === "track";
  const cab = kind === "cab", single = value === "single-cab";
  const wide = value === "v1" || value === "v2", v2 = value === "v2";
  const wing = kind === "wing", diffuser = kind === "diffuser";
  const rear = wing || diffuser || kind === "spoiler" || kind === "rearBumper";
  const paint = color && /^#[\da-f]{6}$/i.test(color) ? color : steel;
  const length = track ? 155 : sport ? 172 : 123;
  return <svg viewBox="0 0 220 88" aria-hidden="true" focusable="false" strokeLinejoin="round" fill={steel}>
    <ellipse cx="110" cy="78" rx="99" ry="6" fill="#000" opacity=".48"/>
    {kind === "exhaust" ? <g>
      <path d="M15 23h49v44H15l-8-13V36Z" fill="#667989"/>
      <path d={`M40 23H${length}v44H40Z`} fill={sport || track ? gold : steel}/>
      <path d={`M40 32H${length}v7H40Z`} fill="white" opacity=".8"/>
      <path d={`M40 52H${length}v15H40Z`} fill="#000" opacity=".4"/>
      <g transform={`translate(${length} 45) skewX(${track ? -33 : 0})`}>
        <ellipse rx="20" ry="22" fill={sport || track ? gold : steel}/>
        <ellipse rx="14" ry="17" fill={dark} stroke="#465869" strokeWidth="3"/>
      </g>
    </g> : kind === "hood" || kind === "vents" ? <g>
      <path d="M15 57 46 14Q110 3 174 14l31 43-13 15Q110 84 28 72Z" fill="#90a5b7"/>
      <path d="M15 57 46 14Q110 3 174 14l31 43Q110 77 15 57"/>
      {sides.map(side=><g key={side} transform={side}>
        <path d="m23 55 26-38 13-2-22 36 28 9Z" fill="#f7fcff"/>
        <path d="M18 58 72 66 55 70 27 66Z" fill={glass}/>
        {value === "louvers" && [0,10,20].map(y=>
          <path key={y} transform={`translate(${-y/3} ${y})`} d="M66 21h34l-2 7H63Z" fill={dark} stroke={gold} strokeWidth="2"/>)}
        {value === "extractors" && <path d="M65 21h36L87 54l-36-9Z" fill={glass} stroke={gold} strokeWidth="5"/>}
      </g>)}
      {value === "cowl" && <path d="M62 50 81 15h58l19 35Z M69 50h82l-10-11H79Z" fill={dark} stroke={gold} strokeWidth="4"/>}
      {value === "power" && <path d="M61 52Q110-28 159 52Q110 22 61 52" fill={glass} stroke={gold} strokeWidth="4"/>}
    </g> : rear || kind === "base" || kind === "frontBumper" || kind === "trail" ? <g>
      <path d="M36 52h148v23H36Z" fill="#070b10"/>
      <path d="M31 39 49 30 65 11Q110 5 155 11l16 19 18 9-2 26-13 5H46l-13-5Z"/>
      <path d="m56 30 12-16q42-5 84 0l12 16Z" fill={glass}/>
      <path d="m69 16 38-3-28 14H60ZM114 13h9L92 27h-9Z" fill="#6788a3"/>
      <path d="M33 44q77 10 154 0v19l-11 5H44l-11-5Z" fill="#8195a6"/>
      {sides.map(side=><g key={side} transform={side}>
        <path d="m53 28-18-5-3 5 15 4" fill="#8ba4b6"/>
        <path d="m35 38 39 2 9 8-42-1Z" fill={rear ? "#ff4552" : "#f1fcff"} stroke={glass} strokeWidth="3"/>
        {!rear && <path d={value === "frs" ? "M40 51h20L45 64Z" : "M41 51h18l4 11H44Z"} fill={dark}/>}
        {value === "gt86" && <circle cx="51" cy="57" r="4" fill={gold}/>}
        {track && kind.endsWith("Bumper") && <path d="M30 51 40 64l33 4-11 7H25Z" fill={gold}/>}
      </g>)}
      {rear ? <>
        <path d="M47 69 69 55h82l22 14Z" fill={dark}/>
        <path d="M94 41h32v10H94Z" fill={glass}/>
        {(wing || kind === "spoiler") && (sport || track) &&
          <g transform={track ? "translate(0 4)" : "translate(0 22) scale(1 .5)"}>
            <path d="M72 10 80 34M148 10l-8 24" stroke={dark} strokeWidth="7"/>
            <path d={wing ? "M21 0 51 5h118l30-5v14H21Z" : "M37 1q73 12 146 0l-12 13H49Z"} fill={gold} stroke={dark} strokeWidth="2"/>
          </g>}
        {diffuser && (track || sport) && <path d={track
          ? "M65 60v15m18-17v19m18-19v20m18-20v20m18-20v19m18-17v15"
          : "M78 60v14m32-14v14m32-14v14"} stroke={gold} strokeWidth="5"/>}
      </> : <>
        <path d={value === "brz" ? "M64 51h92l-8 14H72Z" : "M74 49h72l15 17H59Z"} fill={dark}/>
        {value === "brz" && <path d="M68 55h84" stroke="#63768a" strokeWidth="4"/>}
        {value === "rally" && [80,100,120,140].map(x=>
          <circle key={x} cx={x} cy={x === 80 || x === 140 ? 42 : 39} r="9" stroke={dark} strokeWidth="3" fill={gold}/>)}
        {value === "baja" && <path d="M40 49h140v11H40ZM69 71l7-35h68l7 35" stroke={gold} strokeWidth="5" fill="none"/>}
      </>}
      {sport && kind.endsWith("Bumper") && <path d="M29 65q81 9 162 0l-6 8H35Z" fill={gold}/>}
    </g> : <g transform={value === "door-right" ? "translate(220) scale(-1 1)" : undefined}>
      <path fill={paint} stroke="#dceaf7" strokeWidth="1" d={cab
        ? (single ? "M9 64V35l46-5 20-22h35v23h100v33Z" : "M9 64V35l46-5 20-22h71v23h64v33Z")
        : "M7 64 13 46Q29 38 61 36L94 17q26-6 54 0l36 19 23 3 4 23-14 5H15Z"}/>
      <path d={cab ? "M58 31 77 12h25v19Z" : "M67 37 96 20q26-5 48 0l30 14Z"} fill={glass}/>
      {cab && !single && <path d="M109 12h30v19h-30Z" fill={glass}/>}
      <path d={cab ? "M79 14h17L67 28Z" : "M98 21l23-2-26 14H77Z"} fill="#799ebb"/>
      <path d="M10 48 205 41l-59 9-68 5-66 2Z" fill="white" opacity=".36"/>
      <path d="M10 57h198v8H10Z" fill={dark} opacity=".46"/>
      <path d="M12 46 39 44 28 50H11Z" fill="white"/>
      <path d="M188 40h21v7h-16Z" fill="#e83d4b"/>
      <path d={cab ? (single ? "M60 35h47v26H66Z" : "M60 35h83v26H66ZM106 35v26") : "M68 39h70l-9 22H73Z"}
        fill={kind === "doors" ? gold : "none"} stroke={cab ? gold : glass} strokeWidth={cab ? 3 : 1.5}/>
      <path d={single ? "M90 43h12" : "M115 43h12"} stroke={dark} strokeWidth="3"/>
      {wide && <path d={v2 ? "M160 37V14h45v8h-33v15M7 63h204v7H7Z" : "M175 37l16-11h15l-4 13ZM18 63h185v5H18Z"} fill={gold}/>}
      {[46,173].map(x=><g key={x} transform={`translate(${x} 60)`}>
        <path d="M-22 5a22 22 0 1 1 44 0" fill={dark} stroke={wide ? gold : "#61778b"} strokeWidth={v2 ? 8 : wide ? 5 : 2}/>
        <circle r="18" fill="#0a0d12"/>
        <circle r="12" stroke={steel} strokeWidth="2" fill={glass}/>
        <path d="M-11 0H11M0-11v22M-8-8 8 8M8-8-8 8" stroke={steel} strokeWidth="2"/>
      </g>)}
    </g>}
  </svg>;
}
