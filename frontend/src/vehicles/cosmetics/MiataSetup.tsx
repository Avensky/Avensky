import { useId, useState } from "react";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { miataModifiedId } from "../miataBase";
import type { MiataBody } from "../tools/miataBody";
import type { useMiataStyle } from "./useMiataStyle";

// Show the part in place. The deck cards crop in on the edge of the boot
// so the difference stays legible on a two-column phone layout.
function Part({color, modified, roadster, cleanDeck, deck=false}:
  MiataBody & {color:string; modified:boolean; deck?:boolean}) {
  const paint = useId();
  const surface = "url(#" + paint + ")";
  return <svg aria-hidden="true" viewBox={deck ? "89 14 73 38" : "0 0 160 75"} width="100%" height="100%"
    strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <linearGradient id={paint} x2="0" y2="1">
        <stop stopColor="#ecf6ff"/><stop offset=".18" stopColor={color}/>
        <stop offset=".64" stopColor={color}/><stop offset="1" stopColor="#293344"/>
      </linearGradient>
    </defs>
    <ellipse cx="80" cy="61" rx="73" ry="4" fill="#080e19" opacity=".45"/>
    <path fill="#15202c" d="M16 52L23 41L132 36L145 52L136 55H22Z"/>
    <path fill={modified ? "#bc4da8":"#374353"} stroke="#111d29" d="M80 39L85 24Q85 21 91 22L90 39Z"/>
    <path stroke={color} strokeWidth="3" fill="none" d="M56 36L76 20"/>
    {!roadster && <>
      <path fill={surface} d="M54 36L74 19Q78 16 94 18Q104 19 118 34L120 37Z"/>
      <path fill="#182937" d="M60 34L76 21Q81 19 94 21L96 34Z"/>
      <path fill="#b7dcf7" opacity=".35" d="M64 33L77 22L86 21L77 33Z"/>
    </>}
    {!cleanDeck && <path fill={surface} stroke="#19222f" strokeWidth=".6" d="M115 34L145 30Q151 29 151 32L145 36Z"/>}
    <path fill={surface} stroke="#29394b" strokeWidth=".7"
      d="M6 54L8 45Q10 41 20 40L56 35L106 33L146 34Q152 35 152 41L153 52L134 55C134 32 107 33 107 55H48C48 34 21 35 21 55Z"/>
    <path stroke="#fafcff" opacity=".58" fill="none" d="M14 43Q68 35 144 36M51 52L104 52"/>
    <path fill="none" stroke="#1f3045" opacity=".58" strokeWidth=".7" d="M55 36L57 51H92L99 40V35M88 39H93"/>
    <path fill={surface} stroke="#1d2b3d" strokeWidth=".6" d="M56 36Q57 29 63 31L66 35Z"/>
    <path fill="#dd3c51" stroke="#5a202e" d="M144 37H151V41H143Z"/>
    <path fill="#f4fbff" d="M10 42L21 40L18 43L10 44Z"/>
    <path fill="#f19b46" d="M10 46H16V48H10Z"/>
    {[34.5,120.5].map(x=><g key={x} transform={`translate(${x},52)`}>
      <circle r="11.5" fill="#101621" stroke="#3a434e"/>
      <circle r="8" fill="#2a3543" stroke="#ccd5dc" strokeWidth="1.7"/>
      <path stroke="#bdc6d4" strokeWidth="1.6" d="M0 -8V8M-7 -4L7 4M7 -4L-7 4"/>
      <circle r="2" fill="#5a636d"/>
    </g>)}
  </svg>;
}

export function MiataSetup({id, color, setup}:{id:string; color:string; setup:ReturnType<typeof useMiataStyle>}) {
  const [open, setOpen] = useState(false);
  const {body, change} = setup;
  const art = {...body, color:color || "#d7dce4", modified:id === miataModifiedId};
  return <details className="work-print" name="trial-finish" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary data-layer-back={open || undefined} style={{minHeight:44}}>
      <span style={{width:46,height:28}}><Part {...art}/></span>Roof &amp; spoiler
    </summary>
    <div>
      <KitGrid label="Roof">
        <KitCard label="Hardtop" picture={<Part {...art} roadster={false}/>} data-miata-part="hardtop"
          fitted={!body.roadster} aria-pressed={!body.roadster} onPress={()=>change({...body,roadster:false})}/>
        <KitCard label="Roadster" picture={<Part {...art} roadster/>} data-miata-part="roadster"
          fitted={body.roadster} aria-pressed={body.roadster} onPress={()=>change({...body,roadster:true})}/>
      </KitGrid>
      <KitGrid label="Rear spoiler">
        <KitCard label="Lip spoiler" picture={<Part {...art} deck cleanDeck={false}/>} data-miata-part="lip"
          fitted={!body.cleanDeck} aria-pressed={!body.cleanDeck} onPress={()=>change({...body,cleanDeck:false})}/>
        <KitCard label="Clean deck" picture={<Part {...art} deck cleanDeck/>} data-miata-part="clean"
          fitted={body.cleanDeck} aria-pressed={body.cleanDeck} onPress={()=>change({...body,cleanDeck:true})}/>
      </KitGrid>
    </div>
  </details>;
}
