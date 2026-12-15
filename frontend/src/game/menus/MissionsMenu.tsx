import { useMotionView } from "../../store/session/networkViews";
import {useMissionRadioStore} from "../../store/missions";
import {useNavigationStore} from "../../store/world";

import {ctfObjectiveLine,getCtfCaptureObjective} from "../stats/ctfObjective";
import { useFamilyMessageTab } from "../dialogue/useFamilyMessageTab";
import { TabbedMenu } from "../../components/menus/TabbedMenu";
import { useUIStore } from "../../store/menus/uiStore";
import { DispatchSummary } from "../hub/DispatchSummary";
import { useTaxiTab } from "../hub/useTaxiTab";
import { useHubStore } from "../hub/hubStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useStorm } from "../../store/missions/stormStore";
import { useStormEntry } from "../hub/useStormEntry";
import { useDispatchTab } from "../hub/useDispatchTab";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { HarborMissionLog } from "../hub/HarborMissionLog";
import { trackHarborObjective, useHarborMissionSummary } from "../hub/harborMissionSummary";
import "./missionPresentation.css";
import { useMenuPressOwner } from "../../components/menus/useMenuPressOwner";
import { useWorldStore } from "../../store/world/worldStore";

function LiveMissionLog({ dispatch }: { dispatch: boolean }) {
  const board = useDispatchStore(s => dispatch ? s.board : null);
  const objective=useMotionView(ctfObjectiveLine);
  const guidance=useMotionView(s=>{
    const match=s.snapshot?.match_state;
    const returnTrip=match&&getCtfCaptureObjective(match,s.getMe()??undefined);
    if(!returnTrip)return null;
    const distance=Math.ceil(returnTrip.distance);
    return returnTrip.state==='blocked'?`Your flag is away. Recover it before scoring at the home ring (${distance} m).`:`Your home-base ring is ${distance} m away.`;
  });
  const mission=useNavigationStore(s=>s.mission);
  const harbor = useHarborMissionSummary();
  const history=useMissionRadioStore(s=>s.history);
  const trial = useStorm(s => s.session?.progress?.registered && (s.session.event.refuge || s.session.event.escape) ? s.session : null);
  return <section className="mission-log-content" aria-label="Current mission details">
    {(!board || objective || harbor || mission) && <>
      <h2>{objective??harbor?.title??mission?.title??(trial?.event.escape ? "Survive the Tornado" : trial ? "Survive the Hurricane" : "Free drive")}</h2>
      <p>{objective ? "Take the enemy flag to your home-base ring. Your own flag must be home to score. Drive over your dropped flag to return it. A dropped flag returns automatically after ten seconds." : harbor?.objective??mission?.objective??(trial ? (trial.progress?.result ? "See your confirmed result above." : trial.event.escape ? "Drive through either mint gate on University Avenue. Stay off the marked strip until all clear." : "Follow the amber arrows into the MTS lot. Stop in a mint ring for two seconds and stay until all clear.") : "No active mission.")}</p>
      {guidance&&<p>{guidance}</p>}
    </>}
    {board && <DispatchSummary board={board} />}
    <HarborMissionLog />
    <h3>Radio history</h3>
    {history.length ? <ol>{history.map(item=><li key={item.id}><strong>{item.title}</strong><p>{item.message}</p></li>)}</ol> : <p>No bulletins yet.</p>}
  </section>;
}
export function MissionsMenu() {
  const pressOwner = useMenuPressOwner(".mission-reader-panel");
  const back = useUIStore((s) => s.backToParentMenu);
  const target=useNavigationStore(s=>s.mission?.target);
  const harbor = useHarborMissionSummary();
  const currentNotice = useMissionRadioStore(s => s.current);
  const inGame = useUIStore((s) => s.overlay !== null);
  const harborMap = useWorldStore(state => state.map?.map_id === "harbor_gate");
  const matchActive = useMotionView(state => Boolean(state.snapshot?.match_state));
  const installed = useWorldStore(s => s.map?.map_id === "harbor_loop" && !!s.map.land_tornado);
  const dispatch = inGame && installed && !matchActive;
  const storm = useStormEntry(inGame && !matchActive);
  const dispatchTab = useDispatchTab();
  const taxiTab = useTaxiTab();
  const player = useNetworkStore(s => s.playerId);
  const onFoot = useHubStore(s => Boolean(s.actors[player]));
  const initialTab = useUIStore(s => s.missionLogTab);
  const harborWorld = (harborMap || dispatch) && !matchActive;
  const messages = useFamilyMessageTab();
  const reader = (
    <TabbedMenu
      title={inGame?"Mission Log":"Mission board"}
      onBack={back}
      initialTab={inGame ? initialTab : undefined}
      tabs={[
        ...(inGame ? [{id:"log",label:"Mission Log",rows:[
          ...storm,
          ...((harbor?.target || target) ? [{id:"track",label:harbor?.title === "A Place to Start" ? "Track Uri" : "Track objective",adjustable:false,action:() => {
            if (harbor) trackHarborObjective();
            else { const current = useNavigationStore.getState().mission?.target; if (current) useNavigationStore.getState().setDestination(current); }
          }}] : []),
          ...(currentNotice ? [{ id:`dismiss-update:${currentNotice.id}`,label:"Dismiss update",description:"Keep quest progress and radio history.",adjustable:false,action:() => useMissionRadioStore.getState().dismissCurrent(currentNotice.id) }] : []),
        ],content:<LiveMissionLog dispatch={dispatch}/>}] : []),
        ...(dispatch ? [dispatchTab] : []),
        ...(dispatch && onFoot ? [taxiTab] : []),
        ...(!matchActive ? messages : []),
        {
          id: "overview",
          label: "Overview",
          description:
            dispatch ? "Open Dispatch to find a stranded driver, haul freight or reclaim a vehicle at the Harbor tow yard." : inGame && harborWorld ? "Find work in the shared Harbor. Meet Uri at Avensky Tech, then arrange First Delivery with Inez. Read confirmed progress and previous updates in Mission Log." : "Capture the flag is playable in Quickplay. The Missions HUD reports confirmed flag pickup, drop, return and capture events.",
          rows: [
            {
              id: "sandbox",
              label: inGame ? "Return to sandbox" : "Open sandbox garage",
              description:
                "Explore the streamed city and practice vehicle handling.",
              value: "Available",
              adjustable: false,
              action: () => {
                const ui = useUIStore.getState();
                if (inGame) ui.closeOverlay();
                else ui.setScreen("sandbox_setup");
              },
            },
            ...(inGame && harborWorld ? [] : [{
              id: "ctf",
              label: "Capture the flag",
              description:
                "Two squads. Vehicle roles. Objective play with limited supplies.",
              value: "Quickplay",
              disabled: true,
            }]),
          ],
        },
        {
          id: "objectives",
          label: "Objectives",
          description:
            "CTF rules: first team to three captures wins, with a 15-minute match limit. At the limit, higher score wins; a tied score goes to the team that captured last. A 0–0 match is a draw. All scoring is enforced by the match server. Your own flag must be home before you can turn in the enemy flag.",
          rows: [
            {
              id: "capture",
              label: "Capture",
              description:
                "Touch the enemy flag, secure it and bring it to your own home-base ring. Your flag must be home to score.",
              disabled: true,
            },
            {
              id: "escort",
              label: "Escort & defend",
              description:
                "Protect your carrier, guard routes and coordinate the return.",
              disabled: true,
            },
            {
              id: "recover",
              label: "Recover",
              description:
                "Physically touch your dropped flag to return it, then regroup before the next push.",
              disabled: true,
            },
          ],
        },
        {
          id: "logistics",
          label: "Logistics",
          description:
            "Planned resource systems will make route choice and reserve capacity part of the match. The menu does not simulate fuel use or overheating.",
          rows: [
            {
              id: "fuel",
              label: "Fuel & range",
              description:
                "Plan the objective, detours and a return reserve. Refuel at gas stations. Consumption must account for engine load, speed and vehicle efficiency.",
              value: "Planned",
              disabled: true,
            },
            {
              id: "momentum",
              label: "Momentum & braking",
              description:
                "Smooth driving saves energy. Braking dissipates kinetic energy; accelerating again consumes fuel. Safe speed depends on route and conditions.",
              value: "Planned",
              disabled: true,
            },
            {
              id: "temperature",
              label: "Heat & cooling",
              description:
                "Sustained load and boost build heat. Airflow, cooling equipment and recovery time affect safe operation.",
              value: "Planned",
              disabled: true,
            },
            {
              id: "supplies",
              label: "Supplies & support",
              description:
                "Balance fuel, repair supplies, cooling and cargo against mobility. Support vehicles keep a push supplied.",
              value: "Planned",
              disabled: true,
            },
          ],
        },
        {
          id: "squad",
          label: "Squad roles",
          description:
            "These roles are mission-planning concepts. Party, ready checks and matchmaking are not connected yet.",
          rows: [
            {
              id: "runner",
              label: "Runner / recon",
              description:
                "Scout efficient routes and move the flag. Preserve range for the return.",
              disabled: true,
            },
            {
              id: "escort",
              label: "Escort / defender",
              description:
                "Protect the carrier, control intersections and keep an exit route open.",
              disabled: true,
            },
            {
              id: "support",
              label: "Support / logistics",
              description:
                "Stage fuel and repairs, choose rendezvous points and plan the next push.",
              disabled: true,
            },
          ],
        },
      ].filter(tab => !inGame || !harborWorld || !["objectives", "logistics", "squad"].includes(tab.id))}
    />
  );
  return inGame ? <div {...pressOwner} className="mission-reader-overlay"><div className="mission-reader-panel" data-mission-reader>{reader}</div></div> : reader;
}
