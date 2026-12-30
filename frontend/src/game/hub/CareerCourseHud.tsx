import { useEffect, useRef } from "react";
import { useInputStore } from "../../store/input/inputStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useMotionView } from "../../store/session/networkViews";
import { useSocialStore } from "../../store/social/socialStore";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { activities, lapTime, useCareerTrial } from "./careerJobsModel";
import { formatAvenBits } from "./hubQuestModel";
import { raceSummary, raceTeamName, useTeamRace } from "./teamRaceModel";
import { PalmPracticeHud, PalmPracticeSession } from "./PalmPractice";
import "./careerCourse.css";

export function CareerCourseHud() {
  const room = useMotionView(s => s.room_id);
  const trial = useCareerTrial(s => s.trial?.world_id === room ? s.trial : null);
  const heat = useTeamRace(s => s.view?.world_id === room ? s.view.heat : null);
  const racer = heat?.racers.find(row => row.slot === heat.you?.slot);
  const race = racer && !racer.withdrawn && heat?.phase !== "results" ? heat : null;
  const goal = trial?.target;
  const distance = useMotionView(s => {
    const position = s.getMe()?.position;
    return position && goal ? Math.round(Math.hypot(position[0] - goal[0], position[2] - goal[2]) / 5) * 5 : undefined;
  });
  if (!trial && !race) return <PalmPracticeHud />;
  const message = !trial && race ? raceSummary(race)
    : trial?.phase === "diagnose" ? "Stop and inspect the log"
    : trial?.phase === "settling" ? "Saving the finish"
    : trial?.phase === "retry" ? "Return to the starting grid to retry"
    : trial ? `${trial.phase === "verify" ? "Verification" : "Checkpoint"} ${trial.checkpoint + 1}/${trial.checkpoints}${distance == null ? "" : ` · ${distance} m`}` : "";
  return <aside className="career-course-hud" aria-label="Current driving job">
    <div><strong>{race && racer ? race.rookie_cup ? "Rookie Cup" : `${race.size}v${race.size} · ${raceTeamName(racer.team)}`
      : trial && activities[trial.activity]}</strong><span>{message}</span></div>
    <button type="button" data-jobs-launcher onClick={() => {
      useInputStore.getState().releaseControls();
      useUIStore.getState().setOverlay("phone", "jobs");
    }}>{trial?.phase === "diagnose" ? "Inspect log" : "Jobs"}</button>
  </aside>;
}

export function CareerCourseReceipt() {
  const profile = useSocialStore(s => s.view?.profile);
  const career = profile && `${profile.id}:${profile.active_character_id ?? ""}`;
  const receipt = profile?.progression?.driving_jobs?.last_receipt;
  const room = useMotionView(s => s.room_id);
  const heat = useTeamRace(s => s.view?.world_id === room ? s.view.heat : null);
  const last = useRef<{ career: typeof career; id?: string }>(undefined);
  useEffect(() => {
    const previous = last.current;
    last.current = { career, id: receipt?.attempt };
    if (!receipt || !previous || previous.career !== career || previous.id === receipt.attempt) return;
    useMissionRadioStore.getState().publish({
      id: `career:${receipt.attempt}`,
      title: `+${formatAvenBits(receipt.avb)} · ${activities[receipt.activity]}`,
      message: receipt.lap_ms === null ? "Diagnostic fix verified." :
        `Lap recorded in ${lapTime(receipt.lap_ms)}${receipt.bonus > 0 ? ` · ${formatAvenBits(receipt.bonus)} Racing bonus` : ""}.`,
      kind: "complete",
    });
  }, [career, receipt]);
  useEffect(() => {
    if (heat?.invite?.state === "received") {
      useMissionRadioStore.getState().publish({
        id: `rookie-invite:${heat.id}`,
        title: "Rookie Cup invitation",
        message: "A teammate invited you. Open Phone → Jobs → Careers to accept.",
        kind: "update",
      });
    }
    if (heat?.phase !== "results" || !heat.you) return;
    useMissionRadioStore.getState().publish({
      id: `team-race:${heat.id}`,
      title: raceSummary(heat),
      message: heat.rookie_cup ? heat.you.payout ? `AE86 title earned · +${formatAvenBits(heat.you.payout)}`
        : "Rookie Cup results are in Jobs → Careers."
        : heat.you.payout ? `Casual Team Race · +${formatAvenBits(heat.you.payout)}`
          : "Casual Team Race results are in Jobs → Daily.",
      kind: "complete",
    });
  }, [heat]);
  return <PalmPracticeSession />;
}
