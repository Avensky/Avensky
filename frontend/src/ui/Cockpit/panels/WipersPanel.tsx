import { useCallback, useEffect, useRef, type PointerEvent } from "react";
import { useControlRelease } from "../../../controls/useControlRelease";
import { useVehicleTelemetryStore } from "../../../store/telemetry/vehicleTelemetryStore";
import { useInputStore } from "../../../store/input/inputStore";
import {
  selectWipers, setWiperInterval, useWiperMode, WIPER_MODES,
  WIPER_INTERVAL_MIN, WIPER_INTERVAL_MAX,
} from "../wiperMode";
import { useCockpitState } from "../useCockpitState";
/** Only this visible page subscribes to the transient wipe-cycle telltale.
 * Washer contact owns its release; controller/assistive clicks give a short wash. */
export function WipersPanel() {
  const automatic = useWiperMode(s => s.automatic);
  const interval = useWiperMode(s => s.intervalSeconds);
  const { current, confirmed, supported, extended } = useCockpitState(),
    change = useInputStore.getState().setCockpit;
  const cycle = useVehicleTelemetryStore((s) =>
      Boolean((s.data.cabinMask ?? 0) & 32768),
    );
  const timer = useRef<number | null>(null);
  const washOwner = useRef<{ pointer: number | null; key: string | null } | null>(null);
  const releaseWasher = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (!washOwner.current) return;
    washOwner.current = null;
    useInputStore.getState().setCockpit({ washer: false }, 5);
  }, []);
  useControlRelease(releaseWasher);
  useEffect(() => {
    if (!supported) releaseWasher();
  }, [supported, releaseWasher]);
  const wash = (pointer: number | null, key: string | null) => {
    if (!supported || washOwner.current) return false;
    washOwner.current = { pointer, key };
    change({ washer: true }, 5);
    return true;
  };
  const finishPointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (washOwner.current?.pointer !== event.pointerId) return;
    event.stopPropagation();
    releaseWasher();
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return (
    <div className="cockpit-system wiper-controls">
      <div
        className="wiper-window"
        data-speed={confirmed.wipers || (cycle ? 1 : 0)}
      >
        <span />
        <span />
      </div>
      <div className="cockpit-segments" role="group" aria-label="Wiper stalk positions">
        {WIPER_MODES.map((label, index) => (
          <button
            key={label}
            type="button"
            disabled={!supported}
            aria-label={`Wipers ${["off", "intermittent", "low", "high"][index]}`}
            aria-pressed={!automatic && current.wipers === index}
            onClick={() => selectWipers(index)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="wiper-rain-assist"
        aria-label="Automatic rain assist"
        disabled={!supported}
        aria-pressed={automatic}
        onClick={() => selectWipers(automatic ? 0 : "auto")}
      >
        RAIN ASSIST <span>{automatic ? "ON" : "OFF"}</span>
      </button>
      {!automatic && current.wipers === 1 && <div className="wiper-interval">
        <label htmlFor="wiper-interval">Pause between sweeps <output htmlFor="wiper-interval">{interval}s</output></label>
        <input
          id="wiper-interval"
          type="range"
          role="slider"
          aria-label="Intermittent wiper pause"
          aria-disabled={!supported}
          aria-valuemin={WIPER_INTERVAL_MIN}
          aria-valuemax={WIPER_INTERVAL_MAX}
          aria-valuenow={interval}
          aria-valuetext={`${interval} seconds between sweeps`}
          min={WIPER_INTERVAL_MIN}
          max={WIPER_INTERVAL_MAX}
          step={1}
          value={interval}
          disabled={!supported}
          onChange={(event) => setWiperInterval(Number(event.currentTarget.value))}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
            if (step === undefined && event.key !== "Home" && event.key !== "End") return;
            event.preventDefault();
            event.stopPropagation();
            setWiperInterval(event.key === "Home" ? WIPER_INTERVAL_MIN
              : event.key === "End" ? WIPER_INTERVAL_MAX : interval + (step ?? 0));
          }}
        />
      </div>}
      <div className="wiper-actions">
        <button
          type="button"
          className="wash-button"
          disabled={!supported}
          aria-label="Hold to wash windshield"
          aria-description="Hold with touch, mouse, controller A, Space or Enter. Assistive activation gives a short wash."
          aria-pressed={current.washer}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            if (event.button !== 0 || !wash(event.pointerId, null)) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
          onLostPointerCapture={finishPointer}
          onBlur={releaseWasher}
          onKeyDown={(event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            event.stopPropagation();
            if (!event.repeat) wash(null, event.key);
          }}
          onKeyUp={(event) => {
            if (washOwner.current?.key !== event.key) return;
            event.preventDefault();
            event.stopPropagation();
            releaseWasher();
          }}
          onClick={(event) => {
            // Native pointer clicks follow their released hold. Navigation and
            // assistive activation have no contact lifetime, so bound that wash.
            if (event.detail !== 0 || !wash(null, null)) return;
            timer.current = window.setTimeout(releaseWasher, 400);
          }}
        >
          HOLD TO WASH
        </button>
        <button
          type="button"
          className="wash-button"
          disabled={!extended}
          onClick={() => change({}, 10)}
        >
          MIST · WIPE ONCE
        </button>
      </div>
      <small>Stalk up: single wipe. Down: next speed. Turn the ring in INT to change the pause.</small>
    </div>
  );
}
