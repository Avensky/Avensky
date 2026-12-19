import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canUseDeviceCharacter, selectActiveCharacterName, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { ROOK_ID } from "../characters/characterCatalog";
import { useLocalCharacter } from "../characters/deviceCharacter";
import { useGarageParking } from "../preview/garageParkingStore";
import { useGarageEditor } from "../../worldBuilder/garage/garageEditorState";
import { activateGarageDialogue, deferGarageIdle, dialogueActorKey, dialogueDirector, emitGarageDialogue, garageRadioAudible, greetGarage, notifyGarageIdle, type GarageDialogueContext } from "./garageDialogueRuntime";
import { equippedCharacterVoice } from "./characterVoices";
import { useGarageDialogueAudio } from "./useGarageDialogueAudio";
import { characterSpeech } from "./characterSpeech";
import { storyMark } from "./garageStory";
import { useRadioStore } from "../../store/radio/radioStore";
import "./dialogueSubtitle.css";

export function GarageDialogueLayer({ workshopReady }: { workshopReady: boolean }) {
  const screen = useUIStore(s => s.screen);
  const blocked = useUIStore(s => Boolean(s.overlay || s.isModeLoading || s.mainWorldJoining));
  const parking = useGarageParking(s => Boolean(s.driving || s.departurePhase));
  const editing = useGarageEditor(s => Boolean(s.page));
  const wardrobe = useUIStore(s => s.workshopEntry === "wardrobe");
  const room = useGarageEditor(s => s.page === "room");
  const subtitles = usePreferencesStore(s => s.dialogueSubtitles);
  const voices = usePreferencesStore(s => s.characterVoices);
  const ambient = usePreferencesStore(s => s.ambientDialogue);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const slot = useSocialStore(selectCharacterSlot);
  const name = useSocialStore(selectActiveCharacterName);
  const saved = useSocialStore(selectEquippedCharacter);
  const savedVoice = useSocialStore(s => {
    const profile = s.view?.profile;
    return profile?.characters?.find(character => character.id === profile.active_character_id)?.voice_profile;
  });
  const localAllowed = useSocialStore(canUseDeviceCharacter);
  const profileReady = useSocialStore(s => Boolean(s.view));
  const local = useLocalCharacter(localAllowed && (screen === "main" || screen === "heroes"));
  const choice = saved ?? local;
  const speakerId = dialogueActorKey(owner, slot, choice?.id);
  const voice = equippedCharacterVoice(choice?.id === ROOK_ID ? "male" : "female", choice?.appearance?.personality, savedVoice);
  const route: GarageDialogueContext | null = screen === "main" ? editing ? "world_editor" : "garage" : screen === "heroes" ? "heroes" : null;
  // Cached appearance alone does not include the career's equipped voice.
  // Wait for its profile on reconnect instead of auditioning a default voice.
  const voiceReady = profileReady || localAllowed;
  const context = blocked || parking || (voices && !voiceReady) || (!subtitles && !voices) || !speakerId || (route === "heroes" && !workshopReady) ? null : route;
  const routeKey = JSON.stringify([speakerId, route]);
  const announced = useRef<string | null>(null);
  useLayoutEffect(() => { if (announced.current !== routeKey) announced.current = null; }, [routeKey]);
  const snapshot = useSyncExternalStore(dialogueDirector.subscribe, dialogueDirector.getSnapshot, () => null);

  const line = context && snapshot?.speakerId === speakerId && (ambient || !snapshot.triggerId.startsWith("idle.")) ? snapshot : null;
  const { audioLocked, waitingForAudio } = useGarageDialogueAudio(voices, ambient, context ? routeKey : null, voice, line);
  const pendingOpening = context === "garage" && speakerId !== null && storyMark(speakerId, "opening") === "pending";
  const radioAudible = useRadioStore(garageRadioAudible);
  const foregroundSpeech = useSyncExternalStore(characterSpeech.subscribe, characterSpeech.hasForegroundSpeech, () => false);
  const waitForOpening = pendingOpening && (line !== null || (voices && (audioLocked || radioAudible || foregroundSpeech)));

  useLayoutEffect(() => { characterSpeech.stop(); }, [owner, slot]);
  useLayoutEffect(() => { if (blocked || parking) characterSpeech.stop(); }, [blocked, parking]);

  useLayoutEffect(() => {
    if (!context || !speakerId) return;
    return activateGarageDialogue(speakerId, context);
  }, [context, speakerId]);

  useEffect(() => {
    if (!context || waitForOpening) return;
    let enter = 0;
    const schedule = () => {
      window.clearTimeout(enter);
      if (announced.current === routeKey || document.hidden) return;
      // Wait for the committed scene and, for a new career's song, browser audio unlock.
      enter = window.setTimeout(() => {
        if (context === "garage") greetGarage();
        else emitGarageDialogue(context === "heroes" ? "garage.hero" : "garage.editor",
          { station: context, transitionComplete: true });
        announced.current = routeKey;
      }, 300);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(enter);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [context, waitForOpening, routeKey]);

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
    if (!ambient || !(context === "garage" || (context === "heroes" && wardrobe) || (context === "world_editor" && room))) return;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const still = () => reduced || motion?.matches === true;
    let timer = 0;
    function schedule(delay = still() ? 12000 : 45000) {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        notifyGarageIdle();
        schedule(95000);
      }, delay);
    }
    const activity = () => { deferGarageIdle(); schedule(); };
    schedule();
    const events = ["pointerdown", "keydown", "focusin", "wheel", "avenlab:main-menu-action"] as const;
    for (const event of events) window.addEventListener(event, activity, { passive: true });
    document.addEventListener("visibilitychange", activity);
    motion?.addEventListener("change", activity);
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, activity);
      document.removeEventListener("visibilitychange", activity);
      motion?.removeEventListener("change", activity);
    };
  }, [context, ambient, reduced, speakerId, wardrobe, room]);

  return <div className="dialogue-subtitle-region" data-dialogue-context={context ?? undefined} role="status" aria-live="polite" aria-atomic="true">
    {(waitingForAudio || (pendingOpening && audioLocked)) && <span className="dialogue-audio-hint menu-panel-frame">Tap or press a key to hear your character</span>}
    {subtitles && line && <div className="dialogue-subtitle menu-panel-frame">
      <span className="dialogue-subtitle-speaker">{name ?? "Character"}</span>
      <span className="dialogue-subtitle-text">{line.subtitle}</span>
    </div>}
  </div>;
}

