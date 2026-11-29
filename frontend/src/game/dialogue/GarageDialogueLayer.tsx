import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canUseDeviceCharacter, selectActiveCharacterName, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useLocalCharacter } from "../characters/deviceCharacter";
import { useGarageParking } from "../preview/garageParkingStore";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { activateGarageDialogue, dialogueActorKey, dialogueDirector, emitGarageDialogue, type GarageDialogueContext } from "./garageDialogueRuntime";
import "./dialogueSubtitle.css";

export function GarageDialogueLayer({ workshopReady }: { workshopReady: boolean }) {
  const screen = useUIStore(s => s.screen);
  const blocked = useUIStore(s => Boolean(s.overlay || s.isModeLoading || s.mainWorldJoining));
  const parking = useGarageParking(s => Boolean(s.driving || s.departurePhase));
  const editing = useGarageEditor(s => Boolean(s.page));
  const subtitles = usePreferencesStore(s => s.dialogueSubtitles);
  const ambient = usePreferencesStore(s => s.ambientDialogue);
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const slot = useSocialStore(selectCharacterSlot);
  const name = useSocialStore(selectActiveCharacterName);
  const savedRig = useSocialStore(s => selectEquippedCharacter(s)?.id);
  const localAllowed = useSocialStore(canUseDeviceCharacter);
  const local = useLocalCharacter(localAllowed && (screen === "main" || screen === "heroes"));
  const speakerId = dialogueActorKey(owner, slot, savedRig ?? local?.id);
  const route: GarageDialogueContext | null = screen === "main" ? editing ? "world_editor" : "garage" : screen === "heroes" ? "heroes" : null;
  const context = blocked || parking || !subtitles || !speakerId || (route === "heroes" && !workshopReady) ? null : route;
  const routeKey = JSON.stringify([speakerId, route]);
  const announced = useRef<string | null>(null);
  useLayoutEffect(() => { if (announced.current !== routeKey) announced.current = null; }, [routeKey]);
  const snapshot = useSyncExternalStore(dialogueDirector.subscribe, dialogueDirector.getSnapshot, () => null);

  useLayoutEffect(() => {
    if (!context || !speakerId) return;
    const deactivate = activateGarageDialogue(speakerId, context);
    // Avoid playing a route greeting on a reversible focus/hover or StrictMode
    // effect rehearsal. This runs only after the visible route has committed.
    const enter = window.setTimeout(() => {
      if (announced.current === routeKey || document.hidden) return;
      announced.current = routeKey;
      if (context === "garage") emitGarageDialogue("garage.enter", { transitionComplete: true });
      else emitGarageDialogue(context === "heroes" ? "garage.hero" : "garage.editor",
        { station: context, transitionComplete: true });
    }, 300);
    return () => { window.clearTimeout(enter); deactivate(); };
  }, [context, speakerId, routeKey]);

  useEffect(() => {
    if (!snapshot || !context) return;
    const timer = window.setTimeout(() => dialogueDirector.tick(performance.now()),
      Math.max(0, snapshot.expiresAt - performance.now()) + 1);
    return () => window.clearTimeout(timer);
  }, [snapshot, context]);

  useEffect(() => {
    if (!context) return;
    function visibility() {
      if (document.hidden) dialogueDirector.clear();
    }
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [context]);

  useEffect(() => {
    if (context !== "garage" || !ambient) return;
    let timer = 0;
    function schedule(delay = 45000) {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        if (!dialogueDirector.getSnapshot())
          emitGarageDialogue("idle.solo", { combatActive: false, speechChannelAvailable: true, idleEligible: true, alone: true });
        schedule(95000);
      }, delay);
    }
    const activity = () => schedule();
    schedule();
    const events = ["pointerdown", "keydown", "focusin", "wheel"] as const;
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    document.addEventListener("visibilitychange", activity);
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, activity);
      document.removeEventListener("visibilitychange", activity);
    };
  }, [context, ambient, speakerId]);

  const line = context && snapshot?.speakerId === speakerId ? snapshot : null;
  return <div className="dialogue-subtitle-region" data-dialogue-context={context ?? undefined} role="status" aria-live="polite" aria-atomic="true">
    {line && <div className="dialogue-subtitle menu-panel-frame">
      <span className="dialogue-subtitle-speaker">{name ?? "Character"}</span>
      <span className="dialogue-subtitle-text">{line.subtitle}</span>
    </div>}
  </div>;
}

