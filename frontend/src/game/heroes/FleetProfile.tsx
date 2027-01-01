import { miataBaseId, miataModifiedId } from "../../vehicles/miataBase";
import { isElectraGlide } from "../../vehicles/electraFleet";
import { markSheetFailure, portraitRevision, sheetMatches } from "../preview/familyPortrait";
import {useTrialPortraitKey} from "../../vehicles/cosmetics/useTrialPaint";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { centennialId, coloradoId, lightbodyId, raptorCrewId, roadMetadata, tacticalId, usesPickupProfile, workshopPortraits } from "../../vehicles/stagingTestVehicles";
import { usePatrolPortrait } from "../preview/patrolPortraitStore";
import { useState } from "react";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";

// Static type illustrations. The 3D inspection is the only place a trial model is requested.
const profiles = {
  vito: "M5 41V32L9 28L22 25L36 12Q40 9 51 9H103Q111 9 112 18V41H101Q99 32 91 32Q83 32 81 41H38Q36 32 28 32Q20 32 18 41Z M26 25L38 14H48V25Z M52 14H68V25H52Z M52 29V40 M57 28H62 M39 7V5H51V7 M78 27L85 15 M78 15L85 27 M75 21H88 M82 32H103 M6 31H13",
  shvan: "M5 40V27L20 24L32 13L39 12V8H106L113 14V40H101Q99 32 91 32Q83 32 81 40H38Q36 32 28 32Q20 32 18 40Z M25 24L34 15H47V24Z M49 13V40 M39 28H44 M54 13H64V24H54Z M79 13V27 M73 16L85 24 M73 24L85 16 M5 31H16 M37 6V4H52V6 M102 13H107V17H102Z",
  tractor: "M8 41V18L13 9Q21 4 45 5L54 10V36H60V31H76V41H39L37 36L32 33H24L19 36L17 41Z M12 19L17 14H34V24H12Z M17 28H33V31 M38 13V30 M43 11V36 M50 36V9 M12 34H17 M7 37H14 M57 36H74 M79 41L81 36Q91 27 101 36L103 41H112V35H104 M82 30H104L106 26H87Z M40 44H75",
  tactical: "M6 40V30L12 25 24 23 35 11H51L55 8H108L113 14V41H102L98 35 93 33H88L82 36 80 41H39L37 36 31 33H25L19 36 17 41H6Z M27 23L36 14H46V23Z M48 12V39 M55 10V40 M61 15H71V22H61Z M77 15H87V22H77Z M93 15H103V22H93Z M37 27H44 M58 28H108 M4 29V43H15 M8 31H16 M33 10V7H44V10 M40 44H77 M111 25H114V34H111",
  valley: "M6 40V32Q8 28 16 27L33 25L48 14Q61 11 78 14L100 23L111 25L114 34L110 41H102 M80 41H39 M18 41H6 M39 25L50 16H60V25Z M64 16H76L94 25H64Z M38 26V39 M62 26V40 M55 29H59 M76 29H80 M8 31H19L16 34H8 M112 28H105L108 31H113 M42 37H77",
  lightbody: "M8 40V26L35 25 46 13H62V26H113V40H101 M81 40H38 M18 40H8 M40 25L48 16H59V25Z M62 28V40 M39 28V40 M53 30H57 M40 43H61 M7 29H17V33H7 M108 28V35H113 M6 25V40 M3 28H7 M3 38H7 M65 26V13H69L80 26 M64 11H70V13H64Z M14 40L19 34H36L40 40 M79 40L85 34H98L103 40",
  colorado: "M6 40V29L14 27 35 25 45 15H69L76 27H112V40H102 M80 40H39 M17 40H6 M39 27L47 18H56V27Z M59 18H67L72 27H59Z M57 28V40 M73 28V40 M44 31H48 M61 31H65 M41 43H77 M7 31H15 M108 30V35 M77 26L83 20 88 26 M45 12H68 M50 10V12 M61 10V12",
  centennial: "M4 39V24L10 21H32L43 11H70L77 22H114V38H103 M79 39H40 M16 39H4 M36 23L45 14H55V23Z M58 14H68L73 23H58Z M56 25V38 M75 24V39 M41 43H78 M6 26H15V30H6 M4 34H14 M77 21L84 12H103L110 21 M88 20L94 14 100 20 M111 26V31",
  raptorCrew: "M5 41V29L11 25 34 22 46 13H71L77 25H114V37L106 41H102 M80 41H39 M17 41H5 M39 25L47 16H56V25Z M59 16H69L73 25H59Z M57 27V41 M75 27V40 M5 29H17L14 33H6 M41 45H76 M40 30H45 M62 30H67 M16 40L21 33H35L40 41 M79 40L84 33H98L103 40 M106 28H113 M82 27H100",
  motorcycle: "M14 39Q19 30 32 31L44 36 57 35 65 25 76 24 87 33 M74 25 83 18 82 10 89 10 93 25 88 29 96 44 M81 20 74 17 69 17 M77 32 66 44H48L37 32 M17 31 18 23 38 23 44 26 53 26 50 30 37 30 M16 35H38V40H15Z M43 47H70L76 43 M86 33Q99 27 106 39",
  jet: "M6 43 39 39 64 26 79 26 87 12 92 12 91 30 111 34 109 40 78 41 50 53 41 53 55 42Z M25 41 34 35 45 36 M70 41 98 38",
  plane: "M6 38Q10 31 21 31H83L99 12H105L101 33 114 36 101 39Q96 44 72 44H20Q9 43 6 38Z M42 39 67 53H77L58 38 M43 31 62 21H72L59 31 M12 34H20L18 31 M26 36H75 M58 47h-9q-5 0-5-4h7",
  helicopter: "M10 40Q19 24 33 25H52L62 31 99 29 105 17H109L108 34 61 39 48 46H21Q12 45 10 40Z M16 34H32V26 M38 26V43H49V30H38 M25 46 22 52H54 M48 46 50 52 M42 25V17 M6 17H80 M99 25 112 38 M112 25 99 38",
  drone: "M42 30H78L73 40H47Z M15 24 42 37 M105 24 78 37 M15 26V20 M105 26V20 M3 20H29 M91 20H117 M48 40 39 48H34 M72 40 81 48H86 M55 41V46H65V41 M33 28V24 M87 28V24 M22 24H44 M76 24H98",
  sail: "M12 47Q55 50 108 43L96 54H27Z M61 7V47 M58 11 23 43 58 40Z M65 13 92 40 65 40Z M47 54 58 59 62 54",
  kayak: "M5 38Q57 44 115 38L106 43Q60 49 14 43Z M42 39 49 36H69L76 39 M29 21 37 22 42 27 37 28Z M41 27 79 47 85 47 93 53 84 52 79 47",
  launch: "M7 35Q48 44 109 39L104 49H25Z M44 38 54 30H63V39 M69 39V28H76V39 M54 30 61 23H76 M75 23 77 39 M105 40 111 36 114 39 111 48H107 M45 44H98",
  yacht: "M6 38Q46 43 114 41L104 52H24Z M27 40 44 31H89L104 41 M47 31 59 23H79L87 31 M65 23V16H75 M41 35H78L84 38H34 M59 27H76 M38 46H86 M94 46H100",
  ship: "M4 33 24 36H115L106 51H19Z M25 36V28H90V36 M36 28V21H79V28 M46 21V16H67V21 M58 16V9 M53 13H64 M27 40H103 M42 25H75 M30 32H85 M22 47H108",
  ferry: "M5 37H114L104 51H18Z M19 37V30H27V21H35V15H91V21H100V27H105V37 M27 25H96 M21 31H100 M34 19H90 M50 15V9H62L66 15 M75 15V9H83V15 M21 43H102",
  cargo: "M5 35 25 37H113L104 50H19Z M19 37V25H78V37 M34 25V37 M48 25V37 M63 25V37 M19 31H78 M86 37V17H101V37 M83 20H104V24H83Z M93 17V11 M20 45H105",
  car: "M7 43V36L15 32 37 28 49 21H75L94 30 111 32V43H100 M82 43H37 M19 43H7 M48 25 41 30H88L75 24H50Z M65 24V30 M43 34H77 M11 36H22 M100 35H111",
  forklift: "M7 44H51V24H55V49H8 M62 42V14H86L94 30H107V43H99 M83 43H69 M66 29V18H83L89 29Z M66 37H105 M55 33H62 M58 47H72 M77 32V37 M58 16V43",
  van: "M7 43V32L19 27 33 16H101Q109 16 109 26V43H99 M83 43H36 M20 43H7 M24 28 35 19H45V28Z M49 16V42 M56 20H102V34H56Z M8 36H16",
  bus: "M8 42V21Q8 16 14 16H107Q112 16 112 22V43H99 M83 43H36 M20 43H8 M10 31H110 M25 16V42 M42 17V31 M59 17V31 M76 17V31 M93 17V31 M9 36H111",
  truck: "M8 42V29L18 19H36V43 M8 42H20 M36 43H83 M99 43H111V38H39V13H110V38 M12 30 20 22H29V30Z M39 33H110 M45 17V29 M58 17V29 M71 17V29 M84 17V29 M97 17V29",
  tipper: "M7 42V30L15 21H34V42 M7 42H20 M36 43H83 M99 43H110V38H38 M38 23 48 36H96L112 16H32V22Z M13 30 18 24H28V30Z M55 22 61 35 M77 22 78 35 M88 35 95 21",
  excavator: "M11 42 16 25H29V42H11Z M7 42H50V32H31 M31 34 64 11 76 13 95 40 90 41 69 20 41 41 M94 37 107 48 88 52 81 49 94 45Z M10 47H50Q60 52 50 56H10Q2 52 10 47Z",
};

