import { useEffect, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore } from "../../store/session/networkStore";
import { ResourceFlags } from "../../store/telemetry/resourceMasks";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";

const ranges = ["2H", "Auto", "4H", "4L"] as const;
const locks = ["Off", "Rear", "Both"] as const;
type Setting = { range: typeof ranges[number]; lock: typeof locks[number] };
const tips = {
  "2H": "Rear drive · paved roads",
  Auto: "Front axle engages as needed",
  "4H": "Four-wheel drive · loose surfaces",
  "4L": "1.8× reduction · steep climbs and crawling",
};

async function selectDrive(vehicle: string, setting?: Setting) {
  const response = await requestSocial("trail_drive", { vehicle, setting });
  const next = response.setting as Setting | undefined;
  if (!next || !ranges.includes(next.range) || !locks.includes(next.lock)) {
    throw new Error("Unable to confirm transfer case.");
  }
  return next;
}

function TransferCase({ vehicle }: { vehicle: string }) {
  const [setting, setSetting] = useState<Setting>();
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    selectDrive(vehicle).then(result => {
      if (current) setSetting(result);
    }).catch((e: Error) => {
      if (current) setError(e.message);
    }).finally(() => { if (current) setPending(false); });
    return () => { current = false; };
  }, [vehicle]);

  async function choose(next?: Setting) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      setSetting(await selectDrive(vehicle, next));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to confirm shift.");
    } finally {
      setPending(false);
    }
  }
  const four = setting?.range === "4H" || setting?.range === "4L";
  const binding = useVehicleTelemetryStore(({ data }) =>
    four && data.signal === "live" && Boolean(data.resourceMask & ResourceFlags.DRIVELINE_BIND));
  return <fieldset className="transmission-mode" aria-busy={pending}>
    <legend>Transfer case</legend>
    <div className="cockpit-segments">
      {ranges.map(range => <button type="button" key={range} disabled={!setting}
        aria-pressed={setting?.range === range}
        onClick={() => choose({ range, lock: range === "4H" || range === "4L" ? setting?.lock ?? "Off" : "Off" })}>
        {range}
      </button>)}
    </div>
    <small>Axle locks</small>
    <div className="cockpit-segments" role="group" aria-label="Axle locks">
      {locks.map(lock => <button type="button" key={lock} disabled={!four}
        aria-pressed={setting?.lock === lock} onClick={() => setting && choose({ ...setting, lock })}>
        {lock}
      </button>)}
    </div>
    <small role="status">{pending ? "Checking transfer case…" : error ||
      (binding ? "4WD binding · Stop and release the throttle." : setting && tips[setting.range])}</small>
    {!error && <small>{binding ? "Select Auto for paved roads." :
      four ? "Stop to change locks or 4L. Unlock for tight turns." : "Choose 4H or 4L to use axle locks."}</small>}
    {error && <button type="button" onClick={() => choose()}>Refresh</button>}
  </fieldset>;
}

export function TrailControls() {
  const vehicle = useVehicleTelemetryStore(s => s.data.vehicleId.toLowerCase());
  const session = useNetworkStore(s => s.connected ? `${s.playerId}/${s.room_id}` : "");
  if (!session || !["sierra", "landcruiser", "fortuner"].includes(vehicle)) return null;
  return <TransferCase key={session + vehicle} vehicle={vehicle} />;
}
