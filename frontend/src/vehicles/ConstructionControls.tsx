import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useMotionView } from "../store/session/networkViews";
import { useInputStore } from "../store/input/inputStore";
import { PlayerFlags } from "../store/input/protocol/inputMasks";
import { constructionActions, equipmentBindings } from "./construction";
import "./constructionControls.css";

function HoldEquipment({ flag, label, keyHint }: { flag: number; label: string; keyHint: string }) {
  const pointer = useRef<number | null>(null);
  const setHeld = (held: boolean) => useInputStore.getState().setHeldPlayerFlag("touch-actions", flag, held);
  const press = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || pointer.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    setHeld(true);
  };
  const release = (event?: PointerEvent<HTMLButtonElement>) => {
    if (event && pointer.current !== event.pointerId) return;
    pointer.current = null;
    setHeld(false);
  };
  const keyPress = (event: KeyboardEvent<HTMLButtonElement>, held: boolean) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) setHeld(held);
  };
  return <button type="button" onPointerDown={press} onPointerUp={release}
    onPointerCancel={release} onLostPointerCapture={release} onBlur={() => release()}
    onKeyDown={event => keyPress(event, true)} onKeyUp={event => keyPress(event, false)}>
    {label} <kbd>{keyHint}</kbd>
  </button>;
}

export function ConstructionControls() {
  const tool = useMotionView(s => s.snapshot?.construction?.equipment?.vehicle);
  const loaded = useMotionView(s => s.snapshot?.construction?.equipment?.loaded ?? false);
  const status = useMotionView(s => s.snapshot?.construction?.equipment?.status ?? "");
  const bucket = useMotionView(s => Math.round((s.snapshot?.construction?.equipment?.bucketSoil ?? 0) * 1000));
  const truck = useMotionView(s => Math.round((s.snapshot?.construction?.earthworks?.truckLoad ?? 0) * 1000));
  const dropping = useMotionView(s => Boolean(s.snapshot?.construction?.earthworks?.falling));
  const aligned = useMotionView(s => s.snapshot?.construction?.equipment?.dumpAligned ?? false);
  useEffect(() => () => {
    for (const action of equipmentBindings) {
      useInputStore.getState().setHeldPlayerFlag("touch-actions", action.flag, false);
    }
  }, [tool]);
  if (!tool) return null;
  const forklift = tool === "stage-forklift";
  return <section className="construction-controls" aria-label={forklift ? "Forklift controls" : "Excavator controls"}>
    <div className="construction-controls__buttons">
      {constructionActions(tool).map(action => <HoldEquipment key={action.flag} flag={action.flag}
        label={action.flag === PlayerFlags.CARGO_GRIP && loaded ? "Release pallet" : action.label} keyHint={action.key}/>)}
    </div>
    {forklift && <p role="status">{status || (loaded ? "Pallet secured. Lower the forks where you want to set it down." : "Stop with the lowered forks under a pallet, then grip.")}</p>}
    {!forklift && <>
      <p className="construction-controls__loads">Bucket <strong>{bucket} L</strong><span>Truck <strong>{truck} L</strong></span></p>
      <p role="status">{dropping ? "Dumping dirt…" : bucket > 0
        ? (aligned ? "Aligned over the truck. Open the bucket to dump."
          : "Raise the boom and swing left until the bucket is over the truck.")
        : status || "Open the bucket, lower it into the pile, then curl to scoop."}</p>
    </>}
  </section>;
}

