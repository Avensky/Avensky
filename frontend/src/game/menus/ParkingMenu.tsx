import { useCallback, useEffect, useRef, useState } from "react";
import { TabbedMenu, type MenuRow } from "../../components/menus/TabbedMenu";
import { requestParking, type ParkingAction, type ParkingMap, type ResidenceId } from "../../net/parking";
import { useUIStore } from "../../store/menus/uiStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useParkingMap } from "../../store/world/parkingMap";

export function ParkingMenu() {
  const map = useParkingMap();
  const owner = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  const back = useUIStore(s => s.backToParentMenu);
  useEffect(() => {
    if (!map && useUIStore.getState().overlay === "parking") back();
  }, [map, back]);
  return map && <Reservation key={JSON.stringify([owner, map.world_id, map.revision])} {...map} />;
}

function Reservation({ world_id, revision }: ParkingMap) {
  const back = useUIStore(s => s.backToParentMenu);
  const resume = useUIStore(s => s.closeOverlay);
  const [parking, setParking] = useState<Awaited<ReturnType<typeof requestParking>>>();
  const [residence, setResidence] = useState<ResidenceId>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [confirmRelease, setConfirmRelease] = useState(false);
  const previousBay = useRef<string | undefined>(undefined);
  const pending = useRef<Promise<unknown> | null>(null);
  const run = useCallback(async (action: ParkingAction) => {
    if (pending.current) return;
    const request = requestParking(action, { world_id, revision }, residence);
    pending.current = request;
    setBusy(true);
    setError("");
    setConfirmRelease(false);
    try {
      const result = await request;
      if (pending.current !== request) return;
      setParking(result);
      const gps = useNavigationStore.getState();
      const routedBay = gps.destination?.parkingBayId;
      if (routedBay && routedBay !== result.bay?.id &&
          (action === "parking_get" ? !result.residences?.length : routedBay === previousBay.current)) gps.setDestination(null);
      previousBay.current = result.bay?.id;
      if (action === "parking_return" && useUIStore.getState().overlay === "parking") resume();
    } catch (reason) {
      if (pending.current === request) setError((reason as Error).message);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [world_id, revision, residence, resume]);
  useEffect(() => {
    void run("parking_get");
    return () => { pending.current = null; };
  }, [run]);

  const bay = parking?.bay;
  const currentHome = parking?.residences?.find(home => home.id === residence);
  const chooseBay = (home?: ResidenceId) => {
    setParking(undefined);
    setConfirmRelease(false);
    setResidence(home);
  };
  const cancel = () => setConfirmRelease(false);
  const rows: MenuRow[] = [];
  if (confirmRelease && bay) {
    rows.push(
      { id: "keep", label: "Keep my bay", action: cancel },
      { id: "confirm-release", label: "Confirm release", danger: true, action: () => run("parking_release") },
    );
  } else if (parking) {
    if (parking.residences?.length) {
      if (residence) rows.push({ id: "ordinary-bay", label: "My regular parking bay", action: () => chooseBay() });
      for (const home of parking.residences) {
        if (home.id !== residence) rows.push({ id: home.id, label: home.label,
          value: home.installed ? (home.reserved ? "Reserved" : "Available") : "Unavailable",
          action: () => chooseBay(home.id) });
      }
    }
    if (bay) {
      rows.push({
        id: "route", label: "Route to my bay", value: bay.name, adjustable: false,
        action: () => {
          const [x, y, z] = bay.position;
          useNavigationStore.getState().setDestination({ x, y, z, parkingBayId: bay.id });
          resume();
        },
      }, {
        id: "return", label: "Return car to my bay",
        description: parking.return_reason || "Stop your car first. The bay must be clear.",
        action: () => run("parking_return"),
      });
    }
    rows.push({
      id: "reserve", label: bay ? "Move reservation here" : "Reserve this bay",
      disabled: currentHome?.installed === false,
      description: residence ? "Stop your road car inside this home’s marked bay." : "Stop your road car inside a free marked bay.",
      action: () => run("parking_reserve"),
    });
    if (bay) rows.push({ id: "release", label: "Release my bay", danger: true, action: () => setConfirmRelease(true) });
  }
  if (error && residence && !parking) rows.push({ id: "ordinary-bay", label: "My regular parking bay", action: () => chooseBay() });
  if (error) rows.push({ id: "refresh", label: "Refresh reservation", action: () => run("parking_get") });
  return <TabbedMenu
    title={currentHome?.label ?? "Parking"}
    onBack={confirmRelease ? cancel : back}
    backLabel={confirmRelease ? "Cancel" : "Game menu"}
    tabs={[{
      id: "reservation", label: "My bay", icon: "parking",
      description: confirmRelease ? (residence ? `Release the ${currentHome?.label} parking reservation?` : `Release ${bay?.name} for another driver?`) :
        bay ? `Reserved · ${bay.name}` : currentHome ? (currentHome.installed ? "Park here to confirm this home bay." : "This home bay is unavailable.") : parking ? "No bay reserved in this world." : undefined,
      rows: busy ? rows.map(row => ({ ...row, disabled: true })) : rows,
      content: busy ? <p role="status">Checking parking…</p> : error ? <p role="alert">{error}</p> : null,
    }]}
  />;
}
