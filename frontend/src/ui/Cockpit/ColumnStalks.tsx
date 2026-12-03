/** Steering-column composition and command wiring. Layout lives in stalks/geometry;
 * Stalk owns gestures, inputStore owns requests, and Rust owns confirmations. */
import { memo } from "react";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { VehicleFlags, hasFlag } from "../../store/input/protocol/inputMasks";
import {
  selectWipers, setWiperInterval, useWiperMode, WIPER_MODES,
  WIPER_INTERVAL_MIN, WIPER_INTERVAL_MAX,
} from "./wiperMode";
import { useCockpitState } from "./useCockpitState";
import {
  Stalk,
  STALK_LAYOUTS,
  requestTurnSignal,
  stepTurnSignal,
} from "./stalks/index";
export const ColumnStalks = memo(function ColumnStalks({system,detailed=false}:{system?:"lights"|"wipers"|"cruise";detailed?:boolean}={}) {
  const automaticWipers = useWiperMode(s => s.automatic);
  const state = useCockpitState(),
    flags = useInputStore((s) => s.input.vehicleMask);
  const detent = hasFlag(flags, VehicleFlags.BLINKER_RIGHT)
    ? 1
    : hasFlag(flags, VehicleFlags.BLINKER_LEFT)
      ? -1
      : 0;
  const change = useInputStore.getState().setCockpit;
  return (
    <div
      className="column-stalks"
      role="group"
      aria-label="Steering column controls"
    >
      {(!system||system==="lights")&&<Stalk
        {...STALK_LAYOUTS.lights}
        {...(detailed?{scale:1.6,spacing:64,reach:40}: {})}
        label="Lights and turn signal stalk"
        words={["R", "L"]}
        asset="headlights.svg"
        mode={["OFF", "AUTO", "ON", "HIGH"][state.confirmed.lights]}
        disabled={!state.supported}
        latched
        repeat
        onHold={
          state.version >= 6
            ? (held) =>
                useInputStore
                  .getState()
                  .setHeadlightFlash(
                    "touch-actions",
                    held,
                    state.cabinMask ?? undefined,
                  )
            : undefined
        }
        detent={detent}
        onUp={() => stepTurnSignal(1)}
        onDown={() => stepTurnSignal(-1)}
        onTurn={() => change({ lights: (state.current.lights + 1) % 3 }, 6)}
        onCancel={() => requestTurnSignal(0)}
      />}
      {(!system||system==="wipers")&&<Stalk
        {...STALK_LAYOUTS.wipers}
        {...(detailed?{scale:1.6,spacing:64,reach:40}: {})}
        label="Wiper and washer stalk"
        words={["MIST", "NEXT"]}
        asset="windshield-wiper.svg"
        mode={automaticWipers ? "RAIN" : WIPER_MODES[state.confirmed.wipers]}
        disabled={!state.extended}
        onUp={() => change({}, 10)}
        onDown={() => {
          if (automaticWipers || state.current.wipers < 3)
            selectWipers(automaticWipers ? 1 : state.current.wipers + 1);
        }}
        onTurn={() => {
          if (!automaticWipers && state.current.wipers === 1) {
            const seconds = useWiperMode.getState().intervalSeconds;
            setWiperInterval(seconds >= WIPER_INTERVAL_MAX ? WIPER_INTERVAL_MIN : seconds + 1);
          } else useUIStore.getState().openCockpit("wipers");
        }}
      />}
      {(!system||system==="cruise")&&<Stalk
        {...STALK_LAYOUTS.cruise}
        {...(detailed?{scale:1.6,spacing:64,reach:40}: {})}
        label="Cruise control stalk"
        words={["RES+", "SET−"]}
        asset="cruise-control.svg"
        mode={state.confirmed.cruiseEnabled ? "ON" : "OFF"}
        disabled={!state.extended}
        repeat
        onUp={() => change({}, 8)}
        onDown={() => change({}, 9)}
        onTurn={() =>
          change(
            { cruiseEnabled: !state.current.cruiseEnabled, cruiseAction: 0 },
            4,
          )
        }
        onCancel={() => change({ cruiseAction: 3 }, 4)}
      />}
    </div>
  );
});
