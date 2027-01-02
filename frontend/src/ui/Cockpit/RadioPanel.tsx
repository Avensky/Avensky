import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { catalogTrack } from "../../store/radio/lineup";
import { isPreview, previewNumber } from "../../store/radio/review";
import { RadioIcon } from "./RadioIcon";
import { memo, useEffect, useId, useRef, useState } from "react";
import { useMissionRadioStore } from "../../store/missions";
import {
  ensureRadioPreviews,
  loadRadioFiles,
  nextRadioTrack,
  previousRadioTrack,
  radioStations,
  restartRadio,
  rateSong,
  setRadioPower,
  setRadioVolume,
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
import { RadioDial } from "./RadioDial";
import { useSocialStore } from "../../store/social/socialStore";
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
function SongVotes({ summary = false }: { summary?: boolean }) {
  const id = useRadioStore(s => s.credits?.id);
  const powered = useRadioStore(s => s.powered);
  const ratings = useSocialStore(s => s.view?.radio_ratings);
  if (!id || !powered || !ratings) return null;
  const item = ratings[id];
  return <div className="song-votes">
    <button type="button" aria-label="Heart song" title="Play more often" aria-pressed={item?.mine === 1}
      onClick={() => void rateSong(1)}><RadioIcon name="heart" />{summary && (item?.hearts ?? 0)}</button>
    <button type="button" aria-label="Dislike song" title="Play less often" aria-pressed={item?.mine === -1}
      onClick={() => void rateSong(-1)}><RadioIcon name="dislike" />{summary && (item?.dislikes ?? 0)}</button>
  </div>;
}

const ListenerTotals = memo(function ListenerTotals() {
  const ratings = useSocialStore(s => s.view?.radio_ratings);
  const [open, setOpen] = useState(false);
  if (!ratings) return null;
  return <details className="radio-totals" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Listener ratings</summary>
    {open && <RatedTracks />}
  </details>;
});

function RatedTracks() {
  const ratings = useSocialStore(s => s.view?.radio_ratings);
  const status = useRadioStore(s => s.previews);
  const needsPreviews = !!ratings && Object.keys(ratings).some(id => id.startsWith("review-"));
  useEffect(() => {
    if (needsPreviews && status === "idle") void ensureRadioPreviews();
  }, [needsPreviews, status]);
  if (!ratings) return null;
  const rated = Object.keys(ratings).map(catalogTrack).filter(t => t !== undefined)
    .sort((a,b) => ratings[b.id].hearts - ratings[a.id].hearts);
  return <>
    {needsPreviews && status === "failed" && <button type="button" onClick={() => void ensureRadioPreviews()}>Retry previews</button>}
    {rated.length === 0 && <small>{needsPreviews && (status === "idle" || status === "loading") ? "Loading ratings…" : "No votes yet"}</small>}
    {rated.map(t => <div key={t.id}><span>{t.title} · {t.artist}</span>
      <span aria-label="Hearts">♥ {ratings[t.id].hearts}</span>
      <span aria-label="Dislikes">↓ {ratings[t.id].dislikes}</span>
      {ratings[t.id].mine !== 0 && <button type="button" aria-label={`Clear rating for ${t.title}`}
        onClick={() => void rateSong(0, t.id)}>Clear {ratings[t.id].mine === 1 ? "heart" : "dislike"}</button>}
    </div>)}
  </>;
}

export function RadioPanel({
  compact = false,
  singleRow = false,
  minimized = false,
  onMinimize,
  onMissionsToggle,
  onBrowse,
  missionsOpen = false,
  transportVisible = true,
}: {
  compact?: boolean;
  singleRow?: boolean;
  minimized?: boolean;
  onMinimize?: () => void;
  onBrowse?: () => void;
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
  const expanded = !compact && !singleRow && transportVisible;
  const stationMenu = stationsOpen && (
    <div id={stationMenuId} className="radio-stations" aria-label="Radio stations"
      onKeyDown={event => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        closeStations();
      }}>
      {onBrowse && <button type="button" style={{ gridColumn: "1 / -1" }}
        onClick={() => { closeStations(); onBrowse(); }}>Browse catalog</button>}
      {radioStations.map(station => (
        <button key={station.id} type="button" aria-pressed={radio.stationId === station.id}
          onClick={() => { void tuneRadioStation(station.id); closeStations(); }}>
          {station.label}
        </button>
      ))}
      <button type="button" onClick={() => { file.current?.click(); closeStations(); }}>
        Local files
      </button>
      {!expanded && <SongVotes summary />}
      <ListenerTotals />
      {radio.credits && (
        <small className="radio-credits">
          <a href={radio.credits.source} target="_blank" rel="noreferrer">{radio.credits.title} · {radio.credits.credit ?? radio.credits.artist}</a>
          {" · "}
          <a href={radio.credits.licenseUrl} target="_blank" rel="noreferrer">{radio.credits.license}</a>
          {isPreview(radio.credits) && ` · Preview #${previewNumber(radio.credits.id)} · ${radio.credits.content}`}
          {radio.credits.content === "Explicit title" && " · Explicit"}
        </small>
      )}
    </div>
  );
  const title = radio.powered ? radio.title || radio.station : "RADIO OFF";
  const volumeDial = <div className="radio-volume-dial"><RadioDial kind="volume" /></div>;
  const feedback = useMomentaryFeedback();
  const feedbackNotice = <>
    <ScreenNotice message={radio.message} eventId={radio.messageId} />
    <ScreenNotice message={radio.equipmentNotice} />
  </>;
  const mute = <button type="button" className="radio-power" aria-label="Radio mute"
    aria-pressed={radio.muted} title={radio.muted ? "Unmute radio" : "Mute radio"}
    onClick={toggleRadioMute}><RadioIcon name={radio.muted ? "muted" : "speaker"} /></button>;
  if (singleRow) return <div {...feedback} className="cockpit-radio radio-single-row" data-compact="true" data-powered={radio.powered}>
    {mute}
    <button type="button" className="radio-track-name" ref={sourceButton} aria-label="Radio source" aria-expanded={stationsOpen} aria-controls={stationsOpen ? stationMenuId : undefined} title={radio.station} onClick={() => setStationsOpen(open => !open)}>{radio.powered ? <RadioStatus fallback={radio.title || radio.station} /> : 'RADIO OFF'}</button>
    <button type="button" aria-label="Radio play or pause" aria-pressed={radio.playing} disabled={!radio.powered} onClick={() => void toggleRadio()}><RadioIcon name={radio.playing ? 'pause' : 'play'} /></button>
    <button type="button" aria-label="Radio next track" disabled={!radio.powered || radio.trackCount < 2} onClick={() => void nextRadioTrack()}><RadioIcon name="next" /></button>
    {volumeDial}
    {onMissionsToggle && <button type="button" aria-label="Toggle missions" aria-expanded={missionsOpen} title="Missions" onClick={onMissionsToggle}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 21V3m0 1h12l-3 5 3 5H6" /></svg></button>}
    {onMinimize && <button type="button" aria-label="Minimize radio" aria-expanded="true" onClick={onMinimize}>−</button>}
    {stationMenu}
    {feedbackNotice}
    <input ref={file} type="file" accept="audio/*" multiple hidden aria-label="Choose local audio" onChange={event => {const files = Array.from(event.target.files ?? []);if (files.length) void loadRadioFiles(files);event.target.value = '';}} />
  </div>;
  const playback = radio.playing ? "Playing" : radio.title ? "Paused" : "Choose a track";
  const subtitle = radio.artist || (expanded ? playback : radio.station);
  const volumeStep = (step: -1 | 1) => (
    <button type="button" aria-label={step > 0 ? "Volume up" : "Volume down"}
      disabled={!radio.powered || (step > 0 ? radio.volume >= 1 : radio.volume <= 0)}
      onClick={() => setRadioVolume((Math.round(useRadioStore.getState().volume * 20) + step) / 20)}>
      <RadioIcon name={step > 0 ? "volumeUp" : "volumeDown"} />
    </button>
  );
  const trackDial = <div className="radio-volume-dial radio-track-dial"><RadioDial kind="track" /></div>;
  const restart = <button type="button" aria-label="Radio restart track" title="Start from beginning"
    disabled={!radio.powered || !radio.trackCount} onClick={restartRadio}>
    <RadioIcon name="restart" />
  </button>;
  return (
    <div
      {...feedback}
      className="cockpit-radio"
      data-compact={compact}
      data-powered={radio.powered}
    >
      {expanded && volumeDial}
      <div className="radio-display" role={expanded ? "group" : undefined} aria-label={expanded ? "Now playing" : undefined}>
        {expanded && radio.powered && radio.title && (
          <span className="radio-station" title={radio.station}>{radio.station}</span>
        )}
        <strong title={expanded ? title : undefined}>
          {transportVisible ? title : (
            <button type="button" className="radio-source-title" aria-label="Radio source" ref={sourceButton}
              title={radio.station} aria-expanded={stationsOpen} aria-controls={stationsOpen ? stationMenuId : undefined}
              onClick={() => setStationsOpen(open => !open)}>{title} ▾</button>
          )}
        </strong>
        {!expanded && <SongVotes summary={!compact} />}
        {radio.powered && <RadioStatus fallback={subtitle} />}
        {!expanded && transportVisible && mute}
        {!transportVisible &&
          <button type="button" className="radio-power" aria-label="Radio power" role="switch"
            aria-checked={radio.powered} title={radio.powered ? "Turn radio off" : "Turn radio on"}
            onClick={() => void setRadioPower(!radio.powered)}><RadioIcon name="power" /></button>}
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
      {expanded && trackDial}
      {transportVisible && (
        <div className="radio-transport">
          {!expanded && trackDial}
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
          {expanded ? <>{restart}{volumeStep(-1)}{mute}{volumeStep(1)}</> : restart}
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
          {!expanded && volumeDial}
        </div>
      )}
      {expanded && <SongVotes summary />}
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
