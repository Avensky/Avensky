import { useRef, useState } from "react";
import { buildLabel } from "../../vehicles/fleetFamilies";
import { kitCardClass, KitFace, KitGrid } from "./KitCard";
import { VehiclePortrait } from "./VehicleLayers";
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
      <KitGrid label="Available builds">
        {offers.map(({item})=><button key={item.id} type="button" className={kitCardClass} data-add-build={item.id}
          aria-label={"Add "+buildLabel(item.id)+" to garage for free"} disabled={disabled||!!pending}
          onClick={()=>void add(item.id)}>
          <KitFace label={buildLabel(item.id) ?? item.name} picture={<VehiclePortrait item={item} family/>}
            badge={pending===item.id?"Adding…":"+ Add to garage"}/>
        </button>)}
      </KitGrid>
    </>}
    {message && <p role="status">{message}</p>}
  </>;
}
