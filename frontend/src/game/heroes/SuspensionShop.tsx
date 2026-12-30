import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { fittedSetting, installSuspension, rideFor, subscribeRide } from "../../net/rideSetup.ts";
import {
  kits,
  settingIds,
  suspensionSettings,
  hydraulicPresetFor,
  roadHeightMM,
  stanceFor,
  supportsActiveSuspension,
  supportsHydraulics,
  compactHydraulics,
  roadStance,
  type SettingId,
} from "../../net/suspensionKits.ts";
import { hopSuspension, previewSuspension } from "../preview/suspensionPreview.ts";
import { useSocialStore } from "../../store/social/socialStore";
import { garageVehicles } from "./garageAccess";
import { buySuspension, suspensionQuote } from "./suspensionPurchase";
import art from "./suspensionParts.webp";

export type RideView = "side" | "arch" | null;
type Props = {
  vehicle: string;
  speedUnit: "mph" | "kmh";
  view: (angle: RideView, explicit?: boolean) => void;
  close: () => void;
  standalone?: boolean;
  trial?: boolean;
  reduced?: boolean;
};
const nameFor = (id: SettingId | null) =>
  id === null ? "Custom tune" : (kits.find((k) => k.id === suspensionSettings[id].kit)?.title ?? "Stock");
function distance(value: number, unit: Props["speedUnit"]) {
  return (value > 0 ? "+" : "") + (unit === "mph" ? (value / 25.4).toFixed(2) + " in" : value + " mm");
}