function fleetProfile(craft: StagingTestVehicle): keyof typeof profiles {
  const id = craft.id;
  if (id === "review-vito-ambulance") return "vito";
  if (id === "review-shvan-92") return "shvan";
  if (id === "review-s730-2016") return "tractor";
  if (id === tacticalId) return "tactical";
  if (id === "review-valley-32") return "valley";
  if (id === lightbodyId) return "lightbody";
  if (id === coloradoId) return "colorado";
  if (id === centennialId) return "centennial";
  if (id === raptorCrewId) return "raptorCrew";
  if (isElectraGlide(id)) return "motorcycle";
  switch (craft.motion) {
    case "helicopter": case "drone": return craft.motion;
    case "plane": return id.includes("737") ? "plane" : "jet";
    case "boat":
      if (/kayak/.test(id)) return "kayak";
      if (/dinghy|catamaran|iolla/.test(id)) return "sail";
      if (id.includes("container")) return "cargo";
      if (id.includes("cruise") && !id.includes("cruiser")) return "ferry";
      if (/yacht|cruiser/.test(id)) return "yacht";
      return craft.dimensions[2] > 10 ? "ship" : "launch";
    default:
      if (craft.fleetGroup === "car") return "car";
      if (id.includes("excavator")) return "excavator";
      if (id.includes("forklift")) return "forklift";
      if (id.includes("van")) return "van";
      if (id.includes("bus")) return "bus";
      return id.includes("tatra") ? "tipper" : "truck";
  }
}

