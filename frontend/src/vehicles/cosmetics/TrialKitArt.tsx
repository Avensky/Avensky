import type { ReactNode } from "react";
import { KitProfile } from "../../game/heroes/KitProfile";
import { RimIcon } from "../../game/heroes/WheelStudioPanel";
import { upgradeArt } from "../../game/heroes/upgradeGroups";
import parts from "../../game/heroes/performanceParts.webp";
import type { PickupPatrol } from "./pickupPatrol";
import type { StreetParts } from "./streetParts";
import type { WrxRallyChoice } from "./wrxRallyChoice";

export function KitThumb({children}:{children:ReactNode}) {
  return <span aria-hidden="true" style={{display:"inline-grid",width:46,height:28,verticalAlign:"middle",
    gridTemplate:"minmax(0,1fr) / minmax(0,1fr)",marginRight:6,pointerEvents:"none"}}>{children}</span>;
}

// The current portrait can already include fitted hardware. Draw each alternative
// independently so fitting a kit never changes the picture on the factory card.
export function TrialProfile({body, fit, color, desert, cab}:{
  cab?:"crew"|"rack"; body:"pickup"|"sedan"|"suv"; fit:"factory"|"street"|"patrol"|"rally"; color:string; desert?:boolean;
}) {
  const truck=body==="pickup", suv=body==="suv", street=fit==="street", rally=fit==="rally";
  const rim=rally?"#edbc60":street?(desert?"#c58d52":"#eff5fc"):"#8d9caa";
  return <svg viewBox="0 0 160 74" width="100%" height="100%" aria-hidden="true">
    <ellipse fill="#0009" cx="80" cy="62" rx="74" ry="4"/>
    <g transform={street?"translate(0 5)":undefined}>
      <path fill={color} stroke="#eee" strokeOpacity=".6" d={cab ? "M7 50V34L15 30L43 28L58 14H104L107 29H153V48L143 51H18Z" : truck
        ?"M7 50V34L15 30L43 28L58 14H84L87 29H153V48L143 51H18Z"
        :suv?"M7 51V34L40 29L60 13H134L149 31L152 50H18Z"
        :"M6 53L8 38L37 32L63 18H101L128 31L148 33L153 52H18Z"}/>
      <path fill="#162536" d={cab?"M49 28L60 17H80V28ZM84 17H101L102 28H84Z":truck?"M49 28L60 17H81L82 28Z":suv
        ?"M47 29L61 16H84V29ZM88 16H113V29H88ZM117 16H132L142 29H117Z"
        :"M44 32L64 21H82L80 32ZM84 32L86 21H101L120 31Z"}/>
      {cab && <path d="M82 30V47M105 30V47M72 32h6M96 32h6" stroke="#0d202d" fill="none"/>}
      {cab==="rack" && <>
        <path d="M60 12H102L116 29H108M107 29H139" stroke="#212733" strokeWidth="3" fill="none"/>
        <circle cx="119" cy="21" r="8" fill="#212733" stroke="#485260"/>
        <circle cx="119" cy="21" r="4" fill="#81909b"/>
      </>}
      <path d="M10 36L146 33M46 39H85" stroke="#ffffff5e" strokeWidth="2"/>
      <path d="M9 48H149" stroke="#09172166" strokeWidth="5"/>
      <path d="M8 38H23L20 42H8Z" fill="#fff8d9"/><path d="M144 35H151V43H146Z" fill="#ff483b"/>
      {street && <path d="M5 52H153M90 48H101" stroke={rim} strokeWidth="2"/>}
      {rally && <>
        <path d="M8 30H18M136 31V23H151" fill="none" stroke="#f6cd82" strokeWidth="4"/>
        <path d="M45 51L48 60M135 51L138 60" stroke="#14cdbc" strokeWidth="3"/>
        <path d="M32 36L56 46H94L133 33L96 41L52 43Z" fill="#00cfc9"/>
        <path d="M65 47H97L129 37" fill="none" stroke="#ffb731" strokeWidth="2"/>
        <path d="M70 35H87L85 47H68Z" fill="#101b32" stroke="#fffae5"/>
        <path d="M72 38H76V44H72ZM78 38H83L80 45" fill="none" stroke="#fffae5" strokeWidth="1.6"/>
      </>}
      {fit==="patrol" && <>
        <path d={truck?"M54 36H82L92 40L133 31H147L96 47H48Z":"M39 39H112V47H39Z"} fill={truck?desert?"#245742":"#00634f":"#092039"}/>
        <path d="M47 47H99L111 42" stroke={desert?"#e9b355":"#28c7b4"} strokeWidth="2" fill="none"/>
        <path fill="#ffdc85" d="M66 36L71 37V42L66 45L61 42V37Z"/>
        <g transform={body==="sedan"?"translate(7 4)":cab==="rack"?"translate(0 -4)":undefined}>
          <path d="M60 11H72" stroke="#ff4058" strokeWidth="5"/><path d="M72 11H84" stroke="#329cff" strokeWidth="5"/>
        </g>
        {truck && <path d="M5 33V51H14" fill="none" stroke="#7e8993" strokeWidth="4"/>}
      </>}
    </g>
    {[32,121].map(x=><g key={x} transform={"translate("+x+" 50)"}>
      <circle r="13" fill="#0b1018" stroke="#617080"/>
      <circle r="8" fill="#27313a" stroke={rim} strokeWidth="2"/>
      <path d="M0-8V8M-7-4L7 4M7-4L-7 4" stroke={rim} strokeWidth="2"/>
      <circle r="2" fill="#cfd7e0"/>
    </g>)}
  </svg>;
}

