import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { SecondaryTabRow } from "../../components/menus/SecondaryTabRow";
import { assetAvailable } from "../../assets/runtimeAssets";
import type { MenuAction } from "../../controls/inputRouting";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { characterAppearance, type CharacterAppearance, type CharacterChoice } from "../characters/characterCatalog";
import { authoredEye } from "../characters/authoredEyes";
import { ROOK_IRIS_MODEL } from "../characters/rookIrisImage";
import { EyeAppearancePreview } from "../characters/EyeAppearancePreview";
import { EYE_COLORS, EYE_TYPES, eyeAppearancePatch, resolveEyeAppearance, type EyeChannel } from "../characters/eyeAppearance";
import { CreatorOption } from "./CreatorOption";
import "./creatorColors.css";
import "./creatorEyes.css";

function eyeTypeAvailable(type: string) {
  const path = type === "rook-native" ? ROOK_IRIS_MODEL : authoredEye(type)?.url;
  return !path || assetAvailable(path);
}

const channels = ["eye_type", "eye_color"] as const;
const labels = { eye_type: "Eye type", eye_color: "Eye color" };

/** Shared by creation and Wardrobe: changing one eye channel retains the other. */
export function CreatorEyes({ choice, onChoice, busy = false, onContinue, wardrobe = false, field }: {
  choice: CharacterChoice; onChoice: (next: CharacterChoice, change: Partial<CharacterAppearance>) => void;
  busy?: boolean; onContinue?: () => void; wardrobe?: boolean; field?: EyeChannel;
}) {
  const [tab, setChannel] = useState<EyeChannel>("eye_type");
  const channel = field ?? tab;
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  const restoringFocus = useRef(false);
  const appearance = characterAppearance(choice);
  const current = resolveEyeAppearance(appearance);
  const channelLabel = field ? (field === "eye_type" ? "Iris type" : "Iris color") : labels[channel];
  const values = channel === "eye_type" ? EYE_TYPES : EYE_COLORS;
  const active = channel === "eye_type" ? current.type : current.color;
  const typeLabel = EYE_TYPES.find(option => option.id === current.type)?.label;
  const colorLabel = EYE_COLORS.find(option => option.id === current.color)?.label;

  function focusSelected() {
    if (group.current?.closest("[inert]")) return;
    const selected = group.current?.querySelector<HTMLElement>('[aria-pressed="true"]:not([aria-disabled="true"])')
      ?? group.current?.querySelector<HTMLElement>('[data-creator-option]:not([aria-disabled="true"])');
    restoringFocus.current = true;
    selected?.focus({ preventScroll: true });
    restoringFocus.current = false;
  }
  function openChannel(next: EyeChannel) {
    if (busy) return;
    if (channel === next) focusSelected();
    else setChannel(next);
  }
  useLayoutEffect(focusSelected, [channel]);
  const cycle = useEffectEvent((event: Event) => {
    const action = (event as CustomEvent<MenuAction>).detail;
    if (busy || group.current?.closest("[inert]") || useTextKeyboardStore.getState().session) return;
    if (action === "previous_option" || action === "next_option") openChannel(channel === "eye_type" ? "eye_color" : "eye_type");
  });
  useEffect(() => {
    // Wardrobe reserves triggers for moving between toolbars and reaches these
    // tabs with arrows; creator forwards trigger/1/3 actions here once.
    if (wardrobe || field) return;
    window.addEventListener("avenlab:panel-action", cycle);
    return () => window.removeEventListener("avenlab:panel-action", cycle);
  }, [wardrobe, field]);

  function pick(value: string) {
    const type = channel === "eye_type" ? value : current.type;
    if (busy || !eyeTypeAvailable(type) || active === value) return;
    const patch = eyeAppearancePatch(appearance, channel, value);
    onChoice({ ...choice, appearance: { ...(choice.appearance ?? appearance), ...patch } }, patch);
  }
  function confirm() {
    if (!field && channel === "eye_type") openChannel("eye_color");
    else onContinue?.();
  }

  return <>
    {!field && <SecondaryTabRow navigation={wardrobe ? "arrows" : "triggers"}
      className="creator-color-channels creator-eye-channels" aria-label="Eye settings">
      {channels.map(key => <GameButton key={key} variant="custom" role="tab" data-creator-channel={key}
        id={id + key} aria-selected={channel === key} aria-controls={id + "-eyes"} disabled={busy}
        onPress={() => openChannel(key)}>{labels[key]}</GameButton>)}
    </SecondaryTabRow>}
    <div id={id + "-eyes"} className="creator-preview-field creator-eye-field" data-color-field={channel}
      role={field ? "group" : "tabpanel"} aria-label={field ? channelLabel : undefined} aria-labelledby={field ? undefined : id + channel}>
      <div ref={group} key={channel} className="creator-options creator-color-options creator-appearance-options creator-eye-options"
        data-controller-row data-controller-columns="auto" role="group" aria-label={channelLabel + " options"}>
        {values.map(option => {
          const preview = { ...appearance, ...eyeAppearancePatch(appearance, channel, option.id) };
          const unavailable = !eyeTypeAvailable(resolveEyeAppearance(preview).type);
          const color = "color" in option && typeof option.color === "string" ? option.color : undefined;
          return <CreatorOption key={option.id} id={option.id} label={option.label} selected={active === option.id}
            className="creator-appearance-card" hideTooltip busy={busy || unavailable}
            onFocusOption={() => { if (onContinue && !restoringFocus.current) pick(option.id); }}
            onPick={() => pick(option.id)} onConfirm={onContinue ? confirm : undefined}>
            <span className="creator-appearance-picture">
              <EyeAppearancePreview appearance={preview} characterId={choice.id} />
              {color && <span className="creator-appearance-color" aria-hidden="true" style={{ backgroundColor: color }} />}
            </span>
            <span className="creator-appearance-label">{option.label}</span>
            {unavailable && <small className="creator-appearance-status">Unavailable</small>}
          </CreatorOption>;
        })}
      </div>
      <span className="creator-preview-caption creator-eye-caption">{typeLabel} · {colorLabel}</span>
    </div>
  </>;
}