export function FleetProfile({ craft }: { craft: StagingTestVehicle }) {
  const key = fleetProfile(craft);
  return <svg className="fleet-profile" aria-hidden="true" viewBox="0 0 120 66" stroke="currentColor"
    strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round" fill="currentColor" fillOpacity=".13">
    <path d={profiles[key]} />
    {key === "motorcycle" && <><circle cx="27" cy="44" r="10"/><circle cx="96" cy="44" r="10"/>
      <circle cx="27" cy="44" r="5"/><circle cx="96" cy="44" r="5"/></>}
    {key === "forklift" && <><circle cx="67" cy="44" r="8"/><circle cx="92" cy="44" r="6"/></>}
    {["colorado", "centennial", "raptorCrew", "lightbody", "valley", "tactical", "tractor", "vito", "shvan"].includes(key) && [28,91].map(cx =>
      <g key={cx}>
        <circle cx={cx} cy="43" r={key === "centennial" ? 10 : 8} strokeWidth="2.5" />
        <circle cx={cx} cy="43" r="4" />
      </g>)}
    {["truck", "tipper", "van", "bus", "car"].includes(key) && <>
      <circle cx="28" cy="43" r="7"/><circle cx="91" cy="43" r="7"/>
      <circle cx="28" cy="43" r="2.5"/><circle cx="91" cy="43" r="2.5"/>
    </>}
  </svg>;
}

