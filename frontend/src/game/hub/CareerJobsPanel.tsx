import { useEffect, useRef, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { useSocialStore } from "../../store/social/socialStore";
import { currentStagingMarina } from "../social/stagingFleet";
import { activities, lapTime, receiveCareerTrial, useCareerTrial, type Activity, type Gig } from "./careerJobsModel";
import { formatAvenBits } from "./hubQuestModel";
import { receiveTeamRace, useTeamRace } from "./teamRaceModel";
import { TeamRacePanel } from "./TeamRacePanel";

const gigNames = { coder: "Coder", racing: "Racing" };
const diagnosticChoices = [
  ["change-units", "Switch the display to mph"],
  ["filter-spikes", "Filter brief sensor spikes"],
  ["tire-pressure", "Lower the tire pressure"],
] as const;

export function CareerJobsPanel({ daily }: { daily: boolean }) {
  const profile = useSocialStore(s => s.view?.profile);
  const world = useSocialStore(s => currentStagingMarina(s.view)?.id);
  const raceWorld = useSocialStore(s => s.view?.worlds.find(entry =>
    entry.id === s.view?.current_world_id && (entry.team_race || entry.staging_marina))?.id);
  const active = useCareerTrial(s => s.trial?.world_id === world ? s.trial : null);
  const race = useTeamRace(s => s.view?.world_id === world ? s.view?.heat : null);
  const [confirmation, confirm] = useState<Gig | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const career = profile?.progression?.driving_jobs;
  const rewards = profile?.daily_jobs;
  const gig = career?.gig;
  const signedIn = Boolean(profile?.active_character_id && rewards);

  useEffect(() => {
    if (world === undefined) return;
    let subscribed = true;
    void requestSocial("career_trial_get", { world_id: world }).then(result => {
      if (subscribed) receiveCareerTrial(result.trial, world);
    }).catch(() => {});
    return () => { subscribed = false; };
  }, [world]);

  async function send(action: string, fields: Record<string, string | number> = {}, drive = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      useInputStore.getState().releaseControls();
      const target = action.startsWith("team_race_") || action.startsWith("rookie_cup_") ? raceWorld : world;
      const result = await requestSocial(action, { world_id: target, ...fields });
      if (world !== undefined && "trial" in result && currentStagingMarina(useSocialStore.getState().view)?.id === world) {
        receiveCareerTrial(result.trial, world);
      }
      const current = useSocialStore.getState().view?.current_world_id;
      if (raceWorld !== undefined && "formats" in result && current === raceWorld) {
        receiveTeamRace(result, raceWorld);
      }
      if (action === "career_daily_claim" && typeof result.avb === "number") {
        setStatus(`Daily check-in earned +${formatAvenBits(result.avb)}.`);
      }
      if (action === "rookie_cup_decline") setStatus("Rookie Cup invite declined.");
      confirm(null);
      if (drive && current === target) {
        useGameStore.setState({ camera: "DEFAULT" });
        useUIStore.getState().closeOverlay();
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  const start = (activity: Activity) => void send("career_trial_start", { activity }, true);
  const canDrive = world !== undefined && !busy && signedIn;
  const canStart = canDrive && !active && (!race || race.phase === "results");
  const raceRank = (career?.time_trials ?? 0) >= 5 ? "Team Driver"
    : (career?.time_trials ?? 0) >= 2 ? "Race Driver" : "Club Rookie";
  const raceNext = (career?.time_trials ?? 0) < 2 ? "Race Driver at 2 timed laps"
    : (career?.time_trials ?? 0) < 5 ? "Team Driver at 5 timed laps" : null;
  const receipt = career?.last_receipt;

  return <>
    <div className="jobs-rank">
      <div><h2>{daily ? "Daily rewards" : "Harbor sidequests"}</h2>
        {daily && rewards && <span>{rewards.streak} {rewards.streak === 1 ? "day" : "days"} in a row</span>}</div>
      <strong aria-label="AvenBits balance">{formatAvenBits(profile?.progression?.cash ?? 0)}</strong>
    </div>
    {!signedIn && <p className="phone-app-status">Sign in to private staging and choose a character to get started.</p>}
    {error && <p className="jobs-error" role="alert">{error}</p>}
    {status && <p className="jobs-receipt" role="status">{status}</p>}
    {active && active.activity !== "team_race" && <article className="jobs-order jobs-order--active">
      <h3>{activities[active.activity]}</h3>
      {active.phase === "diagnose" ? <>
        <p>Route log · {active.sample_kph ?? 0} km/h across the rough section. The dash briefly jumped while the rest of the run was steady.</p>
        <p>“Works on my machine. My machine hasn’t met this pothole.” Stop the car and choose a fix to verify.</p>
        {diagnosticChoices.map(([id, label]) => <button key={id} type="button" disabled={busy}
          onClick={() => void send("career_trial_fix", { choice: id }, true)}>{label}</button>)}
      </> : active.phase === "retry" ? <>
        <p>The run left the course or changed vehicles. Return to the grid to retry.</p>
        <button type="button" disabled={!canDrive} onClick={() => start(active.activity)}>Restart at the grid</button>
      </> : active.phase === "settling" ? <p role="status">Saving your finish…</p>
        : <button type="button" onClick={() => useUIStore.getState().closeOverlay()}>Return to the run</button>}
      {active.phase !== "settling" && <button type="button" disabled={busy}
        onClick={() => void send("career_trial_cancel")}>Cancel run</button>}
    </article>}
    {daily && rewards ? <>
      <TeamRacePanel world={raceWorld} disabled={!signedIn || busy || Boolean(active && active.activity !== "team_race")}
        casual={rewards.casual} pay={rewards.casual_amount} action={send}/>
      <article className="jobs-order">
        <h3>Daily check-in</h3>
        <p>Day 1 pays 25 AVB. Keep checking in to reach 120 AVB per day from day 7.</p>
        <button type="button" disabled={!signedIn || busy || rewards.login}
          onClick={() => void send("career_daily_claim")}>
          {rewards.login ? "Claimed today" : `Claim ${formatAvenBits(rewards.login_amount)}`}
        </button>
      </article>
      <article className="jobs-order">
        <h3>Daily Club Lap</h3>
        <p>{formatAvenBits(rewards.lap_amount)} · Open to every character at the marina.</p>
        <button type="button" disabled={!canStart || rewards.lap} onClick={() => start("daily_lap")}>
          {rewards.lap ? "Completed today" : "Start Daily Club Lap"}
        </button>
      </article>
      <div className="jobs-order">
        <h3>Match rewards</h3>
        <p>Casual · {formatAvenBits(rewards.casual_amount)} · {rewards.casual ? "Paid today" : "Finish a Casual Team Race or eligible Quickplay match"}</p>
        <p>Competitive · {formatAvenBits(rewards.competitive_amount)} · {rewards.competitive ? "Paid today" : "Finish an eligible Competitive match"}</p>
        <p>One reward per activity per day. Resets at midnight UTC.</p>
      </div>
    </> : !daily && <>
      <TeamRacePanel world={raceWorld} disabled={!signedIn || busy || Boolean(active && active.activity !== "team_race")}
        rookieCup title={profile?.progression?.rookie_cup_title} action={send}/>
      {receipt && <p className="jobs-receipt" role="status">{activities[receipt.activity]} · +{formatAvenBits(receipt.avb)}
        {receipt.bonus > 0 && ` including ${formatAvenBits(receipt.bonus)} bonus`}
        {receipt.lap_ms !== null && ` · ${lapTime(receipt.lap_ms)}`}</p>}
      <article className="jobs-order">
        <h3>Side gig</h3>
        {gig ? <p>{gigNames[gig]} · 1 of 1 slots filled</p> : <>
          <p>Choose one side gig for this character. Both sidequests are open to everyone.</p>
          {confirmation ? <>
            <p>Confirm {gigNames[confirmation]} as this character’s side gig.</p>
            <div className="jobs-order-actions">
              <button type="button" disabled={busy} onClick={() => void send("career_gig_select", { gig: confirmation })}>
                Confirm {gigNames[confirmation]}
              </button>
              <button type="button" onClick={() => confirm(null)}>Back</button>
            </div>
          </> : <div className="jobs-order-actions">
            <button type="button" disabled={!signedIn || busy} onClick={() => confirm("coder")}>Choose Coder</button>
            <button type="button" disabled={!signedIn || busy} onClick={() => confirm("racing")}>Choose Racing</button>
          </div>}
        </>}
        <p>Coder earns 15 AVB extra on repeat diagnostics. Racing earns rank bonuses on Club Time Trials.</p>
      </article>
      <article className="jobs-order">
        <h3>It Works on My Machine</h3>
        <p>Drive the rough section, inspect the shop’s log, then verify your fix on another lap.</p>
        <button type="button" disabled={!canStart || Boolean(career?.diagnostic_done && gig !== "coder")}
          onClick={() => start("diagnostic")}>
          {career?.diagnostic_done ? gig === "coder" ? "Run another diagnostic · 60 AVB" : "Completed" : "Start diagnostic · 45 AVB"}
        </button>
      </article>
      <article className="jobs-order">
        <h3>One More Lap</h3>
        <p>Meet the Harbor Driving Club and follow its checkpoint loop.</p>
        <button type="button" disabled={!canStart || !career?.diagnostic_done || career?.lap_done}
          onClick={() => start("familiarization")}>
          {career?.lap_done ? "Completed" : career?.diagnostic_done ? "Start the club lap · 30 AVB" : "Finish the diagnostic to unlock"}
        </button>
      </article>
      <article className="jobs-order">
        <h3>Club Time Trial</h3>
        <p>{raceRank} · {career?.time_trials ?? 0} timed laps</p>
        <p>70 AVB base + {career?.racing_bonus ?? 15} AVB Racing bonus.</p>
        {raceNext && <p>Next rank · {raceNext}</p>}
        {career?.best_lap_ms != null && <p>Best club lap · {lapTime(career.best_lap_ms)}</p>}
        <button type="button" disabled={!canStart || gig !== "racing" || !career?.lap_done}
          onClick={() => start("time_trial")}>
          {gig !== "racing" ? "Requires Racing side gig" : career?.lap_done ? "Start timed lap" : "Finish One More Lap to unlock"}
        </button>
      </article>
    </>}
    {world === undefined && <p className="phone-app-status">The test course is in Harbor Flight &amp; Marina.</p>}
    {world !== undefined && signedIn && <article className="jobs-order">
      <button type="button" disabled={busy || active?.phase === "settling"}
        onClick={() => void send("career_trial_exit", {}, true)}>Return from the test apron</button>
    </article>}
  </>;
}
