import { useLayoutEffect, useRef, useState } from "react";
import { selectFleetVehicle } from "../../net/fleetSelection";
import { requestSocial } from "../../net/socialClient";
import { useUIStore } from "../../store/menus/uiStore";
import { useInputStore } from "../../store/input/inputStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useMotionView } from "../../store/session/networkViews";
import { currentStagingMarina } from "../social/stagingFleet";
import { HAUL_TRUCK } from "../../vehicles/construction";
import { formatAvenBits } from "./hubQuestModel";
import { bayLabel, haulingOffers, jobFields, jobRank, liters, type JobsTab } from "./jobsModel";
import { CareerJobsPanel } from "./CareerJobsPanel";
import { stagingAssetsEnabled } from "../../assets/runtimeAssets";
import "./jobsBoard.css";

const EXCAVATOR = "stage-zbl-excavator";

export function JobsBoard({ field, selectField, dispatch, rideShare, harbor }: {
  field: JobsTab;
  selectField: (field: JobsTab) => void;
  dispatch: () => void;
  rideShare: () => void;
  harbor: boolean;
}) {
  const progress = useSocialStore(s => s.view?.profile.progression);
  const marina = useSocialStore(s => currentStagingMarina(s.view));
  const vehicle = useMotionView(s => s.getMe()?.vehicle_id);
  const haul = useMotionView(s => s.snapshot?.construction?.earthworks?.haul);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const panel = useRef<HTMLElement>(null);
  const career = progress?.hauling;
  const active = career?.active;
  const last = career?.last_receipt;
  const completed = (field === "hauling" ? career?.completed
    : field === "freight" ? progress?.freight_jobs : progress?.rideshare_jobs) ?? 0;
  const careerTab = field === "career" || field === "daily";
  const rank = jobRank(careerTab ? "hauling" : field, completed);
  const tabs = stagingAssetsEnabled ? { ...jobFields, career: { label: "Careers" }, daily: { label: "Daily" } } : jobFields;
  const onMachine = vehicle === EXCAVATOR || vehicle === HAUL_TRUCK;

  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
  }, []);

  async function command(action: "haul_accept" | "haul_cancel" | "machine", fields: Record<string, string>) {
    if (!marina || inFlight.current) return;
    const world = marina.id;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      if (action === "machine") await selectFleetVehicle(world, fields.vehicle, { route: "work" });
      else await requestSocial(action, { ...fields, world_id: world });
      if (action === "machine" &&
          currentStagingMarina(useSocialStore.getState().view)?.id === world &&
          useUIStore.getState().overlay === "phone") {
        useInputStore.getState().releaseControls();
        useGameStore.setState({ camera: "DEFAULT" });
        useUIStore.getState().closeOverlay();
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <section className="phone-app-page jobs-board" aria-label="Jobs board" ref={panel} aria-busy={pending}>
    <div className="jobs-fields" data-careers={stagingAssetsEnabled || undefined} role="group" aria-label="Job fields">
      {(Object.entries(tabs) as [JobsTab, { label: string }][]).map(([id, tab]) => <button type="button" key={id}
        aria-pressed={field === id} onClick={() => { setError(""); selectField(id); }}>
        {tab.label}
      </button>)}
    </div>
    {careerTab && <CareerJobsPanel key={field} daily={field === "daily"}/>}
    {!careerTab && <><div className="jobs-rank">
      <div><h2>{rank.current.name}</h2><span>{completed} completed</span></div>
      <strong aria-label="AvenBits balance">{formatAvenBits(progress?.cash ?? 0)}</strong>
      {rank.next && <div className="jobs-progress">
        <label htmlFor="jobs-rank-progress">{rank.next.name} · {completed}/{rank.next.required} jobs</label>
        <progress id="jobs-rank-progress" value={completed} max={rank.next.required}/>
      </div>}
    </div>
    {error && <p className="phone-app-status jobs-error" role="alert">{error}</p>}
    {field === "hauling" ? <>
      {last && <p className="jobs-receipt" role="status">Last delivery · {liters(last.liters)} · +{formatAvenBits(last.avb)}
        {last.complete && <span> · Contract complete</span>}</p>}
      {!marina && <p className="phone-app-status">Hauling contracts start in Harbor Flight &amp; Marina.</p>}
      {active && <article className="jobs-order jobs-order--active">
        <h3>{haulingOffers.find(offer => offer.id === active.offer)?.title ?? "Hauling contract"}</h3>
        <p>Aggregate Yard · {bayLabel(active.bay)}</p>
        <label htmlFor="job-volume">{liters(active.liters)} of {liters(active.target_liters)} delivered</label>
        <progress id="job-volume" value={Math.min(active.liters, active.target_liters)} max={active.target_liters}/>
        {marina && <div className="jobs-order-actions">
          <button type="button" disabled={pending} onClick={() => onMachine
            ? useUIStore.getState().closeOverlay()
            : void command("machine", { vehicle: EXCAVATOR })}>
            {onMachine ? "Return to work" : "Start at the excavator"}
          </button>
          <button type="button" disabled={pending || (onMachine && haul?.paymentPending)}
            onClick={() => void command("haul_cancel", { order: active.id })}>Cancel contract</button>
        </div>}
      </article>}
      {!active && <div className="jobs-offers">
        {haulingOffers.map(offer => {
          const locked = completed < offer.required;
          return <article key={offer.id} className="jobs-order">
            <h3>{offer.title}</h3>
            <p>{liters(offer.target_liters)} target · {formatAvenBits(offer.rate)} / 1,000 L</p>
            <button type="button" disabled={pending || locked || !marina}
              aria-label={locked ? `${offer.title} locked` : `Accept ${offer.title}`}
              onClick={() => void command("haul_accept", { offer: offer.id })}>
              {locked ? `Unlock at ${offer.required} completed jobs` : "Accept contract"}
            </button>
          </article>;
        })}
      </div>}
    </> : <article className="jobs-order">
      <h3>{field === "freight" ? "Freight Dispatch" : "Passenger fares"}</h3>
      <p>{field === "freight" ? "Drive a Sierra to the tow yard for cargo and flatbed jobs."
        : "Start a shift and complete pickups and drop-offs in Harbor Loop."}</p>
      <button type="button" onClick={field === "freight" ? dispatch : rideShare} disabled={!harbor}>
        {harbor ? (field === "freight" ? "Open Dispatch" : "Open Ride Share") : "Available in Harbor Loop"}
      </button>
    </article>}</>}
  </section>;
}