// Decode only mounted cards. A failed image gets a local vector fallback.
export function FleetPortrait({ craft }: { craft: StagingTestVehicle }) {
  const key=useTrialPortraitKey(craft.id);
  const portrait=usePatrolPortrait(s=>s.keys[craft.id]===key?s.fleet[craft.id]:undefined);
  return <FleetArtwork craft={craft} portrait={portrait}/>;
}

// Build choices never subscribe to a saved copy, a draft or a player's finish.
export function FamilyPortrait({ craft }: { craft: StagingTestVehicle }) {
  const revision=portraitRevision(craft.id);
  const source=usePatrolPortrait(s=>s.family[craft.id]);
  return <FleetArtwork craft={craft} portrait={source?.revision===revision ? source.src : undefined}/>;
}

function FleetArtwork({ craft, portrait }: { craft: StagingTestVehicle; portrait?: string }) {
  const [failed,setFailed]=useState<string>();
  const revision=portraitRevision(craft.id);
  if (!portrait && (failed === revision || isElectraGlide(craft.id) || craft.id === "stage-silverado-ambulance")) return <FleetProfile craft={craft} />;
  // Never revive an earlier edition's branding or model after a repair.
  const row = roadMetadata.get(craft.id);
  if (!portrait && (row?.make === "Avensky" || usesPickupProfile(craft.id) || !sheetMatches(craft.id))) return <FleetProfile craft={craft}/>;
  const truck = workshopPortraits.indexOf(craft.id);
  // The two MX-5s share the factory shell. Use its rendered family tile
  // until this copy has its own paint, roof and spoiler capture.
  const slot = truck >= 0 ? truck : craft.id === miataBaseId && row?.index === -1
    ? roadMetadata.get(miataModifiedId)?.index : row?.index;
  if (!portrait && slot !== undefined) {
    const [columns, rows] = truck >= 0 ? [5, 1] : [6, 7];
    const atlas = truck >= 0 ? "/textures/vehicles/workshop-trucks.webp" : "/textures/vehicles/normalized-portraits.webp";
    if (slot < 0 || !stagingAssetsEnabled || !assetAvailable(atlas)) return <FleetProfile craft={craft}/>;
    return <span className="fleet-portrait" aria-hidden="true" style={{display:"block",position:"relative",overflow:"hidden",aspectRatio:"256 / 150"}}>
      <img key={revision} alt="" src={assetUrl(atlas)} decoding="async" draggable={false}
        onError={()=>{markSheetFailure(craft.id);setFailed(revision);}}
        style={{position:"absolute",maxWidth:"none",width:columns*100+"%",height:rows*100+"%",left:-100*(slot%columns)+"%",top:-100*Math.floor(slot/columns)+"%"}}/>
    </span>;
  }
  return <span className="fleet-portrait" aria-hidden="true">
    <img key={revision} alt="" src={portrait ?? `/images/fleet/${craft.id}.webp`} width="256" height="150"
      decoding="async" draggable={false} onError={() => setFailed(revision)}/>
  </span>;
}
