import type { ReactNode } from "react";
import { KitProfile } from "../../game/heroes/KitProfile";
import { RimIcon } from "../../game/heroes/WheelStudioPanel";
import { upgradeArt } from "../../game/heroes/upgradeGroups";
import parts from "../../game/heroes/performanceParts.webp";
import type { PickupProp } from "./pickupEquipment";
import type { PickupPatrol } from "./pickupPatrol";
import type { StreetParts } from "./streetParts";
import type { WrxRallyChoice } from "./wrxRallyChoice";

export function KitThumb({children}:{children:ReactNode}) {
  return <span aria-hidden="true" style={{display:"inline-grid",width:46,height:28,verticalAlign:"middle",
    gridTemplate:"minmax(0,1fr) / minmax(0,1fr)",marginRight:6,pointerEvents:"none"}}>{children}</span>;
}

// The current portrait can already include fitted hardware. Draw each alternative
// independently so fitting a kit never changes the picture on the factory card.
export function TrialProfile({body, fit, color, desert, cab, children}:{
  children?: ReactNode;
  cab?:"crew"|"rack"|"canopy"; body:"pickup"|"sedan"|"suv"; fit:"factory"|"street"|"patrol"|"rally"; color:string; desert?:boolean;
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
      {cab==="canopy" && <>
        <path d="M106 14H143L153 30H108Z" fill={color} stroke="#ffffff77"/>
        <path d="M110 17H140L148 27H111Z" fill="#162536"/>
      </>}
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
      {children}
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
type Part = keyof WrxRallyChoice | keyof PickupPatrol | Exclude<keyof StreetParts,"patrol"|"rims"|"removed">;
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
    {part==="policeLightbar" && <>
      <path d="M28 57H47L51 44H34ZM113 57H132L126 44H109Z" fill="#17202a" stroke="#8c9cab" strokeWidth="2"/>
      <path d="M8 40L19 25H141L152 40V48H8Z" fill="#34404b" stroke="#b1bdc6" strokeWidth="2"/>
      <path d="M12 38H148" stroke="#101820" strokeWidth="14"/>
      {[13,30,47,64,81,98,115,132].map(x=><rect key={x} x={x} y="33" width="15" height="10" rx="1"
        fill={x<64?"#fe3347":x>81?"#298bff":"#dae4ee"}/>)}
      <path d="M14 35H146" stroke="#fff9" strokeWidth="2"/>
    </>}
    {part==="policeGuard" && <g fill="#162331" stroke="#a5b5c2" strokeWidth="2">
      <rect x="34" y="21" width="92" height="8" rx="3"/>
      <path d="M33 41H127V54H33Z"/>
      {[30,113].map(x=><g key={x} transform={"translate("+x+" 0)"}>
        <path d="M0 65V17L5 9H16V69Z"/>
        <path d="M4 20V58" stroke="#546b7c" strokeWidth="4"/>
        <path d="M11 24V28M11 45V49" strokeWidth="3"/>
      </g>)}
    </g>}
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

export function PickupPropArt({slot}:{slot:PickupProp}) {
  return <svg viewBox="0 0 160 80" aria-hidden="true" fill="#202f41" stroke="#adbfcc" strokeWidth="3" strokeLinejoin="round">
    {slot==="board" && <g strokeWidth="2" transform="rotate(-7 80 40)">
      <path d="M10 22Q70 4 129 19L152 30L129 41Q70 56 10 38Z" stroke="#fb6945" fill="#fff1c9"/>
      <path d="M14 30H149" stroke="#eb402c" strokeWidth="3"/>
      <path d="M41 19H92L99 26H41ZM41 41H92L99 34H41Z" fill="#225273" stroke="none"/>
      <path d="M21 23V37M108 17V43" stroke="#253049" strokeWidth="4"/>
      <path d="M27 61H133M132 55V67" strokeWidth="4" strokeLinecap="round"/>
      <path d="M21 53H42L53 61L42 69H21Q15 61 21 53Z" fill="#f34427"/>
    </g>}
    {slot==="cans" && <g strokeWidth="2.5">
      {[21,58].map(y=><g key={y} transform={"translate(13 "+y+")"}>
        <path d="M85 0C104 0 106 18 123 8C146 -6 115 -21 110 -4C106 10 129 15 134 4" fill="none" stroke="#ffe9bd"/>
        <rect x="10" y="-14" width="61" height="28" rx="9" fill="none" stroke="#fc714a" strokeWidth="4"/>
        <path d="M0 -7Q-5 0 0 7L65 9L86 0L65 -9Z" fill="#fa3c2e" stroke="#ff8657"/>
        <path d="M14 0H70" stroke="#ffd7b7"/><path d="M20 -8V8M59 -8V8" stroke="#992e29"/>
      </g>)}
    </g>}
    {slot==="guard" && <>
      <path d="M37 63V31Q37 15 46 15H114Q123 15 123 31V63M37 22H16Q10 22 10 29V47H37M123 22H144Q150 22 150 29V47H123M37 38H123M37 54H123" fill="none" strokeWidth="5"/>
      <path d="M31 33H43V62H31ZM117 33H129V62H117Z" fill="#131c22"/>
    </>}
    {slot==="bedBar" && <>
      <path d="M19 68L32 32H128L141 68M31 34L60 68M129 34L100 68" strokeWidth="6" fill="none"/>
      {[36,58,80,102,124].map(x=><g key={x}>
        <circle cx={x} cy="21" r="10"/><circle cx={x} cy="21" r="6" fill="#ffdc87" stroke="#fff6de"/>
      </g>)}
    </>}
    {slot==="steps" && <>
      <path d="M18 54L118 19L144 28L44 65Z"/>
      <path d="M45 59L126 29" stroke="#458784" strokeWidth="6" strokeDasharray="5 2"/>
      <path d="M36 46V30L24 26M103 24V12L91 8" fill="none" strokeWidth="5"/>
    </>}
    {slot==="cargo" && <>
      <path d="M20 66V19L66 15L94 51H137V66ZM27 26V51H81L60 24Z" fillRule="evenodd"/>
      <rect x="62" y="35" width="58" height="26" rx="3" fill="#65735e"/>
      <path d="M64 44H118M75 36V60M107 36V60" stroke="#f4c972"/>
    </>}
    {slot==="spots" && <>
      <path d="M22 62V51H138V62" fill="none" strokeWidth="6"/>
      {[32,64,96,128].map(x=><g key={x}>
        <circle cx={x} cy="35" r="15"/><circle cx={x} cy="35" r="9" fill="#ffdc87" stroke="#fff6de"/>
      </g>)}
    </>}
    {slot==="rack" && <>
      <path d="M19 42L51 19H139L111 42ZM19 42V57H111L139 35V19L111 42Z"/>
      <path d="M46 42L75 19M69 42L98 19M93 42L122 19M48 43V57M85 43V57M32 57V65M97 57V65"/>
    </>}
    {slot==="spare" && <g transform="translate(80 40)">
      <circle r="33" fill="#0c131f" strokeDasharray="4 3"/><circle r="20"/>
      {[0,60,120].map(angle=><path key={angle} transform={"rotate("+angle+")"} d="M0-19V19" strokeWidth="5"/>)}
      <circle r="5" fill="#558381"/>
    </g>}
    {slot==="winch" && <>
      <path d="M19 26H139V50H19ZM34 50V60H126V50"/>
      <rect x="42" y="19" width="76" height="36" rx="6"/>
      <path d="M51 37H111" strokeWidth="27" strokeDasharray="4 3"/>
      <path d="M79 39V60Q84 77 96 61" fill="none" stroke="#f4ba48" strokeWidth="6"/>
    </>}
  </svg>;
}

export function HarborProfile({patrol}:{patrol:boolean}) {
  const tube=patrol ? "#182e4c" : "#414a4f";
  return <svg viewBox="0 0 160 84" aria-hidden="true" strokeLinejoin="round">
    <path d="M18 46V30Q25 26 35 31V50L25 72H18Z" fill="#1b2a38" stroke="#8da7bc" strokeWidth="2"/>
    <path d="M31 47L57 36L140 39L125 54L89 70L35 62Z" fill="#384552" stroke="#b2c2c6" strokeWidth="2"/>
    <path d="M44 43L57 37H141L122 49Z" fill="#97a8b0"/>
    {patrol && <>
      <path d="M37 45L46 17H59L64 43M53 17V5" fill="none" stroke="#bfced6" strokeWidth="3"/>
      <path d="M41 16H53" stroke="#ff3b38" strokeWidth="5"/><path d="M53 16H65" stroke="#35baff" strokeWidth="5"/>
      <path d="M70 48V32H82L90 19H96L103 49Z" fill="#f5f7f3"/>
      <path d="M78 34L90 18H96L100 34Z" fill="#65c0d2" stroke="#def8ff"/>
      <circle cx="44" cy="34" r="8" fill="none" stroke="#ff792b" strokeWidth="4"/>
    </>}
    <path d="M31 41L102 46Q119 44 135 37Q148 33 149 44Q148 52 125 61L98 66L31 59Q18 50 31 41Z"
      fill={tube} stroke="#8395a7" strokeWidth="2"/>
    <path d="M32 45L98 51Q129 49 141 41" stroke="#788da3" strokeWidth="2" fill="none"/>
    {patrol && <path d="M38 53L98 59L125 54" fill="none" stroke="#ffcb57" strokeWidth="3"/>}
  </svg>;
}
