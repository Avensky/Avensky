import { useCallback, useImperativeHandle, useLayoutEffect, useRef, type Dispatch, type Ref, type SetStateAction } from "react";
import { AppearanceHeading } from "./AppearanceHeading";
import { GameButton } from "../../components/GameButton";
import { useCharacterPreviewStore } from "./characterPreviewStore";
import { CHARACTER_POSE_GROUPS, POSE_MOTION_GROUPS, POSE_SEQUENCE_ID } from "./posePack";
import type { WardrobeNavigation } from "./DressingRoom";
import { MotionThumbnail } from "./MotionThumbnail";
import type { PosePackState } from "./motionPreviewDraft";

const poseOptions = CHARACTER_POSE_GROUPS.map(({ group, poses }) => <optgroup key={group} label={group}>
  {poses.map(pose => <option key={pose.id} value={pose.id}>{pose.name}</option>)}
</optgroup>);

function previewPose(id: string) {
  useCharacterPreviewStore.setState({ emote: { id }, playbackPaused: false });
}

export function CharacterPosePack({ onBack, disabled, navigation, state, onChange }: {
  onBack?: () => void; disabled: boolean; navigation?: Ref<WardrobeNavigation>; state: PosePackState; onChange: Dispatch<SetStateAction<PosePackState>>;
}) {
  const { from, motion, to, search, sequenceOpen } = state;
  const setFrom = (from: string) => onChange(current => ({ ...current, from }));
  const setMotion = (motion: string) => onChange(current => ({ ...current, motion }));
  const setTo = (to: string) => onChange(current => ({ ...current, to }));
  const setSearch = (search: string) => onChange(current => ({ ...current, search }));
  const setSequenceOpen = useCallback((sequenceOpen: boolean) => onChange(current => ({ ...current, sequenceOpen })), [onChange]);
  const sequenceButton = useRef<HTMLButtonElement>(null);
  const restoreSequence = useRef(false);
  const active = useCharacterPreviewStore(state => state.emote?.id);
  const query = search.trim().toLowerCase();
  const poses = CHARACTER_POSE_GROUPS.flatMap(({ poses }) => poses).filter(pose =>
    `${pose.id} ${pose.name}`.toLowerCase().includes(query));
  useImperativeHandle(navigation, () => ({ back() {
    if (!sequenceOpen) return false;
    restoreSequence.current = true;
    setSequenceOpen(false);
    return true;
  } }), [sequenceOpen, setSequenceOpen]);
  useLayoutEffect(() => {
    if (restoreSequence.current && !sequenceOpen) {
      restoreSequence.current = false;
      sequenceButton.current?.focus();
    }
  }, [sequenceOpen]);

  return <>
    <AppearanceHeading title={sequenceOpen ? "Sequence" : "Poses"} section="root" parent={sequenceOpen ? "Poses" : "Wardrobe"} onBack={onBack} />
    <div className="character-emote-results">
      <div className="motion-library-actions" data-controller-row>
        <button ref={sequenceButton} type="button" className="menu-control" aria-expanded={sequenceOpen}
          onClick={() => setSequenceOpen(!sequenceOpen)}>Sequence</button>
        <button type="button" className="menu-control" disabled={disabled || !active} onClick={() =>
          useCharacterPreviewStore.setState({ emote: null, playbackPaused: false })
        }>Return to idle</button>
      </div>
      {!sequenceOpen && <>
        <label className="character-emote-search" data-controller-row>Find a pose<input type="search" className="menu-control"
          value={search} placeholder="Pose name…" onChange={event => setSearch(event.target.value)} /></label>
        <div className="character-emotes motion-tile-grid" aria-label="Pose library" data-controller-row data-controller-columns="auto">
          {poses.map(pose => <GameButton key={pose.id} variant="custom" pressFeedback className="menu-control motion-card"
            data-pose-id={pose.id} disabled={disabled} aria-label={pose.name} aria-pressed={active === pose.id}
            onPress={() => { setFrom(pose.id); previewPose(pose.id); }}>
            <MotionThumbnail id={pose.id} /><span className="emote-name">{pose.name}</span>
          </GameButton>)}
        </div>
        {!poses.length && <p role="status">No poses match this search.</p>}
      </>}
      <div className="pose-sequence-controls" hidden={!sequenceOpen}>
      <label className="character-setting" data-controller-row>Start pose
        <select className="menu-control" aria-label="Start pose" value={from} onChange={event => setFrom(event.target.value)}>
          {poseOptions}
        </select>
      </label>
      <button type="button" className="menu-control" data-controller-row disabled={disabled} onClick={() => previewPose(from)}>Hold start pose</button>
      <label className="character-setting" data-controller-row>Animation
        <select className="menu-control" aria-label="Animation" value={motion} onChange={event => setMotion(event.target.value)}>
          {POSE_MOTION_GROUPS.map(({ group, motions }) => <optgroup key={group} label={group}>
            {motions.map(emote => <option key={emote.id} value={emote.id}>{emote.name}</option>)}
          </optgroup>)}
        </select>
      </label>
      <label className="character-setting" data-controller-row>End pose
        <select className="menu-control" aria-label="End pose" value={to} onChange={event => setTo(event.target.value)}>
          {poseOptions}
        </select>
      </label>
      <button type="button" className="menu-control" data-controller-row disabled={disabled} onClick={() => previewPose(to)}>Hold end pose</button>
      <button type="button" className="menu-control" data-controller-row disabled={disabled} onClick={() =>
        useCharacterPreviewStore.setState({ emote: { id: POSE_SEQUENCE_ID, sequence: { from, motion, to } }, playbackPaused: false })
      }>Play sequence</button>
      </div>
      {disabled && <p role="status">Pose playback is paused by Reduced Motion.</p>}
    </div>
  </>;
}
