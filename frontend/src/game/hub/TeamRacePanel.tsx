import { useEffect, useState } from "react";
import { requestSocial } from "../../net/socialClient";
import { useSocialStore } from "../../store/social/socialStore";
import { useUIStore } from "../../store/menus/uiStore";
import { lapTime } from "./careerJobsModel";
import { formatAvenBits } from "./hubQuestModel";
import { raceSummary, raceTeamName, receiveTeamRace, useTeamRace, type RaceTeam } from "./teamRaceModel";
import type { Progression } from "../../store/alpha/alphaStore";
import { formatCharacterName } from "../characters/characterName";

const teams: RaceTeam[] = ["red", "blue"];

export function TeamRacePanel({ world, disabled, casual, pay, rookieCup = false, title, action }: {
  world: number | undefined;
  disabled: boolean;
  casual?: boolean;
  pay?: number;
  rookieCup?: boolean;
  title?: Progression["rookie_cup_title"];
  action: (action: string, fields?: Record<string, string | number>, drive?: boolean) => Promise<void>;
}) {
  const view = useTeamRace(s => s.view?.world_id === world ? s.view : null);
  const teammates = useSocialStore(s => s.view?.teammates);
  const members = useSocialStore(s => s.view?.worlds.find(entry => entry.id === world)?.members);
  const [choosingFriend, chooseFriend] = useState(false);
  useEffect(() => {
    if (world === undefined) return;
    let active = true;
    void requestSocial("team_race_get", { world_id: world }).then(response => {
      if (active && useSocialStore.getState().view?.current_world_id === world) receiveTeamRace(response, world);
    }).catch(() => {});
    return () => { active = false; };
  }, [world]);
  const heat = view?.heat && Boolean(view.heat.rookie_cup) === rookieCup ? view.heat : null;
  const reserved = Boolean(view?.heat && !heat && view.heat.phase !== "results");
  const racer = heat?.racers.find(row => row.slot === heat.you?.slot);
  const canJoin = !heat || heat.phase === "lobby" || heat.phase === "results";
  const underway = heat && heat.phase !== "results";
  const invite = heat?.invite;
  const canInvite = rookieCup && view?.rookie_cup && !reserved && !invite &&
    (!heat || heat.phase === "results" || (heat.phase === "lobby" && racer));
  const friendsHere = choosingFriend
    ? teammates?.filter(friend => friend.online && members?.some(member => member.profile_id === friend.id))
    : undefined;
  return <article className="jobs-order">
    <h3>{rookieCup ? "Borrowed Keys · Rookie Cup" : "Casual Team Race"}</h3>
    {rookieCup ? <>
      <p>Two drivers race one lap in BRZs at the marina. Finish first after both drivers complete the lap to title a restored AE86 and earn 200 AVB.</p>
      {title && <p className="jobs-receipt" role="status">Your Name on the Title · Restored AE86 · {lapTime(title.lap_ms)} · +{formatAvenBits(title.avb)}.
        Select the AE86 in the Garage to drive it.</p>}
    </> : <>
      <p>Finish the checkpoint lap to earn today’s {formatAvenBits(pay ?? 0)} casual reward. Team score follows finish order.</p>
      {casual && <p>Today’s casual reward is already paid. You can still race.</p>}
    </>}
    {world === undefined && <p>Join Harbor Flight &amp; Marina to race.</p>}
    {view && (rookieCup ? !view.rookie_cup : view.formats.length === 0) && <p>This course has no grid for this race.</p>}
    {reserved && <p>The course is reserved for another race. Join once it finishes.</p>}
    {view && !reserved && !invite && canJoin && (!racer || heat?.phase === "results") && <div className="jobs-order-actions team-race-actions">
      {rookieCup ? view.rookie_cup && <button type="button" disabled={disabled}
        onClick={() => void action("rookie_cup_join", {}, true)}>{heat?.phase === "results" ? "Join another heat" : "Join Rookie Cup"}</button>
        : view.formats.map(size => <button key={size} type="button" disabled={disabled || Boolean(underway && heat?.size !== size)}
          onClick={() => void action("team_race_join", { team_size: size }, true)}>Join {size}v{size}</button>)}
    </div>}
    {canInvite && <>
      <button type="button" aria-expanded={choosingFriend} disabled={disabled}
        onClick={() => chooseFriend(!choosingFriend)}>Invite friend</button>
      {choosingFriend && <div className="jobs-order-actions" role="group" aria-label="Teammates in this world">
        {friendsHere?.length ? friendsHere.map(friend => <button key={friend.id} type="button" disabled={disabled}
          onClick={() => { chooseFriend(false); void action("rookie_cup_invite", { target: friend.id }); }}>
          Invite {formatCharacterName(friend.name)}
        </button>) : <p>Meet an accepted teammate in this world to invite them.</p>}
      </div>}
    </>}
    {heat && invite?.state === "received" && <>
      <p role="status">{formatCharacterName(heat.racers[0]?.name ?? "Your teammate")} invited you to the Rookie Cup.</p>
      <div className="jobs-order-actions">
        <button type="button" disabled={disabled}
          onClick={() => void action("rookie_cup_accept", { heat_id: heat.id }, true)}>Accept and join heat</button>
        <button type="button" disabled={disabled}
          onClick={() => void action("rookie_cup_decline", { heat_id: heat.id })}>Decline</button>
      </div>
    </>}
    {invite?.state === "sent" && <p role="status">Waiting for {formatCharacterName(invite.name)}. Their seat is held for two minutes.</p>}
    {invite?.state === "reserved" && <p>The second seat is reserved for an invited driver.</p>}
    {heat && <>
      <p className="team-race-status" role="status">{raceSummary(heat)}{racer && !rookieCup ? ` · ${raceTeamName(racer.team)}` : ""}</p>
      {heat.phase === "lobby" && !invite && <p>{rookieCup ? "The countdown starts when a second driver joins." :
        "The heat starts when both teams are full. The grid holds cars until the start."}</p>}
      {racer?.place != null && heat.phase === "running" && <p>Clear the lane for the other racers. You can return to the marina from Jobs.</p>}
      <div className="team-race-teams">
        {teams.map((team, index) => <section key={team} data-team={rookieCup ? undefined : team}
          aria-label={rookieCup ? `Driver ${index + 1}` : raceTeamName(team)}>
          {!rookieCup && <strong>{raceTeamName(team)} · {heat.scores[index]} pts</strong>}
          <ul>{heat.racers.filter(row => row.team === team).sort((a, b) =>
            (a.place ?? 99) - (b.place ?? 99) || a.slot - b.slot).map(row => <li key={row.slot}>
              <span>{row.name}{row.slot === racer?.slot ? " (you)" : ""}</span>
              {row.place !== null && row.lap_ms !== null && <small>#{row.place} · {lapTime(row.lap_ms)}</small>}
              {row.withdrawn && <small>DNF</small>}
            </li>)}</ul>
        </section>)}
      </div>
      {rookieCup && heat.phase === "results" && racer?.place === 1 && heat.racers.some(row => row.withdrawn) &&
        <p>Both drivers must finish to qualify for the title. Join another heat to try again.</p>}
      {!rookieCup && heat.you?.payout != null && <p className="jobs-receipt" role="status">{heat.you.payout > 0
        ? `Daily casual reward earned +${formatAvenBits(heat.you.payout)}` : "Daily casual reward already paid."}</p>}
      {racer && !racer.withdrawn && racer.place === null && (heat.phase === "lobby" || heat.phase === "countdown" || heat.phase === "running") &&
        <div className="jobs-order-actions">
          <button type="button" onClick={() => useUIStore.getState().closeOverlay()}>Return to driving</button>
          <button type="button" disabled={disabled} onClick={() => void action("team_race_leave")}>
            {invite?.state === "sent" ? "Cancel invite" : heat.phase === "running" ? "Forfeit race" : "Leave grid"}
          </button>
        </div>}
    </>}
  </article>;
}