const sheet = {cooler:upgradeArt.cooling,turbos:upgradeArt.engine,wideRear:upgradeArt.wheels,spoiler:upgradeArt.body};
type Part = keyof WrxRallyChoice | keyof PickupPatrol | Exclude<keyof StreetParts,"patrol"|"rims">;
export function TrialPart({part, color, desert}:{part:Part; color:string; desert?:boolean}) {
  if (part==="lamps" || part==="guard") return <KitProfile kind="trail" value={part==="lamps"?"rally":"baja"}/>;
  if (part==="wheels") return <RimIcon id="mesh" color="#d7a552"/>;
  if (part==="livery") return <TrialProfile body="sedan" fit="rally" color={color}/>;
  if (part==="lowered") return <TrialProfile body="pickup" fit="street" color={color} desert={desert}/>;
  if (part in sheet) {
    const index=sheet[part as keyof typeof sheet];
    return <svg aria-hidden="true" viewBox="0 0 160 90">
      <svg overflow="hidden">
        <image href={parts} x={-(index%3)*160} y={-Math.floor(index/3)*90} width="480" height="270"/>
      </svg>
    </svg>;
  }
  return <svg viewBox="0 0 160 80" aria-hidden="true" strokeLinejoin="round">
    {part==="flaps" && [36,86].map(x=><g key={x} transform={"translate("+x+" 11) skewX(-8)"}>
      <rect width="40" height="56" rx="4" fill="#192330" stroke="#889bad" strokeWidth="2"/>
      <path d="M4 7H36" stroke="#bac4d0" strokeDasharray="4 10" strokeWidth="4"/>
      <path d="M18 49L25 39M26 49L33 39" stroke="#10c7bb" strokeWidth="4"/>
    </g>)}
    {part==="lightbar" && <><path d="M29 57V30H131V57" stroke="#758693" strokeWidth="8" fill="none"/>
      <rect x="15" y="22" width="130" height="24" rx="6" fill="#263447" stroke="#bbc7cf" strokeWidth="3"/>
      {[22,42,62,82,102,122].map(x=><rect key={x} x={x} y="27" width="16" height="14" fill={x<80?"#ff4058":"#329cff"}/>)}
      <path d="M21 30H139" stroke="#fff8" strokeWidth="3"/></>}
    {part==="graphics" && <><path d="M12 59L32 24H68L87 36H98L134 14H154L99 59Z" fill={desert?"#245742":"#00634f"} stroke={color} strokeWidth="2"/>
      <path d="M12 65H100L149 24M3 57L22 24" fill="none" stroke={desert?"#e9b355":"#6ee2c5"} strokeWidth="4"/></>}
    {part==="exhaust" && [48,108].map(x=><g key={x} transform={"translate("+x+" 40)"}>
      <circle r="26" stroke="#8997a6" strokeWidth="5" fill="#0a1016"/>
      <circle r="22" stroke="#ebf4fc" strokeWidth="3" fill="none"/>
      <path d="M-14 9Q0 26 14 9" stroke="#4a5563" fill="none" strokeWidth="3"/>
    </g>)}
    {part==="cover" && <g transform="translate(48 14) skewX(-31)">
      <rect width="94" height="52" rx="3" stroke={color} strokeWidth="6" fill="#111620"/>
      <path d="M4 26H90" stroke="#4c5667" strokeDasharray="3 4" strokeWidth="44"/>
      <path d="M0 1H94" stroke="#cad0d8" strokeWidth="2"/>
    </g>}
    {part==="aero" && <path d="M7 18L24 38H132L152 18L146 46L127 53H30L13 46ZM20 64H140L130 71H26Z" fill={color} stroke="#e8e6dc" strokeWidth="2"/>}
  </svg>;
}
