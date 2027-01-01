import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { borderPatrolLabel } from "../../game/heroes/vehicleMenuFlow";
import { KitThumb, TrialProfile } from "./TrialKitArt";
import { fullPatrol, patrolSelected, togglePatrolPart, transportId, transportKit, valleyId, valleyKit, valleyPolice } from "./pickupPatrol";
import { factoryStreet, type StreetLook } from "./streetParts";

const bare = {graphics:false,lightbar:false,guard:false};
const barColors = (police:boolean) => police ? ["#329cff","#ff4058"] : ["#ff4058","#329cff"];

function Profile({police,graphicsOnly}:{police:boolean; graphicsOnly?:boolean}) {
  const [left,right]=barColors(police);
  return <TrialProfile body="suv" fit="factory" color={police?valleyKit.policePaint.color:valleyKit.paint.color}>
    {police ? <>
      <path d="M48 31H112V48H48Z" fill="#f2f4ed"/>
      <path d="M48 45H112" stroke="#167878" strokeWidth="2"/>
      <path d="M48 47H112" stroke="#f1bf64"/>
      <text x="80" y="42" fontSize="11" fontWeight="900" fontStyle="italic" textAnchor="middle" fill="#10283c">POLICE</text>
    </> : <>
      <path d="M45 46L51 33H96L130 30H144V35L99 46Z" fill="#20543c"/>
      <path d="M45 47H99L144 36M41 46L47 33" stroke="#e9b355" strokeWidth="2" fill="none"/>
      <text x="71" y="43" fontSize="9" fontWeight="900" fontStyle="italic" textAnchor="middle" fill="#fffdf4">PATROL</text>
      <text x="101" y="40" fontSize="6" fontWeight="700" textAnchor="middle" fill="#e9b355">BP 32</text>
    </>}
    {!graphicsOnly && <>
      <path d="M69 10H84" stroke={left} strokeWidth="5"/><path d="M84 10H99" stroke={right} strokeWidth="5"/>
      <path d="M5 33V51H14" fill="none" stroke="#7e8993" strokeWidth="4"/>
    </>}
  </TrialProfile>;
}

function TransportProfile({color,police,graphicsOnly}:{color:string; police?:boolean; graphicsOnly?:boolean}) {
  const [left,right]=barColors(!!police);
  return <svg viewBox="0 0 160 80" aria-hidden="true">
    <path d="M10 56V37L29 32L41 14H148V57H9Z" fill={color} stroke="#70818e" strokeWidth="2"/>
    <path d="M33 33L43 18H59V33ZM73 19H89V27H73ZM98 19H114V27H98ZM123 19H139V27H123Z" fill="#344956"/>
    <path d="M65 14V54M40 54H111" stroke="#748596" strokeWidth="2"/>
    {police!==undefined && <>
      <path d="M67 48L72 33H123L148 28V40L126 48Z" fill={police?"#16202b":"#164935"}/>
      <path d="M68 49H126L148 41" stroke={police?"#b2c2d4":"#efb84f"} strokeWidth="2" fill="none"/>
      <text x="101" y="44" fontSize="11" fontWeight="900" textAnchor="middle" fill="#f8f9ed">{police?"SWAT":"PATROL"}</text>
      <circle cx="50" cy="42" r="6" fill="#1c4038" stroke="#dfb972" strokeWidth="2"/>
      {!graphicsOnly && <>
        <path d="M40 10H51" stroke={left} strokeWidth="5"/><path d="M51 10H62" stroke={right} strokeWidth="5"/>
        <path d="M6 30V53H12" fill="none" stroke="#8697a0" strokeWidth="4"/>
      </>}
    </>}
    {[30,121].map(x=><g key={x}>
      <circle cx={x} cy="56" r="14" fill="#151b1e" stroke="#48535b" strokeWidth="2"/>
      <circle cx={x} cy="56" r="6" fill="#7e8e96" stroke="#bac6c7" strokeWidth="2"/>
    </g>)}
  </svg>;
}