export function SuspensionShop({
  vehicle,
  speedUnit,
  view,
  close,
  standalone = false,
  trial = false,
  reduced = false,
}: Props) {
  const installed = useSyncExternalStore(subscribeRide, () => fittedSetting(vehicle));
  const ride = useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const [id, setId] = useState<SettingId | null>(installed);
  const [notice, setNotice] = useState("");
  const option = id ? suspensionSettings[id] : null;
  const kit = kits.find((k) => k.id === option?.kit);
  const road = option?.ride ?? ride;
  const pose = id ? stanceFor(vehicle, id) : roadStance(road.height, vehicle);
  const dirty = id !== installed;
  const roadMM = roadHeightMM(vehicle, id, road);
  const hydraulic = hydraulicPresetFor(vehicle, id);
  const compact = compactHydraulics(vehicle);
  const airOnly = supportsActiveSuspension(vehicle) && !supportsHydraulics(vehicle);
  const parked = pose.front !== roadMM || pose.rear !== roadMM || pose.lean !== 0;
  const fitted = installed ? suspensionSettings[installed].kit : null;
  const titles = useSocialStore(garageVehicles);
  const profile = useSocialStore(s => s.view?.profile);
  const personal = !standalone && !trial && !!titles;
  const unlocked = personal ? profile?.progression?.garage_suspension?.[vehicle] : undefined;
  const charge = personal && kit && !unlocked?.includes(kit.id) && dirty;
  const purchase = charge && kit && id ? suspensionQuote(useSocialStore.getState(), vehicle, kit, id) : null;
  const quote = personal ? (charge && kit ? kit.price : 0) : kit && kit.id !== fitted ? kit.price : 0;
  const [approval, setApproval] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const confirming = !!purchase && approval === purchase.key;
  const blocked = !!charge && (!purchase || purchase.balance < quote);
  const price = quote.toLocaleString("en-US") + " AVB";
  const amount = (mm: number) => distance(mm, speedUnit);
  useLayoutEffect(() => previewSuspension(vehicle, id), [vehicle, id]);
  function select(next: SettingId | null) {
    if (pending.current) return;
    setApproval("");
    setId(next);
    setNotice("");
    // Keep a wheel close-up while comparing heights. A lean needs both sides in view.
    if (next === "left" || next === "right") view(null);
    else if (pose.lean) view("side");
  }
  async function install() {
    if (!id || !dirty || blocked || pending.current) return;
    if (charge) {
      if (!purchase || !kit) return;
      if (!confirming) {
        setNotice("");
        setApproval(purchase.key);
        return;
      }
      pending.current = true;
      setBusy(true);
      setApproval("");
      try {
        if (!await buySuspension(vehicle, kit, id, approval) || !mounted.current) return;
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Check your garage before trying again.");
        return;
      } finally {
        pending.current = false;
        setBusy(false);
      }
    }
    const saved = installSuspension(vehicle, id);
    setNotice((charge ? "Unlocked for this car. " : "") +
      (saved ? "Setup saved on this device." : "Setup saved for this session only."));
  }
  return (
    <div className="suspension-shop" role="region" aria-label="Suspension shop">
      <div className="ss-top" data-controller-row>
        <button
          type="button"
          data-ride-close
          aria-label={trial ? "Back to road setup" : standalone ? "Bodywork" : "Back to suspension"}
          onClick={close}
        >
          ‹ {trial ? "Road setup" : standalone ? "Bodywork" : "Suspension"}
        </button>
        <span>{dirty ? "Preview" : "Installed"}</span>
      </div>
      <h2>Suspension shop</h2>
      <div className="ss-kits" data-controller-row data-controller-columns="3">
        {kits.map((k, i) => (
          <button
            type="button"
            key={k.id}
            data-kit={k.id}
            disabled={airOnly && k.id === "hydraulic"}
            aria-pressed={kit === k}
            aria-label={k.title}
            onClick={() => select(fitted === k.id ? installed : k.first)}
          >
            <i
              aria-hidden="true"
              style={{ backgroundImage: "url(" + art + ")", backgroundPosition: i * 50 + "% 50%" }}
            />
            <strong>{k.short}</strong>
            <small>{airOnly && k.id === "hydraulic" ? "Unavailable" :
              fitted === k.id ? "✓ Installed" : unlocked?.includes(k.id) ? "Unlocked" : k.price.toLocaleString("en-US") + " AVB"}</small>
          </button>
        ))}
      </div>
      <div className="ss-title">
        <b>{kit?.title ?? (id ? "Factory suspension" : "Custom tune")}</b>
        <span>{option?.label ?? "Manual"}</span>
      </div>
      <p>
        {compact && kit?.id === "hydraulic"
          ? "Lift either axle or lean to one side. Short travel keeps the tires clear of the body."
          : kit?.description ??
          "Select a kit to preview it on the car. The original setup stays fitted until you install."}
      </p>
      {kit && !(airOnly && kit.id === "hydraulic") && (
        <div
          className="ss-modes"
          data-controller-row
          data-controller-columns={kit.id === "hydraulic" ? 3 : 2}
        >
          {settingIds
            .filter((key) => suspensionSettings[key].kit === kit.id)
            .map((key) => (
              <button
                type="button"
                key={key}
                data-mode={key}
                aria-pressed={id === key}
                onClick={() => select(key)}
              >
                {suspensionSettings[key].label}
              </button>
            ))}
          {kit.id === "hydraulic" && !compact && (
            <button
              type="button"
              className="ss-hop"
              data-ride-hop
              disabled={reduced || id !== "level"}
              title={reduced ? "Hops are disabled by reduced motion" :
                id !== "level" ? "Select Level to hop" : "Bounce the front axle once"}
              onClick={() => {
                view("side");
                hopSuspension(vehicle);
              }}
            >
              {reduced ? "Hop off" : id !== "level" ? "Level to hop" : "↑ Front hop"}
            </button>
          )}
        </div>
      )}
      <div className="ss-readings" aria-live="polite">
        <div>
          <span>{pose.lean ? "Left" : "Front"}</span>
          <b>{amount(pose.lean ? pose.front + pose.lean : pose.front)}</b>
        </div>
        <div>
          <span>{pose.lean ? "Right" : "Rear"}</span>
          <b>{amount(pose.lean ? pose.front - pose.lean : pose.rear)}</b>
        </div>
        <div>
          <span>{hydraulic ? "Driving" : "Road"}</span>
          <b>{amount(roadMM)}</b>
        </div>
      </div>
      {trial ? (
        <p>Applies on a fresh fleet spawn. If this car is already out, switch vehicles and return.
          {hydraulic && " The car levels in motion."}</p>
      ) : hydraulic ? (
        <p>
          {standalone
            ? "The car holds this pose at rest and levels in motion. This demo saves locally."
            : "On your next practice drive, the car holds this pose at rest and levels in motion."}
        </p>
      ) : (
        <p>
          {parked ? "Parked preview only. " : ""}
          {standalone
            ? "Road shows the in-game practice height. This demo saves locally."
            : "Road height applies on the next fresh practice spawn."}
        </p>
      )}
      <div className="ss-controls" data-controller-row>
        <button type="button" onClick={() => view("side", true)}>
          {trial ? "Exterior" : "Side view"}
        </button>
        <button type="button" onClick={() => view("arch", true)}>
          Wheel gap
        </button>
        <button type="button" onClick={() => select("stock")} disabled={id === "stock"}>
          Stock
        </button>
      </div>
      <div className="ss-status" role="status">
        {notice ||
          "Fitted · " +
            nameFor(installed) +
            (installed && installed !== "stock" ? " / " + suspensionSettings[installed].label : "")}
      </div>
      <div className="ss-checkout">
        <div className="ss-quote">
          <span>{!personal ? "Estimate · No charge" : !charge ? "Free to fit" :
            !purchase ? "Connect your career" : blocked ? "Need " + (quote - purchase.balance).toLocaleString("en-US") + " more AVB" :
            confirming ? kit?.title + " · " + (purchase.balance - quote).toLocaleString("en-US") + " AVB left" :
            (kit?.id === "springs" ? "Common" : "Specialty") + " · Balance " + purchase.balance.toLocaleString("en-US") + " AVB"}</span>
          <b>{price}</b>
        </div>
        <div className="ss-actions" data-controller-row>
          <button type="button" disabled={!dirty || busy} data-ride-discard onClick={() => confirming ? setApproval("") : select(installed)}>
            {confirming ? "Cancel" : "Discard"}
          </button>
          <button type="button" disabled={!dirty || busy || blocked} data-ride-install onClick={install}>
            {busy ? "Saving…" : confirming ? "Buy · " + price : charge ? "Review purchase" : !dirty ? "Installed" : id === "stock" ? "Restore stock" : quote ? "Install kit" : "Save setting"}
          </button>
        </div>
      </div>
    </div>
  );
}
