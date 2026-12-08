import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { AngledGameTab } from "../../components/menus/MenuTabButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import { openFieldKeyboard } from "../../components/text/openFieldKeyboard";
import { bindWelcomeMenuPanel, routeMenuAction, type MenuAction } from "../../controls/inputRouting";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { AngledHeaderLeft } from "../../components/menus/AngledHeaderLeft";
import { GarageBrandTab } from "./GarageBrandTab";
import { ProfilePortrait } from "../characters/CharacterPortrait";
import { CHARACTERS, availableHairStyles, hairstylePreviewLabel, characterAppearance, characterFaceOptions, type CharacterChoice } from "../characters/characterCatalog";
import { AppearanceHeading } from "../characters/AppearanceHeading";
import { useRookDorian } from "../characters/rookVisualState";
import { CHARACTER_STYLES, attitudeName, type CharacterBody } from "../characters/characterStyles";
import { CreatorColors } from "./CreatorColors";
import { CreatorAppearanceSections, CreatorEyeDetails } from "./CreatorAppearanceSections";
import { CreatorEyes } from "./CreatorEyes";
import { CreatorHairstyles } from "./CreatorHairstyles";
import { creatorSteps, hairFields, eyeFields, fieldLabels, type AppearanceField, type CreatorStep } from "./creatorSteps";
import { nextCreatorControl } from "./creatorNavigation";
import { CreatorOption } from "./CreatorOption";
import { PersonalityPoints } from "./PersonalityPoints";
import { type PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import { CreatorVoice } from "./CreatorVoice";
import { CHARACTER_VOICES, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { CREATOR_BUILD_SECTIONS, CharacterBuildTiles, CharacterBuildBack, CharacterTalents, type CreatorBuildSection } from "../characters/CharacterBuildTiles";
import "./characterCreator.css";

const labels: Record<CreatorStep, string> = {
  gender: "Gender", looks: "Looks", skin: "Skin tone", hair: "Hair", eyes: "Eyes", makeup: "Makeup", voice: "Voice", personality: "Personality",
};
const personalityIcons: Record<string, MenuIconName> = {
  neutral: "profile", friendly: "social", racer: "missions", mechanic: "garage", stoic: "explore", scientist: "concepts",
  elegant: "appearance", shy: "profile", playful: "controller", tsundere: "heroes", explorer: "explore", performer: "audio",
};
const starterFaces = CHARACTERS.map(character => ({
  character,
  choice: { id: character.id, outfit: character.outfits[0].id } satisfies CharacterChoice,
}));

type Props = {
  step: CreatorStep; onStep: (step: CreatorStep) => void;
  choice: CharacterChoice; facePreview: CharacterChoice; onChoice: (choice: CharacterChoice) => void;
  onBody: (body: CharacterBody) => void;
  style: string; onStyle: (id: string) => void; onPreviewStyle: (id?: string) => void;
  name: string; nameIssue?: string; onName: (value: string) => void;
  busy: boolean; canSubmit: boolean; submitLabel: string; onBack: () => void; onSubmit: () => void;
  original?: CharacterChoice;
  voiceBody: CharacterBody; voice: CharacterVoiceId; suggestedVoice: CharacterVoiceId; onVoice: (id: CharacterVoiceId) => void;
  voicePace: VoicePace; onVoicePace: (pace: VoicePace) => void;
  build: PointBuild; onBuild: (build: PointBuild) => void;
};

export function CharacterCreator({ step, onStep, choice, facePreview, onChoice, onBody, style, onStyle, onPreviewStyle,
  name, nameIssue, onName, busy, canSubmit, submitLabel, onBack, onSubmit, original, build, onBuild, voiceBody, voice, suggestedVoice, onVoice, voicePace, onVoicePace }: Props) {
  const steps = creatorSteps();
  const headerStops: readonly (CreatorStep | "back")[] = ["back", ...steps];
  const index = steps.indexOf(step);
  const final = step === "personality";
  const panel = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const footerAction = useRef<HTMLDivElement>(null);
  const nameRow = useRef<HTMLSpanElement>(null);
  const [editingName, setEditingName] = useState(false);
  const [buildSection, setBuildSection] = useState<CreatorBuildSection | null>(null);
  const [field, setField] = useState<AppearanceField | null>(null);
  const fields: readonly AppearanceField[] = step === "hair" ? hairFields : step === "eyes" ? eyeFields : [];
  const activeField = field && fields.includes(field) ? field : null;
  const returnField = useRef<AppearanceField | null>(null);
  const [hairDetail, setHairDetail] = useState<string>();
  const returnHairTile = useRef<string | undefined>(undefined);
  const inspectedHair = activeField === "hairstyle" && hairDetail
    ? availableHairStyles(choice.id).find(style => style.id === hairDetail) : undefined;
  const hairPending = Boolean(inspectedHair && characterAppearance(choice).hair !== inspectedHair.id);
  const returnTile = useRef<CreatorBuildSection | null>(null);
  const focusBuildChild = useRef(false);
  function chooseBuildSection(section: CreatorBuildSection) {
    onPreviewStyle();
    returnTile.current = section;
    focusBuildChild.current = true;
    setBuildSection(section);
  }
  function closeBuildSection() {
    onPreviewStyle();
    setBuildSection(null);
  }
  function openField(next: AppearanceField | null) {
    if (busy) return;
    if (!next) returnField.current = activeField;
    setHairDetail(undefined);
    returnHairTile.current = undefined;
    setField(next);
  }
  function back() {
    if (inspectedHair) {
      returnHairTile.current = inspectedHair.id;
      setHairDetail(undefined);
    } else if (activeField) openField(null);
    else if (final && buildSection) closeBuildSection();
    else onBack();
  }
  const scope = useId();
  const faceOptions = characterFaceOptions(choice.id);
  const nativeRook = useRookDorian(choice.id);
  const contoursUnavailable = choice.id === "jules-okafor" && !nativeRook;

  function go(next: CreatorStep) {
    if (busy || !steps.includes(next)) return;
    if (next === step) {
      if (activeField) { openField(null); return; }
      if (document.activeElement === backButton.current) selectedOption()?.focus({ preventScroll: true });
      return;
    }
    setEditingName(false);
    setField(null);
    returnField.current = null;
    if (step === "hair") {
      setHairDetail(undefined);
      returnHairTile.current = undefined;
    }
    if (final) closeBuildSection();
    onStep(next);
  }
  function advance() {
    if (busy || hairPending) return;
    const nextField = activeField && fields[fields.indexOf(activeField) + 1];
    if (nextField) openField(nextField);
    else if (!final) go(steps[index + 1]);
    else if (canSubmit) onSubmit();
  }

  const unavailableContour = step === "looks" && contoursUnavailable
    && Boolean(choice.appearance?.face_shape && choice.appearance.face_shape !== "original");
  const selectedOption = useCallback(() => {
    // Opening a fallback preview must not focus/pick Original over a saved
    // contour that this actor cannot render. Keep the draft and offer Back.
    if (unavailableContour) {
      return panel.current?.querySelector<HTMLElement>('[data-creator-option="appearance-back"]') ?? null;
    }
    return panel.current?.querySelector<HTMLElement>("[data-creator-hair-back]") ??
      panel.current?.querySelector<HTMLElement>('.creator-color-options [aria-pressed="true"]') ??
      panel.current?.querySelector<HTMLElement>('[data-creator-option][aria-pressed="true"]') ??
      panel.current?.querySelector<HTMLElement>('[data-creator-option]:not([data-creator-option="appearance-back"])') ??
      panel.current?.querySelector<HTMLElement>("[data-creator-option]") ?? null;
  }, [unavailableContour]);
  function beginName(controller: boolean) {
    const input = nameInput.current;
    if (!input) return;
    if (controller) {
      openFieldKeyboard(input, onName, { cancel: nameRow.current, done: footerAction.current, preserveOnExit: true });
    } else {
      input.focus({ preventScroll: true });
    }
  }
  function finishNativeName(done: boolean) {
    const next = done && canSubmit ? footerAction.current : nameRow.current;
    next?.focus({ preventScroll: true });
  }

  function navigate(action: MenuAction) {
    if (busy || useTextKeyboardStore.getState().session || panel.current?.closest("[inert]")) return;
    const active = document.activeElement;
    if (nameInput.current && active === nameInput.current) {
      if (action === "activate") beginName(true);
      if (action === "back") finishNativeName(false);
      return;
    }
    if (fields.length && (action === "previous_option" || action === "next_option") && (!activeField || step === "eyes")) {
      const offset = action === "previous_option" ? -1 : 1;
      const current = activeField ?? (active instanceof HTMLElement ? active.dataset.appearanceSection as AppearanceField : undefined);
      const position = current ? fields.indexOf(current) : -1;
      const next = fields[position < 0 ? (offset > 0 ? 0 : fields.length - 1) : (position + offset + fields.length) % fields.length];
      if (activeField) openField(next);
      else panel.current?.querySelector<HTMLElement>(`[data-appearance-section="${next}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (final && (action === "previous_option" || action === "next_option")) {
      if (!buildSection) {
        const offset = action === "previous_option" ? -1 : 1;
        const current = CREATOR_BUILD_SECTIONS.findIndex(section => active instanceof HTMLElement && active.dataset.buildTile === section);
        const count = CREATOR_BUILD_SECTIONS.length;
        const next = CREATOR_BUILD_SECTIONS[current < 0 ? (offset > 0 ? 0 : count - 1) : (current + offset + count) % count];
        panel.current?.querySelector<HTMLElement>('[data-build-tile="'+next+'"]')?.focus({preventScroll:true});
      }
      return;
    }
    if (action === "previous_tab" || action === "next_tab") {
      const offset = action === "previous_tab" ? -1 : 1;
      const from = active === backButton.current ? "back" : step;
      const next = headerStops[(headerStops.indexOf(from) + offset + headerStops.length) % headerStops.length];
      if (next === "back") backButton.current?.focus({ preventScroll: true });
      else go(next);
    } else if (action === "left" || action === "right" || action === "up" || action === "down") {
      const horizontal = action === "left" || action === "right";
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('[data-creator-option]:not([aria-disabled="true"]), [data-creator-name-nav]') ?? [])
        // Back occupies the heading row. Left/right cycles the choices while
        // up/down can reach Back without changing the selected appearance.
        .filter(control => !horizontal || control === active || control.dataset.creatorOption !== "appearance-back");
      if (footerAction.current && ((final && canSubmit) || step === "voice" || (fields.length > 0 && !hairPending))) controls.push(footerAction.current);
      const current = active instanceof HTMLElement && controls.includes(active) ? active : selectedOption();
      const next = active === backButton.current ? current : current && nextCreatorControl(controls, current, action);
      next?.focus({ preventScroll: true });
    } else if (action === "activate") {
      if (nameRow.current && active === nameRow.current) beginName(true);
      else if (active instanceof HTMLElement && active.closest(".creator-controls")) active.click();
      else selectedOption()?.click();
    } else if (action === "back") back();
  }
  const onPanelAction = useEffectEvent((event: Event) => navigate((event as CustomEvent<MenuAction>).detail));
  useEffect(() => {
    window.addEventListener("avenlab:panel-action", onPanelAction);
    return () => {
      window.removeEventListener("avenlab:panel-action", onPanelAction);
      const keyboard = useTextKeyboardStore.getState();
      if (keyboard.session?.id === scope + "-name") keyboard.close();
    };
  }, [scope]);
  useLayoutEffect(() => {
    if (panel.current) return bindWelcomeMenuPanel(panel.current);
  }, []);
  useLayoutEffect(() => {
    if (inspectedHair) {
      panel.current?.querySelector<HTMLElement>("[data-creator-hair-back]")?.focus({ preventScroll: true });
    } else if (activeField === "hairstyle" && returnHairTile.current) {
      panel.current?.querySelector<HTMLElement>(`[data-creator-option="${returnHairTile.current}"]`)?.focus({ preventScroll: true });
      returnHairTile.current = undefined;
    } else if (!activeField && returnField.current) {
      panel.current?.querySelector<HTMLElement>(`[data-appearance-section="${returnField.current}"]`)?.focus({ preventScroll: true });
      returnField.current = null;
    } else if (final && buildSection && focusBuildChild.current) {
      focusBuildChild.current = false;
      panel.current?.querySelector<HTMLElement>('[data-build-back]')?.focus({preventScroll:true});
    } else if (final && !buildSection && returnTile.current) {
      panel.current?.querySelector<HTMLElement>('[data-build-tile="'+returnTile.current+'"]')?.focus({preventScroll:true});
      returnTile.current = null;
    } else if (!panel.current?.contains(document.activeElement)) selectedOption()?.focus({ preventScroll: true });
  }, [step, activeField, buildSection, final, inspectedHair, selectedOption]);
  function keyboard(event: KeyboardEvent) {
    if (event.defaultPrevented || event.target === nameInput.current || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const key = event.key.toLowerCase();
    const actions: Record<string, MenuAction> = {
      q: "previous_tab", e: "next_tab", "1": "previous_option", "3": "next_option",
      arrowleft: "left", a: "left", arrowright: "right", d: "right",
      arrowup: "up", w: "up", arrowdown: "down", s: "down", escape: "back",
    };
    const nameKey = nameRow.current && event.target === nameRow.current && (key === "enter" || key === " ");
    const action = actions[key];
    if (!action && !nameKey && !["pageup", "pagedown", "tab"].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (nameKey) beginName(false);
    else if (action === "previous_option" || action === "next_option") { if (final) navigate(action); else routeMenuAction(action); }
    else if (action) navigate(action);
  }

  return <div className="creator-controls" onKeyDown={keyboard}>
    <header className="garage-entry-header angled-tab-header creator-header">
      <AngledHeaderLeft leading={<GarageBrandTab ref={backButton} className="creator-back"
        aria-label={inspectedHair ? "Back to hairstyles" : activeField ? "Back to " + labels[step].toLowerCase() : final && buildSection ? "Back to character build" : "Back to character selection"} disabled={busy} onPress={back} />}>
        <nav className="angled-header-tabs" role="tablist" aria-label="Character creation steps">
          {steps.map(key => <AngledGameTab key={key} id={scope + key} aria-label={labels[key]}
            aria-controls={scope + "-panel"} selected={step === key} disabled={busy} onPress={() => go(key)}>
            {labels[key]}
          </AngledGameTab>)}
        </nav>
      </AngledHeaderLeft>
    </header>
    <div ref={panel} id={scope + "-panel"} role="tabpanel" aria-labelledby={scope + step}
      className="creator-panel" data-creator-step={step} data-appearance-field={activeField ?? undefined} data-build-section={final ? buildSection ?? "root" : undefined}
      onPointerUpCapture={event => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const option = (event.target as Element).closest<HTMLElement>('[data-creator-option]:not([aria-disabled="true"])');
        // GameButton keeps taps from opening the mobile keyboard. Align focus
        // only on the chosen tile so the next D-pad move starts from that tap.
        option?.focus({ preventScroll: true });
      }}
      onFocusCapture={event => {
        if (event.target.matches("[data-creator-option],[data-creator-name-nav]")) event.target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }}>
      {!(final && buildSection) && <AppearanceHeading key={"heading-" + (activeField ?? step)} creator busy={busy}
        onBack={activeField || index === 0 ? back : () => go(steps[index - 1])}
        title={inspectedHair?.label ?? (activeField ? fieldLabels[activeField] : final ? "Character build" : labels[step])}
        parent={inspectedHair ? "hairstyle gallery" : activeField ? labels[step].toLowerCase() : index > 0 ? labels[steps[index - 1]].toLowerCase() : "character selection"}
        hairBack={Boolean(inspectedHair)} />}
      {final && buildSection && <CharacterBuildBack section={buildSection} creator busy={busy} onBack={closeBuildSection} />}
      {(step === "gender" || step === "looks") && <div key={step} className="creator-options creator-portraits" role="group"
        aria-label={labels[step]}>
        {step === "gender" ? starterFaces.map(({ character, choice: face }) => {
          const gender = character.gender as CharacterBody;
          const selected = choice.id === face.id;
          const title = gender === "female" ? "Female" : "Male";
          const pick = () => { if (!selected) onBody(gender); };
          return <CreatorOption key={face.id} id={gender} label={title}
            selected={selected} busy={busy} onFocusOption={pick} onPick={pick} onConfirm={advance}>
            <ProfilePortrait choice={face} label={title} welcomePreview="roster" />
            <span className="creator-portrait-label">{title}</span>
          </CreatorOption>;
        }) : faceOptions.map(({ id, label }) => {
          const selected = (choice.appearance?.face_shape ?? "original") === id;
          const unavailable = contoursUnavailable && id !== "original";
          const faceShape = id === "original" ? undefined : id;
          const preview = { ...facePreview, appearance: { ...(facePreview.appearance ?? characterAppearance(facePreview)), face_shape: faceShape } };
          const pick = () => {
            if (!busy && !unavailable && !selected) onChoice({ ...choice, appearance: { ...(choice.appearance ?? characterAppearance(choice)), face_shape: faceShape } });
          };
          return <CreatorOption key={id} id={id} label={label} selected={selected} busy={busy || unavailable}
            onFocusOption={pick} onPick={pick} onConfirm={advance}>
            <ProfilePortrait choice={preview} label={label} welcomePreview="roster" />
            <span className="creator-portrait-label">{label}</span>
          </CreatorOption>;
        })}
      </div>}
      {step === "looks" && contoursUnavailable && <p className="creator-appearance-status" role="status">
        Looks 2 and 3 are unavailable with the currently loaded body. Your saved Look is kept.
      </p>}
      {fields.length > 0 && !activeField && <CreatorAppearanceSections fields={fields} title={labels[step]} choice={choice} busy={busy} onOpen={openField} />}
      {activeField === "hairstyle" && <CreatorHairstyles choice={choice} onChoice={onChoice} busy={busy}
        detailId={inspectedHair ? inspectedHair.id : undefined} onInspect={setHairDetail} captionInFooter />}
      {(step === "skin" || step === "makeup" || activeField === "hair_color" || activeField === "brow_color") &&
        <CreatorColors key={activeField ?? step} step={activeField === "hair_color" ? "hair" : activeField === "brow_color" ? "brows" : step === "skin" ? "skin" : "makeup"}
          choice={choice} onChoice={onChoice} busy={busy} onContinue={advance} />}
      {(activeField === "eye_type" || activeField === "eye_color") && <CreatorEyes field={activeField} choice={choice} onChoice={onChoice} busy={busy} onContinue={advance} />}
      {(activeField === "eye_shape" || activeField === "brow_style" || activeField === "eye_effect") &&
        <CreatorEyeDetails key={activeField} field={activeField} choice={choice} onChoice={onChoice} busy={busy} onContinue={advance} />}
      {step === "voice" && <CreatorVoice body={voiceBody} selected={voice} suggested={suggestedVoice} pace={voicePace} busy={busy}
        onSelect={onVoice} onPace={onVoicePace} />}
      {final && <>
        {!buildSection && <CharacterBuildTiles build={build} busy={busy} creator voiceLabel={CHARACTER_VOICES.find(item => item.id === voice)?.label ?? "Choose voice"} onOpen={chooseBuildSection}/>}
        {buildSection && buildSection !== "style" && buildSection !== "talents" && buildSection !== "voice" && <PersonalityPoints key={buildSection} build={build} pool={buildSection} onChange={onBuild} busy={busy} creator />}
        {buildSection === "voice" && <CreatorVoice body={voiceBody} selected={voice} suggested={suggestedVoice} pace={voicePace} busy={busy}
          onSelect={onVoice} onPace={onVoicePace} />}
        {buildSection === "talents" && <CharacterTalents build={build} creator/>}
        {buildSection === "style" && <div className="creator-options creator-personalities" role="group" aria-label="Starter style and signature emotes"
          onMouseLeave={() => onPreviewStyle()} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onPreviewStyle(); }}>
          {CHARACTER_STYLES.map(item => {
            const label = attitudeName(item.attitude) ?? item.name;
            return <CreatorOption key={item.id} id={item.id} label={label} selected={style === item.id} busy={busy}
              hoverPreview onFocusOption={() => onPreviewStyle(item.id)} onPick={() => onStyle(item.id)} onConfirm={beginName}>
              <MenuIcon name={personalityIcons[item.attitude] ?? "profile"} /><span>{label}</span>
            </CreatorOption>;
          })}
          {original && <CreatorOption id="original" label="Keep current look" selected={style === "original"} busy={busy}
            hoverPreview onFocusOption={() => onPreviewStyle("original")} onPick={() => onStyle("original")} onConfirm={beginName}>
            <MenuIcon name="profile" /><span>Keep current look</span>
          </CreatorOption>}
        </div>}
        <div className="creator-name">
          <label htmlFor={scope + "-name"}>Character name</label>
          <div className="creator-name-input-wrap">
            <span ref={nameRow} data-creator-name-nav className="creator-name-field chamfered-frame"
              role="group" aria-label="Character name" tabIndex={busy ? -1 : 0}>
              <input ref={nameInput} id={scope + "-name"} name="characterName" value={name}
                aria-invalid={nameIssue ? true : undefined} aria-describedby={nameIssue ? scope + "-name-issue" : undefined} autoComplete="nickname" autoCapitalize="words"
                minLength={2} maxLength={24} required disabled={busy} tabIndex={-1}
                onFocus={() => setEditingName(true)} onBlur={() => setEditingName(false)}
                onChange={event => onName(event.target.value)} onKeyDown={event => {
                  if (event.nativeEvent.isComposing || !["Escape", "Enter"].includes(event.key)) return;
                  event.preventDefault(); event.stopPropagation();
                  if (!event.repeat) finishNativeName(event.key === "Enter");
                }} />
            </span>
            {editingName && <GameButton variant="custom" className="creator-name-exit chamfered-frame"
              aria-label="Exit name editing" onPress={() => finishNativeName(false)}>
              <ControlGlyph controller="B" /><span>Exit</span>
            </GameButton>}
          </div>
          {nameIssue && <p id={scope + "-name-issue"} role="alert" className="welcome-error">{nameIssue}</p>}
        </div>
      </>}
    </div>
    <footer className={activeField === "hairstyle" ? "creator-footer creator-footer--hairstyle" : "creator-footer"}>
      {activeField === "hairstyle" && <div className="creator-hairstyle-caption" aria-live="polite">
        <span className="creator-panel-title">{inspectedHair?.label ?? hairstylePreviewLabel(choice.id, characterAppearance(choice).hair)}</span>
      </div>}
      <GameButton ref={footerAction} variant="custom" className="creator-continue" data-creator-continue
        disabled={busy || hairPending || (final && !canSubmit)} onPress={advance}>
        <ControlGlyph controller="A" /><span>{final ? submitLabel : "Continue"}</span>
      </GameButton>
    </footer>
  </div>;
}