function Bar({police}:{police:boolean}) {
  const [left,right]=barColors(police);
  return <svg viewBox="0 0 160 80" aria-hidden="true">
    <path d="M32 55V41H128V55" stroke="#8394a2" strokeWidth="8" fill="none"/>
    <rect x="12" y="21" width="136" height="26" rx="6" fill="#263447" stroke="#bbc7cf" strokeWidth="3"/>
    {[18,39,60,82,103,124].map(x=><rect key={x} x={x} y="26" width="18" height="15" rx="2" fill={x<80?left:right}/>)}
    <path d="M19 30H140" stroke="#fff8" strokeWidth="3"/>
  </svg>;
}

const guard=<svg viewBox="0 0 160 80" aria-hidden="true" strokeLinejoin="round">
  {[20,43,66].map(y=><path key={y} d={`M39 ${y}H121`} stroke="#798691" strokeWidth="5"/>)}
  {[35,113].map(x=><g key={x} transform={`translate(${x} 0)`}>
    <path d="M-2 71V19L2 9H13V71Z" fill="#222d33" stroke="#89969f" strokeWidth="2"/>
    <rect x="2" y="16" width="7" height="48" rx="3" fill="#101416"/>
  </g>)}
</svg>;

export function ValleyControls({look,preview,tactical=false}:{tactical?:boolean; look:StreetLook; preview:(next:StreetLook)=>void}) {
  const {parts,paint,tone}=look;
  const gear=parts.patrol ?? bare;
  const noGear=!gear.graphics && !gear.lightbar && !gear.guard;
  const update=(patrol:typeof parts.patrol)=>{
    const next={...parts,patrol};
    if (!patrol) delete next.patrol;
    preview({...look,parts:next});
  };
  const id=tactical?transportId:valleyId;
  const kit=tactical?transportKit:valleyKit;
  const service=tactical?"SWAT":"Police";
  const profile=(police:boolean,graphicsOnly=false)=>tactical
    ? <TransportProfile color={police?kit.policePaint.color:kit.paint.color} police={police} graphicsOnly={graphicsOnly}/>
    : <Profile police={police} graphicsOnly={graphicsOnly}/>;
  const unmarked=(color:string)=>tactical
    ? <TransportProfile color={color}/>
    : <TrialProfile body="suv" fit="factory" color={color}/>;
  const marked=profile(false);
  return <details name="trial-finish" className="work-print street-kit">
    <summary style={{minHeight:44}}><KitThumb>{marked}</KitThumb>{borderPatrolLabel} · {kit.label}</summary>
    <div>
      <KitGrid label={borderPatrolLabel}>
        {[false,true].map(police=>{
          const color=police ? kit.policePaint : kit.paint;
          const active=paint.color===color.color && paint.finish===color.finish && gear.guard &&
            patrolSelected(gear,"graphics",police) && patrolSelected(gear,"lightbar",police);
          return <KitCard key={String(police)} label={police?service+" kit":"Patrol kit"}
            data-border-set={police?undefined:id} data-police-set={police?id:undefined}
            picture={police?profile(true):marked} aria-pressed={active}
            onPress={()=>preview({...look,paint:color,parts:{...parts,patrol:police?valleyPolice:fullPatrol}})}/>;
        })}
        <KitCard label={tactical?"Factory truck":"Factory SUV"} data-street-reset aria-pressed={noGear && !paint.color && tone===factoryStreet.tone}
          picture={unmarked(kit.stock)} onPress={()=>preview(factoryStreet)}/>
        <KitCard label="Remove gear" badge="Keep paint" data-border-clear aria-pressed={noGear}
          picture={unmarked(paint.color||kit.stock)} onPress={()=>update(undefined)}/>
      </KitGrid>
      <KitGrid label="Patrol equipment">
        {(["graphics","lightbar"] as const).flatMap(slot=>[false,true].map(police=>
          <KitCard key={slot+police} data-border-part={police?undefined:slot} data-police-part={police?slot:undefined}
            label={(police?service:"Patrol")+" "+slot} aria-pressed={patrolSelected(gear,slot,police)}
            picture={slot==="graphics"?profile(police,true):<Bar police={police}/>}
            onPress={()=>update(togglePatrolPart(gear,slot,police))}/>))}
        <KitCard label={tactical?"Grille guard":"Brush guard"} data-border-part="guard" picture={guard} aria-pressed={gear.guard}
          onPress={()=>update(togglePatrolPart(gear,"guard"))}/>
      </KitGrid>
    </div>
  </details>;
}
