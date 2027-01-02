import { useId, useState } from "react";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { rosterPortraitPath, VEHICLE_PORTRAIT } from "../../game/preview/vehiclePortraitFrame";
import { singleCabFordId, raptorCrewId } from "../stagingTestVehicles";
import { crewKit } from "./pickupPatrol";

// Each preset keeps its own render when a saved copy changes. Paint-only
// swatches and individual graphics preview the current color independently.
export function RaptorProfile({crew, color, trim="stock"}:{
  crew:boolean; color:string; trim?:"stock"|"police"|"graphics"|"patrol"|"street";
}) {
  const paint=useId();
  const [failed, setFailed]=useState("");
  const id=crew?raptorCrewId:singleCabFordId;
  const suffix=trim==="patrol"?(crew?"-ridge-62":"-dune-26"):
    trim==="police"?"-police":trim==="street"?"-canyon-copper":"";
  const path=rosterPortraitPath(id+suffix);
  const factory=trim==="stock" && color===(crew?crewKit.stock:"#979fa8");
  if ((suffix || factory) && stagingAssetsEnabled && assetAvailable(path) && failed!==path) {
    return <span className="fleet-portrait" data-raptor-cab={crew?"crew":"single"} aria-hidden="true">
      <img key={path} alt="" src={assetUrl(path)} width={VEHICLE_PORTRAIT.width} height={VEHICLE_PORTRAIT.height}
        style={{display:"block",width:"100%",height:"100%",objectFit:"contain"}}
        decoding="async" draggable={false} onError={()=>setFailed(path)}/>
    </span>;
  }
  const start=crew?68:91, rear=crew?42:65;
  const police=trim==="police", patrol=trim==="patrol", street=trim==="street";
  return <svg viewBox={crew?"0 0 244 118":"23 0 221 118"} className="fleet-profile"
    data-raptor-cab={crew?"crew":"single"} width="100%" height="100%" aria-hidden="true">
    <defs>
      <linearGradient id={paint} x2="0" y2="1">
        <stop stopColor="#f1f8ff"/><stop offset=".12" stopColor={color}/>
        <stop offset=".46" stopColor={color}/><stop offset=".49" stopColor="#c6dae5"/>
        <stop offset=".53" stopColor={color}/><stop offset=".78" stopColor={color}/>
        <stop offset="1" stopColor="#17202c"/>
      </linearGradient>
    </defs>
    <ellipse cx={crew?121:133} cy="98" rx={crew?111:100} ry="5" fill="#0007"/>
    <g transform={street?"translate(0 5)":undefined}>
      <path d={`M${start-56} 66H228L222 82H${start-43}Z`} fill="#101820"/>
      <path d={`M${start-60} 70V42H${start}L${start+3} 22Q${start+4} 18 ${start+11} 18H137Q143 18 147 22L169 41
        218 44L230 48V73L207 78H${start-46}Z`} fill={"url(#"+paint+")"} stroke="#cfdfeb" strokeWidth="1.2"/>
      <path d={`M${start-60} 41H${start}V74M${start+6} 39L${start+8} 24H138L159 41H${start+6}Z`} fill="#192938" stroke="#11202a"/>
      <path d="M118 25H138L157 40H128Z" fill="#577183"/>
      {crew&&<path d="M104 22V42" stroke="#111820" strokeWidth="5"/>}
      <path d={`M${start+7} 41V73M160 42V72M${start+11} 46h8`} stroke="#182530" fill="none"/>
      {crew&&<path d="M104 41V73M111 46h8" stroke="#192735"/>}
      <path d="M147 38H161L164 42H151Z" fill="#111923"/>
      <path d={`M${start-61} 46h9v16h-9`} fill="#df4439" stroke="#4d2225"/>
      <path d={`M${start-62} 68H${start-44}V75H${start-62}Z M213 65H234V74H216Z`} fill="#303b44" stroke="#6c7980"/>
      <path d="M211 49H229V62H221V55H211Z" fill="#fff2cb"/>
      <path d="M229 51V60" stroke="#f5a824" strokeWidth="3"/>
      <path d={`M${start} 77H167`} stroke="#141d24" strokeWidth="5"/>
      {street&&<path d="M91 78H157M50 41H91" stroke="#d19758" strokeWidth="3"/>}
      {(police||patrol||trim==="graphics")&&<>
        <path d={`M${start+9} 50H151L159 69H${start+6}L44 48H24V45H55Z`} fill={patrol?"#225943":"#eff7fc"}/>
        <path d={`M48 48L${start+6} 70H159`} fill="none" stroke={patrol?"#f2be58":"#52bce4"} strokeWidth="2"/>
        <text x="131" y="64" textAnchor="middle" fontWeight="900" fontSize="12"
          fill={patrol?"#fff":"#182e49"}>{patrol?"PATROL":"POLICE"}</text>
        {crew&&<text x="91" y="64" textAnchor="middle" fontWeight="900" fontSize="12" fill={patrol?"#f2be58":"#182e49"}>62</text>}
      </>}
      {(police||patrol)&&<>
        <path d="M107 15H137M236 46V72H229" stroke="#1c2937" strokeWidth="6" fill="none"/>
        <path d="M108 14h14" stroke="#fb4752" strokeWidth="5"/><path d="M122 14h14" stroke="#539fff" strokeWidth="5"/>
      </>}
      {[rear,192].map(x=><path key={x} d={`M${x-25} 78a25 25 0 0 1 50 0`} stroke="#27313b" strokeWidth="7" fill="#090f16"/>)}
    </g>
    {[rear,192].map(x=><g key={x} transform={"translate("+x+" 78)"}>
      <circle r="21" fill="#121820" stroke="#4b5660" strokeWidth="1.5"/>
      <circle r="13" fill="#26313c" stroke="#8696a0" strokeWidth="2"/>
      {[0,45,90,135].map(angle=><path key={angle} transform={"rotate("+angle+")"} d="M-2-12L0 0L2 12"
        fill="none" stroke={street?"#ca9557":"#c0cbd1"} strokeWidth="2.5"/>)}
      <circle r="4" fill="#4b545d" stroke="#d2d8d9"/>
    </g>)}
  </svg>;
}
