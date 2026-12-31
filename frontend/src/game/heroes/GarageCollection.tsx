import { useRef, useState } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { crystalPaints, market, placeOrder, type Order } from "./garageOrders";
import { collectionLabel } from "./vehicleMenuFlow";
import { VehiclePortrait } from "./VehicleLayers";
import { KitFace, KitGrid, kitCardClass } from "./KitCard";
import { entries } from "./workshopCatalog";
import "./garageCollection.css";

type Preview = (paint:typeof crystalPaints[number])=>void;
export function CrystalPreview({preview}:{preview:Preview}){
  return <div className="garage-collection">
    <div className="panel-color-title">Veyrite · preview only</div>
    {crystalPaints.map(p=><button type="button" key={p.id} data-crystal={p.id} onClick={()=>preview(p)}>
      {p.name}<small>Preview</small></button>)}
  </div>;
}
const avb=(amount:number)=>amount.toLocaleString("en-US")+" AVB";
const price=(order:Order)=>order.veyrite ? order.veyrite+" Veyrite" : avb(order.avb);

export function GarageCollection({owner,slot,vehicle,disabled,preview,flush}:{
  owner:string;slot:string;vehicle:string;disabled:boolean;preview:Preview;flush:()=>Promise<boolean>;
}){
  const career=useSocialStore(s=>s.view?.profile.progression);
  const [target,choose]=useState(vehicle);
  const [quote,review]=useState<Order|null>(null);
  const [pending,wait]=useState(false);
  const [message,report]=useState("");
  const sending=useRef(false);
  const garage=career?.garage_collection;
  if(!garage || !career)return null;
  const {garage_revision:revision,cosmetics_revision:cosmetics,cash=0,garage_vehicles:titles=[]}=career;
  if(revision==null || cosmetics==null)return null;
  const models=new Map<string,typeof entries[number]>();
  for(const item of entries){
    const id=item.hero?.vehicle??item.id;
    if(item.access==="preview" || models.has(id) || (id!==vehicle && (!market[id] || titles.includes(id) || id==="ae86")))continue;
    models.set(id,item);
  }
  const model=models.get(target);
  if(!model)return null;
  const count=garage.counts[target]??Number(titles.includes(target));
  const active=garage.active[target]??1;
  const loaner=target==="brz" && active===1;
  const owned=garage.finishes[target]??[];
  const order=(kind:Order["kind"],number:number):Order=>({
    vehicle:target,number,kind,revision,cosmetics,avb:kind==="buy"?market[target]??16000:0,
    veyrite:kind==="tideglass"?1:kind==="nightfall"?3:0,
  });
  const busy=pending || disabled;
  const buy=order("buy",count+1);
  const check=(chosen:Order)=>{report("");review(chosen);};
  async function submit(chosen:Order){
    if(busy||sending.current)return;
    sending.current=true;
    wait(true);
    report("");
    try {
      if(!await flush())throw Error("Save your changes first.");
      if(!await placeOrder(owner,slot,chosen))throw Error("Reopen the garage to check your cars.");
      report(chosen.kind==="tideglass"?"Tideglass unlocked. Preview it below, then apply.":
        chosen.kind==="select"?"Car selected.":model?.name+" #"+chosen.number+
          (count?" added. Select it above.":" added. Open it in your garage."));
      choose(vehicle);
    } catch(e){report(e instanceof Error?e.message:"Refresh your garage.");}
    finally {sending.current=false;wait(false);review(null);}
  }
  return <section className="garage-collection" aria-label={collectionLabel}>
    <div className="panel-color-title">{collectionLabel} <small>{avb(cash)} · {garage.veyrite} Veyrite</small></div>
    {target===vehicle && <div className="copy-row" role="group" aria-label="Car number" data-controller-row>
      {Array.from({length:count},(_,i)=>i+1).map(n=>
        <button key={n} data-car-number={n} type="button" aria-pressed={active===n}
          disabled={busy||active===n||!!quote} onClick={()=>void submit(order("select",n))}>
          #{n}{target==="brz"&&n===1?" Loaner":""}{active===n?" · Active":""}</button>)}
    </div>}
    <div className="panel-color-title">{model.name}</div>
    {quote ? <>
      <p>{quote.kind==="tideglass"?"Unlock Tideglass for every owned "+model.name:
        "Add "+model.name+" #"+quote.number+(quote.kind==="nightfall"?" with Nightfall":"")}?</p>
      <div className="copy-row" data-controller-row>
        <button type="button" disabled={busy} onClick={()=>review(null)}>Cancel</button>
        <button type="button" disabled={busy} data-confirm-order onClick={()=>void submit(quote)}>Confirm · {price(quote)}</button>
      </div>
    </> : <>
      <button type="button" data-order="buy" disabled={busy||cash<buy.avb} onClick={()=>check(buy)}>
        {count?"Add car #"+buy.number:"Buy first car"}<small>{price(buy)}</small>
      </button>
      {model.hero && crystalPaints.map(p=>{
        const has=owned.includes(p.id);
        const bundle=p.id==="nightfall";
        if(has && loaner || !has && (bundle?!market[target]:!count||loaner))return null;
        const offer=order(p.id,bundle?count+1:active);
        return <button type="button" key={p.id} data-crystal={p.id} disabled={busy||(!has&&garage.veyrite<offer.veyrite)}
          onClick={()=>has?preview(p):check(offer)}>
          {p.name}{has?"":bundle?" + car #"+offer.number:" finish"}<small>{has?"Preview":price(offer)}</small>
        </button>;
      })}
    </>}
    <p role="status">{pending?"Checking garage…":message || (disabled?"Apply or discard edits before switching cars.":
      loaner?"Owned cars can fit rare paint.":"")}</p>
    {!quote && models.size>1 && <>
      <div className="panel-color-title">Road showroom</div>
      <KitGrid label="Road showroom">
        {Array.from(models,([id,item])=>
          <button type="button" key={id} className={kitCardClass} data-showroom-car={id}
            disabled={busy} aria-pressed={id===target} onClick={e=>{
              choose(id);review(null);report("");
              e.currentTarget.closest(".garage-collection")?.scrollIntoView?.({block:"start"});
            }}>
            <KitFace label={item.name} picture={<VehiclePortrait item={item}/>} badge={id===vehicle?"In garage":avb(market[id])}/>
          </button>)}
      </KitGrid>
    </>}
    <details><summary>Earn Veyrite</summary>
      <p>First Delivery +1 · One More Lap +1 · Rookie Cup title +2. Each pays once per character. A finish works on every owned copy of that model.</p>
    </details>
  </section>;
}
