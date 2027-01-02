import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { physicalGarage } from "../social/openWorld";
import { confirmedResume } from "../preview/worldGarageResume";
import { MAIN_MENU_ITEMS } from "../menus/menuItems";
import { GarageCredentialFields } from "./GarageCredentialFields";
import { GarageOrbitSurface } from "../preview/GarageOrbitSurface";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { isTypingTarget, menuActionForKey, type MenuAction } from "../../controls/inputRouting";
import { requestSocial, selectAccount, signOutPlayerProfile, socialConnectionGeneration } from "../../net/socialClient";
import { useUIStore } from "../../store/menus/uiStore";
import { savedCharacterAppearance, useSocialStore, type PlayerProfile } from "../../store/social/socialStore";
import { formatCharacterName } from "../characters/characterName";
import { CHARACTERS, characterAppearance, characterLook, ROOK_ID, type CharacterChoice } from "../characters/characterCatalog";
import { CHARACTER_STYLES, applyCreatorWardrobe, creatorChoice, type CharacterBody } from "../characters/characterStyles";
import { CharacterCreator } from "./CharacterCreator";
import { creatorSteps, type CreatorStep } from "./creatorSteps";
import { emptyBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import { suggestCharacterVoice, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { markNewGarageStory } from "../dialogue/garageStory";
import { savePointBuild } from "../characters/pointBuildStorage";
import { CharacterRoster } from "./CharacterRoster";
import { RosterCharacterManager } from "./RosterCharacterManager";
import { creatorStepFrames } from "../preview/rosterCamera";
import type { GarageCharacterSelection } from "../preview/RosterGaragePreview";
import { openFieldKeyboard } from "../../components/text/openFieldKeyboard";
import { navigateFormRows } from "../social/formRows";
import { MenuBackButton } from "../../components/menus/MenuFrame";
import { createRosterAccountSession, returnToStagingSignIn, sessionEndNotices } from "../../net/stagingAccount";
import { GarageEntryHeader } from "./GarageEntryHeader";
import { GarageProfilePanel, type GarageProfileHandle } from "../characters/GarageProfilePanel";
import { retryEntryConnection } from "../../net/rustSocket";
import { stagingAccountPortal } from "./config";
import { prepareLocalEntryHandoff, beginLocalEntryHandoff, captureLocalLogout } from "./localEntryHandoff";
import "./welcomeScreen.css";

type Step = "welcome" | "create" | "register" | "characters";
type PendingAction = { kind: "submit" } | { kind: "logout"; player: PlayerProfile };
type Draft = { name: string; body: CharacterBody; style: string; character: CharacterChoice; voice_profile: CharacterVoiceId; voice_pace: VoicePace };
const starterStyle = CHARACTER_STYLES[0].id;

function initialDraft(original?: CharacterChoice) {
  return original ? { style: "original", choice: original } : { style: starterStyle, choice: creatorChoice(starterStyle, "female") };
}

async function waitForProfile(owner: string, confirmedSnapshot = false) {
  const ready = (state: ReturnType<typeof useSocialStore.getState>) =>
    state.view?.profile.id === owner && (!confirmedSnapshot || state.profileStatus === "ready");
  if (ready(useSocialStore.getState())) return;
  await new Promise<void>((resolve, reject) => {
    const unsubscribe = useSocialStore.subscribe(state => {
      if (ready(state)) {
        close();
        resolve();
      } else if (!state.available) {
        close();
        reject(new Error("Your game connection closed. Try again after reconnecting."));
      }
    });
    const timer = window.setTimeout(() => {
      close();
      reject(new Error("Your profile is still loading. Try again."));
    }, 4000);
    function close() { clearTimeout(timer); unsubscribe(); }
  });
}

export function WelcomeScreen({ onGarageCharacter }: {
  onGarageCharacter?: (selection?: GarageCharacterSelection | null) => void;
} = {}) {
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const connected = useSocialStore(state => state.available);
  const accounts = useSocialStore(state => state.accountsAvailable);
  const stagingSignIn = useSocialStore(state => state.stagingSignIn);
  const restoring = useSocialStore(state => state.profileStatus === "restoring");
  const restoreError = useSocialStore(state => state.profileStatus === "error" ? state.message : "");
  const entryIssue = useSocialStore(state => state.entryIssue);
  const profile = useSocialStore(state => state.view?.profile);
  const registered = useSocialStore(state => state.registeredProfile);
  const [step, setStep] = useState<Step>("welcome");
  const [localLogin, setLocalLogin] = useState(false);
  const [confirmedProfile, setConfirmedProfile] = useState<string>();
  const [newPlayer, setNewPlayer] = useState(false);
  const openedFromMenu = useUIStore(state => state.welcomeSection === "account");
  const [showSettings, setShowSettings] = useState(false);
  const [showAccountEntry, setShowAccountEntry] = useState(false);
  const [name, setName] = useState("");
  const [creation, setCreation] = useState(() => initialDraft());
  const [dialogueBuild, setDialogueBuild] = useState(emptyBuild);
  const [selectedVoice, setSelectedVoice] = useState<Partial<Record<CharacterBody, CharacterVoiceId>>>({});
  const [voicePace, setVoicePace] = useState<VoicePace>("natural");
  const [creatorStep, setCreatorStep] = useState<CreatorStep>("gender");
  const [previewStyle, setPreviewStyle] = useState<string>();
  const [preview, setPreview] = useState<{ owner: string; slotId: string }>();
  const [management, setManagement] = useState<{ owner: string; slotId: string }>();
  const [rosterNotice, setRosterNotice] = useState<{ owner: string; text: string }>();
  const [nameIssue, setNameIssue] = useState("");
  const notify = useScreenNotice();
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [connectionSlow, setConnectionSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const root = useRef<HTMLElement>(null);
  const logoutReveal = useRef<() => void>(undefined);
  const wasProfileOpen = useRef(false);
  const profilePanel = useRef<GarageProfileHandle>(null);
  const remembered = useRef(new WeakMap<HTMLElement, number>());
  const lastProfileSetting = useRef<HTMLElement | null>(null);
  // Revoking a session can close the socket before its HTTP response arrives.
  // Keep the outgoing roster visible with its controls disabled until sign-in takes over.
  const leavingPlayer = pendingAction?.kind === "logout" ? pendingAction.player : undefined;
  const signedIn = !localLogin && Boolean(profile && (stagingSignIn || (!stagingAccountPortal && registered)));
  const rememberedPlayer = step === "welcome" && (signedIn || (!stagingAccountPortal && !showAccountEntry && profile?.characters?.length)) ? profile : undefined;
  const player = leavingPlayer ?? rememberedPlayer ?? (profile && profile.id === confirmedProfile ? profile : undefined);
  const slots = player?.characters;
  const saved = player?.progression?.character;
  const screen = leavingPlayer ? "characters" : localLogin || entryIssue || (stagingAccountPortal && !profile) ? "welcome"
    : rememberedPlayer ? "characters" : step;
  const selectedSlot = (preview?.owner === player?.id && slots?.find(slot => slot.id === preview?.slotId))
    || slots?.find(slot => slot.id === (player?.active_character_id ?? player?.id)) || slots?.[0];
  const managedSlot = management && management.owner === player?.id && screen === "characters"
    ? slots?.find(slot => slot.id === management.slotId) : undefined;
  const slotLimit = registered || stagingSignIn || leavingPlayer ? 4 : 1;
  const original = slots?.length === 0 && saved && characterLook(saved) ? saved : undefined;
  const body: CharacterBody = creation.choice.id === ROOK_ID ? "male" : "female";
  // An adopted career can keep its existing outfit. Restoring it from another
  // personality must respect the rig and the player's earlier color choices.
  const originalLook = useMemo(() => {
    if (!original || original.id !== creation.choice.id) return undefined;
    if (creation.style === "original") return creation.choice;
    return applyCreatorWardrobe(original, creation.choice);
  }, [original, creation]);
  const facePreview = useMemo<CharacterChoice>(() => {
    const { choice } = creation;
    const rig = CHARACTERS.find(item => item.id === choice.id);
    const face = characterAppearance(choice);
    // Use the standard starter for face editing. Only the selected hairstyle
    // is mounted, so browsing the swatches never preloads other styles.
    return { id: choice.id, identity: choice.identity, outfit: rig?.outfits[0].id ?? choice.outfit,
      appearance: { ...face, headwear: "none", color: "original", accent: undefined, item_colors: undefined } };
  }, [creation]);
  const draftLook = useMemo(() => {
    if (creatorStep === "hair" || creatorStep === "eyes") return creation.choice;
    if (creatorStep !== "personality") return facePreview;
    if (!previewStyle || previewStyle === creation.style) return creation.choice;
    if (previewStyle === "original" && originalLook) return originalLook;
    return creatorChoice(previewStyle, body, creation.choice);
  }, [creatorStep, previewStyle, creation, originalLook, body, facePreview]);
  const previewChoice = screen === "create" ? draftLook : player && selectedSlot ? savedCharacterAppearance(player, selectedSlot) : undefined;
  const suggestedVoice = suggestCharacterVoice(body, creation.choice.appearance?.personality, dialogueBuild.traits);
  const voice = selectedVoice[body] ?? suggestedVoice;
  const draft: Draft | null = name.trim().length >= 2
    ? { name: name.trim(), body, style: creation.style, character: creation.choice, voice_profile: voice, voice_pace: voicePace } : null;
  const working = pendingAction !== null;
  const busy = working || restoring;
  const sessionPending = !localLogin && screen === "welcome" && Boolean(entryIssue || !connected || restoring || stagingSignIn || stagingAccountPortal);
  const accountRoot = (signedIn || Boolean(leavingPlayer)) && screen === "characters";
  useEffect(() => {
    // A remembered account may open the roster without visiting the local sign-in form.
    if (accountRoot && !stagingSignIn) prepareLocalEntryHandoff();
  }, [accountRoot, stagingSignIn]);
  useLayoutEffect(() => {
    if (!logoutReveal.current || busy || sessionPending || screen !== "welcome") return;
    const reveal = logoutReveal.current;
    logoutReveal.current = undefined;
    reveal();
  }, [busy, sessionPending, screen]);
  const accountOwner = stagingSignIn && signedIn ? profile?.id : undefined;
  const accountGeneration = stagingSignIn ? socialConnectionGeneration() : undefined;
  const accountSession = useMemo(() => accountOwner && accountGeneration !== undefined
    ? createRosterAccountSession(accountOwner) : undefined, [accountOwner, accountGeneration]);
  useEffect(() => {
    if (!accountSession) return;
    // Also expire while the roster is visible, e.g. returning from an MFA setup tab.
    window.addEventListener("blur", accountSession.expire);
    return () => window.removeEventListener("blur", accountSession.expire);
  }, [accountSession]);
  const accountOpen = accountRoot && (showSettings || openedFromMenu);
  const managing = Boolean(managedSlot && !accountOpen);
  const previousManager = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (managing) { previousManager.current = managedSlot?.id; return; }
    if (!previousManager.current) return;
    const retained = selectedSlot?.id === previousManager.current;
    previousManager.current = undefined;
    if (screen !== "characters" || accountOpen) return;
    const roster = root.current?.querySelector(".character-roster");
    const target = (retained && roster?.querySelector<HTMLElement>("[data-roster-manage]"))
      || roster?.querySelector<HTMLElement>('[data-character-id][aria-pressed="true"], [data-roster-create]');
    target?.focus({ preventScroll: true });
  }, [managing, managedSlot?.id, screen, accountOpen, selectedSlot?.id]);
  const showBrand = screen === "characters" ||
    !signedIn && (screen === "register" || (screen === "welcome" && !sessionPending));
  const garageMode = accountOpen ? "profile" : screen === "create" ? "create" : screen === "characters" ? "roster" : null;
  const creatorFrame = garageMode === "create" ? creatorStepFrames[creatorStep] : undefined;
  const creatorEmotes = garageMode === "create" ? (creatorStep === "personality" ? "personality" : "basic") : undefined;
  useLayoutEffect(() => {
    onGarageCharacter?.(previewChoice && garageMode ? { choice: previewChoice, careerId: screen === "characters" ? selectedSlot?.id : undefined, mode: garageMode, creatorFrame, creatorEmotes } : null);
  }, [onGarageCharacter, previewChoice, garageMode, screen, selectedSlot?.id, creatorFrame, creatorEmotes]);
  // The parent takes ownership of the confirmed career when the roster closes.
  useLayoutEffect(() => () => onGarageCharacter?.(undefined), [onGarageCharacter]);
  const unconfirmedSignIn = stagingAccountPortal && connected && !stagingSignIn;
  const signInReason = entryIssue?.kind === "session-replaced" || entryIssue?.kind === "session-expired" ? entryIssue.kind : undefined;
  const otherTab = stagingAccountPortal && entryIssue?.kind === "other-tab";
  const showRecovery = sessionPending && Boolean(entryIssue || connectionSlow || unconfirmedSignIn || restoreError);
  // Only a deliberate retry carries the title treatment into the wait. Normal
  // sign-in and roster handoffs already have their own presentation.
  const reconnecting = sessionPending && attempt > 0 && !showRecovery;
  const recoveryView = showRecovery ? "options" : reconnecting ? "connecting" : undefined;

  const fromPortal = useRef(document.documentElement.hasAttribute("data-entry-handoff"));
  useLayoutEffect(() => {
    if (!fromPortal.current) return;
    const next = sessionPending ? (showRecovery ? "recovery" : "pending")
      : screen === "characters" && previewChoice && !accountOpen ? "roster" : "ready";
    if (!sessionPending) {
      // If the connection was slow, the portal has already faded into the
      // recovery/status screen. Still introduce the roster when it finally arrives.
      if (!document.documentElement.hasAttribute("data-entry-handoff"))
        root.current?.querySelector(".character-roster")?.classList.add("garage-entry-incoming");
      fromPortal.current = false;
    }
    window.dispatchEvent(new CustomEvent("avensky:entry-view", { detail: next }));
  }, [sessionPending, showRecovery, screen, previewChoice, accountOpen]);

  function entryNotice() {
    if (signInReason) return sessionEndNotices[signInReason];
    if (otherTab && working) return "Opening sign-in…";
    if (entryIssue?.kind === "other-tab") return "Reconnect to pause the other tab and continue here.";
    if (entryIssue?.kind === "server") return entryIssue.message;
    if (unconfirmedSignIn) return "The game server could not verify this sign-in.";
    if (restoreError) return restoreError;
    if (connected) return connectionSlow ? "Your characters are taking longer to load." : "Loading your characters…";
    if (connectionSlow) return "The game server is taking longer to respond.";
    return stagingAccountPortal ? "Signed in. Contacting the game server…" : "Contacting the game server…";
  }

  function clearFeedback() {
    setNameIssue("");
    notify("");
  }

  function recoverEntry() {
    if (pending.current) return;
    clearFeedback();
    if (signInReason) {
      void returnToStagingSignIn(false, signInReason).catch(() => notify("Couldn’t open sign-in. Check your connection and try again.", "alert"));
      return;
    }
    setConnectionSlow(false);
    setAttempt(previous => previous + 1);
    retryEntryConnection();
  }

  function leaveProfile() {
    if (openedFromMenu) useUIStore.getState().setScreen("main");
    else setShowSettings(false);
  }

  function back(leaveCreator = false) {
    if (pending.current || restoring) return;
    if (accountOpen) {
      if (profilePanel.current) profilePanel.current.back();
      else leaveProfile();
      return;
    }
    // Never log out via Escape or controller Back. The explicit Log out
    // button is the only way to invalidate an active tester session.
    if (accountRoot) return;
    clearFeedback();
    if (step === "register" && newPlayer) { setStep("create"); return; }
    if (screen === "create") {
      const steps = creatorSteps();
      const previous = steps[steps.indexOf(creatorStep) - 1];
      if (!leaveCreator && previous) { changeCreatorStep(previous); return; }
      if (player) { setStep("characters"); return; }
    }
    setConfirmedProfile(undefined);
    setStep("welcome");
    setShowAccountEntry(true);
    setNewPlayer(false);
    setName("");
  }

  useEffect(() => {
    const returningFromProfile = wasProfileOpen.current && !accountOpen;
    wasProfileOpen.current = accountOpen;
    if (!accountOpen) lastProfileSetting.current = null;
    function focusEntry() {
      if (root.current?.inert) return;
      if (screen === "welcome") return;
      if (busy || (!returningFromProfile && root.current?.contains(document.activeElement))) return;
      if (!accountOpen && screen === "characters") {
        const initial = root.current?.querySelector<HTMLElement>('[data-character-id][aria-pressed=true], [data-roster-create]:only-child');
        initial?.focus({ preventScroll: true });
      } else if (!window.matchMedia?.("(pointer: coarse)")?.matches) {
        root.current?.querySelector(".welcome-panel")?.querySelector<HTMLElement>("input:not(:disabled), button:not(:disabled), [role=button]:not([aria-disabled=true])")?.focus({ preventScroll: true });
      }
    }
    focusEntry();
    window.addEventListener("avensky:entry-interactive", focusEntry);
    return () => window.removeEventListener("avensky:entry-interactive", focusEntry);
  }, [screen, busy, connected, accountOpen]);

  useEffect(() => {
    setConnectionSlow(false);
    if (!sessionPending) {
      setAttempt(0);
      return;
    }
    const timeout = window.setTimeout(() => setConnectionSlow(true), 6000);
    return () => window.clearTimeout(timeout);
  }, [sessionPending, attempt]);

  useEffect(() => {
    if (showRecovery) root.current?.querySelector<HTMLElement>(".garage-notices [role=button]")?.focus({ preventScroll:true });
  }, [showRecovery]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const container = root.current;
    if (!viewport || !container) return;
    const resize = () => {
      if (viewport.scale === 1) {
        container.style.setProperty("--welcome-height", `${viewport.height}px`);
        container.style.setProperty("--welcome-top", `${viewport.offsetTop}px`);
      }
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);

  function moveProfileFocus(action: MenuAction) {
    const container = root.current;
    if (!accountOpen || !container) return false;
    const settings = container.querySelector<HTMLElement>(".garage-profile-panel");
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (action === "previous_tab" || action === "next_tab") {
      const tabs = [...container.querySelectorAll<HTMLElement>('[data-profile-header-tab]:not([aria-disabled="true"])')];
      if (!tabs.length) return true;
      if (active && settings?.contains(active)) lastProfileSetting.current = active;
      const current = tabs.findIndex(tab => tab === active);
      const start = current < 0 ? tabs.findIndex(tab => tab.getAttribute("aria-pressed") === "true") : current;
      const direction = action === "next_tab" ? 1 : -1;
      tabs[(start + direction + tabs.length) % tabs.length].focus({ preventScroll: true });
      return true;
    }
    if (!["up", "down", "left", "right"].includes(action)) return false;
    const previous = lastProfileSetting.current;
    if (settings && previous && active?.hasAttribute("data-profile-header-tab") && settings.contains(previous)
        && !previous.matches(":disabled, [aria-disabled=true]") && !previous.closest("[hidden],[inert]")) {
      previous.focus({ preventScroll: true });
    } else if (settings) navigateFormRows(settings, active, action, remembered.current);
    return true;
  }

  useEffect(() => {
    function navigate(event: Event) {
      if (managing || screen === "create" || !root.current || root.current.inert || (busy && !sessionPending)) return;
      const action = (event as CustomEvent<MenuAction>).detail;
      if (moveProfileFocus(action)) return;
      const active = root.current.contains(document.activeElement) ? document.activeElement :
        root.current.querySelector(".garage-field[data-selected=true] input") ?? document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      if (action === "back") back();
      else if (action === "activate" && root.current.contains(active)) {
        if (active.matches("button:enabled, [role=button]:not([aria-disabled=true]), [role=tab]:not([aria-disabled=true]), summary, a[href]")) active.click();
        else if (active instanceof HTMLInputElement) {
          if (active.readOnly) active.select();
          else openFieldKeyboard(active);
        } else if (isTypingTarget(active)) active.focus();
      } else if (["up","down","left","right"].includes(action)) {
        navigateFormRows(root.current, active, action, remembered.current);
      }
    }
    window.addEventListener("avenlab:panel-action", navigate);
    return () => window.removeEventListener("avenlab:panel-action", navigate);
  });

  async function run(task: () => Promise<void>, action: PendingAction = { kind: "submit" }) {
    if (pending.current || restoring) return;
    pending.current = true;
    setPendingAction(action);
    clearFeedback();
    try { await task(); }
    catch (failure) { notify(failure instanceof Error ? failure.message : "Could not continue.", "alert"); }
    finally { pending.current = false; setPendingAction(null); }
  }

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((step !== "welcome" && step !== "register") || !connected || !accounts) return;
    const form = new FormData(event.currentTarget);
    const login = String(form.get("login") ?? "");
    const password = String(form.get("password") ?? "");
    const main = root.current;
    void run(async () => {
      if (step === "welcome" && !stagingAccountPortal && main) {
        // Keep the real form mounted through confirmation and the profile snapshot.
        // A rejected sign-in leaves both fields available for correction.
        setLocalLogin(true);
        prepareLocalEntryHandoff();
        try {
          const owner = await selectAccount({ login, password });
          await waitForProfile(owner, true);
          if (root.current !== main) return;
          beginLocalEntryHandoff(main);
          fromPortal.current = true;
          setConfirmedProfile(owner);
          setStep("characters");
        } finally {
          setLocalLogin(false);
        }
        return;
      }
      const accountName = draft?.name ?? profile?.name ?? login.trim().split("@")[0].slice(0, 24);
      const owner = await selectAccount({ login, password }, step === "register" ? accountName : undefined);
      if (step === "register" && newPlayer && draft) {
        await finishDraft(owner, draft);
      } else {
        setConfirmedProfile(owner);
        setStep("characters");
      }
    });
  }

  async function saveCharacter(owner: string, action: "character_create_styled" | "character_select", fields: Draft | { character_id: string }) {
    await waitForProfile(owner);
    const confirmed = await requestSocial(action, fields).catch(reason => {
      // Name validation belongs with this draft even after registration switches screens.
      if (action === "character_create_styled" && reason instanceof Error &&
          (reason.message === "That character name is already in use on this server." ||
            reason.message === "Use 2 to 24 letters, numbers, spaces, apostrophes or hyphens. Start with a letter.")) {
        setNameIssue(reason.message);
        return null;
      }
      throw reason;
    });
    if (!confirmed) return;
    const savedProfile = confirmed.profile as PlayerProfile | undefined;
    const activeSlot = savedProfile?.characters?.find(slot => slot.id === savedProfile.active_character_id);
    if (savedProfile?.id !== owner || !activeSlot || !characterLook(savedProfile.progression?.character))
      throw new Error("The server did not confirm your character.");
    if ("style" in fields && (activeSlot.voice_profile !== fields.voice_profile || activeSlot.voice_pace !== fields.voice_pace || activeSlot.style !== fields.style || activeSlot.name !== fields.name.replace(/ +/g, " ")))
      throw new Error("The server did not confirm the new character.");
    if ("character_id" in fields && activeSlot.id !== fields.character_id)
      throw new Error("The server did not confirm the selected character.");
    if (useSocialStore.getState().view?.profile.id !== owner) throw new Error("Your profile is reconnecting. Try again.");
    const world = physicalGarage({ ...useSocialStore.getState().view!, profile: savedProfile });
    const location = world && confirmedResume(confirmed.world_resume, world.id, world.map);
    useSocialStore.getState().acknowledgeCharacter(savedProfile, location);
    if (action === "character_select") {
      const view = useSocialStore.getState().view;
      if (view?.profile.active_character_id !== activeSlot.id) return;
      const ui = useUIStore.getState();
      ui.setScreen("main");
      if (physicalGarage(view)) {
        ui.setActiveMenuIndex(MAIN_MENU_ITEMS.findIndex(item => item.id === "enter_world"));
        ui.activateActiveMenuSelection({ continueTrip: true });
      }
    } else {
      markNewGarageStory(owner, activeSlot.id);
      if (!savePointBuild(owner, activeSlot.id, activeSlot.level, dialogueBuild))
        setRosterNotice({ owner, text: "Character created, but dialogue points could not be saved on this device. Open Details to allocate them again." });
      setPreview({ owner, slotId: activeSlot.id });
      setStep("characters");
      setName("");
    }
  }

  function finishDraft(owner: string, newCharacter: Draft) {
    // If the name is taken, return to the draft with this authenticated account.
    setConfirmedProfile(owner);
    setNewPlayer(false);
    setStep("create");
    return saveCharacter(owner, "character_create_styled", newCharacter);
  }

  async function logOut() {
    const main = root.current;
    const reveal = main && !stagingSignIn && !stagingAccountPortal ? captureLocalLogout(main) : undefined;
    if (await signOutPlayerProfile() === "portal" || root.current !== main) return;
    logoutReveal.current = reveal;
    setShowSettings(false);
    setConfirmedProfile(undefined);
    setStep("welcome");
    setShowAccountEntry(true);
    setNewPlayer(false);
    setName("");
  }
  const navigation = <MenuBackButton label="Back" onClick={() => back()} disabled={busy} />;
  function changeCreatorStep(next: typeof creatorStep) {
    setPreviewStyle(undefined);
    setCreatorStep(next);
  }
  function beginCreation(adopting?: CharacterChoice) {
    setCreation(initialDraft(adopting));
    setDialogueBuild(emptyBuild());
    setSelectedVoice({});
    setVoicePace("natural");
    changeCreatorStep("gender");
    setName("");
    clearFeedback();
    setStep("create");
  }
  function openCreation() {
    if (!player || !slots || slots.length >= slotLimit) return;
    setConfirmedProfile(player.id);
    setNewPlayer(false);
    beginCreation(original);
  }
  function chooseBody(next: CharacterBody) {
    if (next === body) return;
    const style = creation.style === "original" ? starterStyle : creation.style;
    setCreation({ style, choice: creatorChoice(style, next, creation.choice) });
    setPreviewStyle(undefined);
  }
  function chooseStyle(style: string) {
    setPreviewStyle(undefined);
    if (style === creation.style) return;
    const choice = style === "original" && originalLook ? originalLook : creatorChoice(style, body, creation.choice);
    setCreation({ style, choice });
  }
  function changeName(value: string) {
    setName(value);
    clearFeedback();
  }
  function createDraft() {
    if (!draft || !connected || !accounts || busy || creatorStep !== "personality") return;
    if (player) void run(() => saveCharacter(player.id, "character_create_styled", draft));
    else if (newPlayer) setStep("register");
  }
  const labels: Record<Step, string> = {
    welcome: "Sign in", create: "Create your character", register: "Create an account", characters: "Saved characters",
  };
  const label = labels[screen];
  const workingMessage = leavingPlayer ? "Logging out…" : localLogin ? "Signing in…" : "Saving…";
  const submittedCredentials = working && pendingAction?.kind === "submit" && (screen === "welcome" || screen === "register");

  return <>
    <main className="welcome-screen garage-entry" ref={root} data-logging-out={leavingPlayer ? true : undefined} data-controller-rows data-controller-form onKeyDown={event => {
      if (event.defaultPrevented || event.nativeEvent.isComposing) return;
      if (event.key === "Tab") {
        if (!otherTab) event.preventDefault();
        return;
      }
      if (managing || screen === "create") return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (!event.repeat) back();
        return;
      }
      if (accountOpen) {
        if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
        const action = menuActionForKey(event);
        if (action && !event.repeat && !busy && moveProfileFocus(action)) event.preventDefault();
        return;
      }
      if ((["ArrowUp","ArrowDown"].includes(event.key) || !isTypingTarget(event.target) && ["ArrowLeft","ArrowRight"].includes(event.key))) {
        event.preventDefault();
        navigateFormRows(root.current!, (root.current!.contains(document.activeElement) ? document.activeElement : root.current!.querySelector(".garage-field[data-selected=true] input")) as HTMLElement, event.key.slice(5).toLowerCase() as MenuAction, remembered.current);
      }
    }}>
      <GarageEntryHeader showBrand={showBrand || Boolean(recoveryView)} account={accountRoot && player ? {
        profileOpen: accountOpen, busy: busy || managing, onBack: () => back(), onLogOut: () => void run(logOut, { kind: "logout", player }),
        onProfile: () => { if (accountOpen) leaveProfile(); else setShowSettings(true); },
      } : undefined} />
      <div className="welcome-scroll">
      <div className={screen === "welcome" ? "garage-entry-body" : "welcome-layout"} data-step={accountOpen ? "account" : screen} data-session-pending={sessionPending || undefined}>
      {(sessionPending || screen === "create" || screen === "characters") && <GarageOrbitSurface />}
      {!sessionPending && <section className={accountOpen ? "welcome-profile" : screen === "welcome" ? "garage-entry-card" : screen === "create" ? "welcome-creator" : "welcome-panel"} aria-label={accountOpen ? "Profile" : label} inert={accountOpen && Boolean(leavingPlayer)}
        data-portal-submitting={!accountOpen && screen === "welcome" && submittedCredentials ? "true" : undefined}>
        {!accountOpen && screen === "register" && <h1>{label}</h1>}
        {accountOpen ? <GarageProfilePanel ref={profilePanel} key={`${accountGeneration}:${player?.id}`} accountSession={accountSession} onBack={leaveProfile} /> : screen === "create" ? <CharacterCreator step={creatorStep} onStep={changeCreatorStep}
          choice={creation.choice} facePreview={facePreview} onChoice={choice => setCreation(previous => ({ ...previous, choice }))}
          style={creation.style} onStyle={chooseStyle} onPreviewStyle={setPreviewStyle} onBody={chooseBody}
          name={name} nameIssue={nameIssue} onName={changeName} busy={busy} canSubmit={Boolean(draft && connected && accounts && (player || newPlayer))}
          onBack={() => back(true)} onSubmit={createDraft}
          submitLabel={player ? "Create character" : "Continue"} original={originalLook} build={dialogueBuild} onBuild={setDialogueBuild}
          voiceBody={body} voice={voice} suggestedVoice={suggestedVoice} voicePace={voicePace} onVoicePace={setVoicePace}
          onVoice={id => setSelectedVoice(previous => ({ ...previous, [body]: id }))} />
        : screen === "characters" && player && managedSlot ? <RosterCharacterManager key={`${player.id}/${managedSlot.id}`}
            owner={player.id} slot={managedSlot} connected={connected && !busy} onClose={() => setManagement(undefined)}
            onDeleted={() => {
              setRosterNotice({ owner: player.id, text: `${formatCharacterName(managedSlot.name)} was deleted.` });
              setManagement(undefined);
            }} />
        : screen === "characters" ? player && <CharacterRoster profile={player} selected={selectedSlot} limit={slotLimit}
            busy={busy} connected={connected}
            onManage={accountRoot ? slot => {
              setRosterNotice(undefined);
              clearFeedback();
              setManagement({ owner: player.id, slotId: slot.id });
            } : undefined}
            onChoose={slot => { setPreview({ owner: player.id, slotId: slot.id }); setRosterNotice(undefined); clearFeedback(); }}
            onCreate={openCreation} onEnter={slot => void run(() =>
              saveCharacter(player.id, "character_select", { character_id: slot.id }))}
            onBack={accountRoot ? undefined : back} /> : screen === "register" ? (
          <form key={screen} method="post" onSubmit={authenticate} hidden={submittedCredentials}
            style={submittedCredentials ? { display: "none" } : undefined}>
              <label data-controller-row>Email
                <input name="login" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
                  minLength={3} maxLength={254} required />
              </label>
              <label data-controller-row>Password
                <input name="password" type="password" autoComplete="new-password" minLength={15} maxLength={256} required />
              </label>
              <p className="welcome-help">Use at least 15 characters.</p>
            <div className="welcome-actions" data-controller-row>
              {navigation}
              <button type="submit" className="welcome-primary" disabled={busy || !connected || !accounts}>{label}</button>
            </div>
          </form>
        ) : <>
          <form className="garage-credentials" method="post" onFocusCapture={prepareLocalEntryHandoff}
            onPointerDownCapture={prepareLocalEntryHandoff} onSubmit={authenticate}
            hidden={submittedCredentials} style={submittedCredentials ? { display: "none" } : undefined}>
            <GarageCredentialFields disabled={busy || !accounts} />
          </form>
          <div className="garage-recovery" data-controller-row hidden={submittedCredentials}
            style={submittedCredentials ? { display: "none" } : undefined}>
            <GameButton variant="menu" aria-expanded={recoveryOpen} onPress={() => setRecoveryOpen(value => !value)}>
              Forgot password?
            </GameButton>
            {recoveryOpen && <p>Contact your game server operator to recover this account.</p>}
            {accounts && <GameButton variant="menu" disabled={busy} onPress={() => {
              clearFeedback();
              if (profile && !registered && profile.characters?.length) setStep("register");
              else { setNewPlayer(true); beginCreation(); }
            }}>Sign up</GameButton>}
          </div>
          {connected && !accounts && <p className="welcome-help">This welcome screen needs the updated game server.</p>}
        </>}
      </section>}
      <aside className={screen === "welcome" ? "garage-notices" : "welcome-notices"}
        aria-label={recoveryView ? "Session recovery" : "Announcements and issues"}
        data-recovery={recoveryView} data-other-tab={otherTab || undefined}>
        {sessionPending ? <>
          {recoveryView && <>
            <div className="recovery-kicker">
              <span aria-hidden="true" />
              {reconnecting ? "Session recovery" : entryIssue?.kind === "other-tab" ? "Active in another tab" : signInReason ? "Account" : "Connection"}
            </div>
            <h1>{reconnecting ? "Rejoining" : otherTab ? <>Play here<span>?</span></> : signInReason ? "Sign in again" : "Reconnect?"}</h1>
          </>}
          <p role="status" id="garage-connection-status">{entryNotice()}</p>
          {reconnecting && <div className="recovery-signal" aria-hidden="true" />}
          {showRecovery && <div data-controller-row data-controller-columns="auto" className="welcome-connection-actions">
            <GameButton variant="custom" pressFeedback className="chamfered-frame" disabled={working}
              aria-describedby="garage-connection-status" onPress={recoverEntry}>
              <MenuIcon name={signInReason ? "profile" : "resume"} />
              {signInReason ? "Return to sign-in" : "Reconnect"}
            </GameButton>
            {otherTab && <GameButton variant="custom" pressFeedback className="chamfered-frame" disabled={working}
              aria-describedby="garage-account-hint" onPress={() => void run(() => returnToStagingSignIn(false, "other-tab"))}>
              <MenuIcon name="profile" />Use another account
            </GameButton>}
          </div>}
          {otherTab && <p id="garage-account-hint" className="recovery-hint">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M6 8h15v13H6zM3 16H2V3h15v2M6 12h15" />
            </svg>
            Sign in to another account in this tab without changing the other tabs.
          </p>}
        </> : (busy || !connected || (confirmedProfile && !player)) && <p role="status" className="welcome-help">
          {working ? workingMessage : restoring ? "Loading your characters…" : "Waiting for the game server…"}
        </p>}
        {!busy && !managing && !accountOpen && screen === "characters" && rosterNotice && rosterNotice.owner === player?.id &&
          <ScreenNotice message={rosterNotice.text} />}
        {restoreError && !sessionPending && <ScreenNotice message={restoreError} role="alert" />}
      </aside>
      </div>
      </div>
    </main>
  </>;
}
