import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { RadioIcon } from "./RadioIcon";
import { memo, useEffect, useId, useRef, useState } from "react";
import { useMissionRadioStore } from "../../store/missions";
import {
  loadRadioFiles,
  nextRadioTrack,
  previousRadioTrack,
  radioStations,
  restartRadio,
  setRadioVolume,
  setRadioPower,
  toggleRadio,
  toggleRadioMute,
  tuneRadioStation,
  useRadioStore,
} from "../../store/radio/radioStore";
import { ResourceFlags } from "../../store/telemetry/resourceMasks";
import {
  startVehicleTelemetry,
  useVehicleTelemetryStore,
} from "../../store/telemetry/vehicleTelemetryStore";
import { RotaryKnob } from "./RotaryKnob";
import { useMomentaryFeedback } from "./useMomentaryFeedback";

// Only a changed notice redraws this line; vehicle ticks do not redraw the radio.
const RadioStatus = memo(function RadioStatus({
  fallback,
}: {
  fallback: string;
}) {
  useEffect(startVehicleTelemetry, []);
  const bulletin = useMissionRadioStore((s) => s.current);
  const notice = useVehicleTelemetryStore(
    ({ data: { signal, resourceMask: mask } }) =>
      signal === "offline"
        ? "LINK LOST"
        : signal === "stale"
          ? "NO SIGNAL"
          : signal !== "live"
            ? "WAITING"
            : mask & ResourceFlags.STARVED
              ? "FUEL EMPTY"
              : mask & ResourceFlags.THERMAL_RECOVERY
                ? "LIMP HOME"
                : mask & ResourceFlags.HEAT_LOCK
                  ? "COOL ENGINE"
                : mask & ResourceFlags.HOT
                  ? "ENGINE HOT"
                  : mask & ResourceFlags.LOW_FUEL
                    ? "LOW FUEL"
                    : mask & ResourceFlags.DAMAGED
                      ? "REPAIR"
                      : mask & ResourceFlags.STARTING
                        ? "STARTING"
                        : "",
  );
  return (
    <small
      className="radio-vehicle-status"
      data-alert={Boolean(notice)}
      role={notice ? "status" : undefined}
      title={notice || bulletin?.message || fallback}
    >
      {notice ||
        (bulletin
          ? `${bulletin.kind === "complete" ? "MISSION COMPLETE · " : ""}${bulletin.title}`
          : fallback)}
    </small>
  );
});
export function RadioPanel({
  compact = false,
  singleRow = false,
  minimized = false,
  onMinimize,
  onMissionsToggle,
  missionsOpen = false,
  transportVisible = true,
}: {
  compact?: boolean;
  singleRow?: boolean;
  minimized?: boolean;
  onMinimize?: () => void;
  onMissionsToggle?: () => void;
  missionsOpen?: boolean;
  transportVisible?: boolean;
}) {
  const radio = useRadioStore(),
    file = useRef<HTMLInputElement>(null),
    sourceButton = useRef<HTMLButtonElement>(null);
  const [stationsOpen, setStationsOpen] = useState(false);
  const stationMenuId = useId();
  function closeStations() {
    setStationsOpen(false);
    sourceButton.current?.focus();
  }
  const stationMenu = stationsOpen && (
    <div id={stationMenuId} className="radio-stations" aria-label="Radio stations"
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        closeStations();
      }}>
      {radioStations.map(station => (
        <button key={station.id} type="button" aria-pressed={radio.stationId === station.id}
          onClick={() => { void tuneRadioStation(station.id); closeStations(); }}>
          {station.label}
        </button>
      ))}
      <button type="button" onClick={() => { file.current?.click(); closeStations(); }}>
        Local files
      </button>
      {radio.credits && (
        <small className="radio-credits">
          <a href={radio.credits.source} target="_blank" rel="noreferrer">{radio.credits.title} · {radio.credits.credit ?? radio.credits.artist}</a>
          {" · "}
          <a href={radio.credits.licenseUrl} target="_blank" rel="noreferrer">{radio.credits.license}</a>
          {radio.credits.content === "Explicit title" && " · Explicit"}
        </small>
      )}
    </div>
  );
  const feedback = useMomentaryFeedback();
  const feedbackNotice = <>
    <ScreenNotice message={radio.message} eventId={radio.messageId} />
    <ScreenNotice message={radio.equipmentNotice} />
  </>;
  if (singleRow) return <div {...feedback} className="cockpit-radio radio-single-row" data-compact="true" data-powered={radio.powered}>
    <button type="button" aria-label="Radio power" role="switch" aria-checked={radio.powered} title={radio.powered ? "Turn radio off" : "Turn radio on"} onClick={() => void setRadioPower(!radio.powered)}><RadioIcon name="power" /></button>
    <button type="button" className="radio-track-name" ref={sourceButton} aria-label="Radio source" aria-expanded={stationsOpen} aria-controls={stationsOpen ? stationMenuId : undefined} title={radio.station} onClick={() => setStationsOpen(open => !open)}>{radio.powered ? <RadioStatus fallback={radio.title || radio.station} /> : 'RADIO OFF'}</button>
    <button type="button" aria-label="Radio play or pause" aria-pressed={radio.playing} disabled={!radio.powered} onClick={() => void toggleRadio()}><RadioIcon name={radio.playing ? 'pause' : 'play'} /></button>
    <button type="button" aria-label="Radio next track" disabled={!radio.powered || radio.trackCount < 2} onClick={() => void nextRadioTrack()}><RadioIcon name="next" /></button>
    <div className="radio-volume-dial"><RotaryKnob label="Radio volume" disabled={!radio.powered} min={0} max={20} value={Math.round(radio.volume * 20)} readout={String(Math.round(radio.volume * 100))} onChange={v => setRadioVolume(v / 20)} action="Radio mute" actionText={radio.muted ? '×' : '♪'} active={radio.muted} onAction={toggleRadioMute} /></div>
    {onMissionsToggle && <button type="button" aria-label="Toggle missions" aria-expanded={missionsOpen} title="Missions" onClick={onMissionsToggle}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 21V3m0 1h12l-3 5 3 5H6" /></svg></button>}
    {onMinimize && <button type="button" aria-label="Minimize radio" aria-expanded="true" onClick={onMinimize}>−</button>}
    {stationMenu}
    {feedbackNotice}
    <input ref={file} type="file" accept="audio/*" multiple hidden aria-label="Choose local audio" onChange={event => {const files = Array.from(event.target.files ?? []);if (files.length) void loadRadioFiles(files);event.target.value = '';}} />
  </div>;
  return (
    <div
      {...feedback}
      className="cockpit-radio"
      data-compact={compact}
      data-powered={radio.powered}
    >
      <div className="radio-display">
        <strong>
          {radio.powered ? radio.title || radio.station : "RADIO OFF"}
        </strong>
        {radio.powered && <RadioStatus fallback={radio.artist || radio.station} />}
        <button
          type="button"
          className="radio-power"
          aria-label="Radio power"
          role="switch"
          aria-checked={radio.powered}
          title={radio.powered ? "Turn radio off" : "Turn radio on"}
          onClick={() => void setRadioPower(!radio.powered)}
        >
          <RadioIcon name="power" />
        </button>
        {onMissionsToggle && (
          <button
            type="button"
            className="radio-missions"
            aria-label="Toggle missions"
            aria-expanded={missionsOpen}
            title="Missions"
            onClick={onMissionsToggle}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path d="M6 21V3m0 1h12l-3 5 3 5H6" />
            </svg>
          </button>
        )}
        {onMinimize && (
          <button
            type="button"
            className="component-minimize"
            aria-label={minimized ? "Expand radio" : "Minimize radio"}
            aria-expanded={!minimized}
            onClick={onMinimize}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path d={minimized ? "M12 5v14M5 12h14" : "M5 12h14"} />
            </svg>
          </button>
        )}
      </div>
      {transportVisible && (
        <div className="radio-transport">
          <button
            type="button"
            aria-label="Radio previous track"
            title="Previous / replay"
            disabled={!radio.powered || !radio.trackCount}
            onClick={() => void previousRadioTrack()}
          >
            <RadioIcon name="previous" />
          </button>
          <button
            type="button"
            aria-label="Radio play or pause"
            disabled={!radio.powered}
            onClick={() => void toggleRadio()}
            aria-pressed={radio.playing}
          >
            <RadioIcon name={radio.playing ? "pause" : "play"} />
          </button>
          <button
            type="button"
            aria-label="Radio next track"
            title="Next track"
            disabled={!radio.powered || radio.trackCount < 2}
            onClick={() => void nextRadioTrack()}
          >
            <RadioIcon name="next" />
          </button>
          <button
            type="button"
            aria-label="Radio restart track"
            title="Start from beginning"
            disabled={!radio.powered || !radio.trackCount}
            onClick={restartRadio}
          >
            <RadioIcon name="restart" />
          </button>
          <button
            type="button"
            aria-label="Radio source"
            ref={sourceButton}
            title="Radio stations and local files"
            aria-expanded={stationsOpen}
            aria-controls={stationsOpen ? stationMenuId : undefined}
            onClick={() => setStationsOpen(open => !open)}
          >
            <RadioIcon name="source" />
          </button>
          <div className="radio-volume-dial">
            <RotaryKnob
              label="Radio volume"
              disabled={!radio.powered}
              min={0}
              max={20}
              value={Math.round(radio.volume * 20)}
              readout={String(Math.round(radio.volume * 100))}
              onChange={(v) => setRadioVolume(v / 20)}
              action="Radio mute"
              actionText={radio.muted ? "×" : "♪"}
              active={radio.muted}
              onAction={toggleRadioMute}
            />
          </div>
        </div>
      )}
      {stationMenu}
      {feedbackNotice}
      <input
        ref={file}
        type="file"
        accept="audio/*"
        multiple
        hidden
        aria-label="Choose local audio"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) void loadRadioFiles(files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
