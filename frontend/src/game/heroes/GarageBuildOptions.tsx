import { useRef, useState } from "react";
import { buildLabel } from "../../vehicles/fleetFamilies";
import { FleetPortrait } from "./FleetProfile";
import { claimGarageBuild, type BuildOffer } from "./garageBuilds";

export function GarageBuildOptions({offers,owner,slot,disabled}:{
  offers:BuildOffer[]; owner:string; slot:string; disabled:boolean;
}) {
  const [pending,setPending] = useState("");
  const [message,setMessage] = useState("");
  const sending = useRef(false);
  async function add(vehicle:string) {
    if (disabled || sending.current) return;
    sending.current=true;
    setPending(vehicle);
    setMessage("");
    try {
      const added=await claimGarageBuild(owner,slot,vehicle);
      setMessage(added ? buildLabel(vehicle)+" added. Select it above." : "Reopen the garage to check your builds.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not add this build.");
    } finally {
      sending.current=false;
      setPending("");
    }
  }
  return <>
    {offers.length>0 && <>
      <div className="panel-color-title">Included with your vehicle</div>
      <div className="look-grid" role="group" aria-label="Available builds" data-controller-row data-controller-columns="2">
        {offers.map(({item})=><button key={item.id} type="button" className="look-tile" data-add-build={item.id}
          aria-label={"Add "+buildLabel(item.id)+" to garage for free"} disabled={disabled||!!pending}
          onClick={()=>void add(item.id)}>
          {item.craft && <FleetPortrait craft={item.craft}/>}
          <span>{buildLabel(item.id)}</span>
          <small>{pending===item.id?"Adding…":"+ Add to garage"}</small>
        </button>)}
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </>;
}
