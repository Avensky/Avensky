/**
 * Audit-only adapter over the shipped player animation sources. Do not import
 * this aggregate from a menu or runtime presenter: it intentionally loads the
 * complete source library. It creates no actors, mixers, clips or shared cache.
 */
import { CHARACTER_PERSONALITIES } from "../../characterPersonality";
import { COCKPIT_TAKES, cockpitTakesForWheel } from "../../cockpitEmotes";
import { availableFinderEmotes, FINDER_ACTIONS, FINDER_OBJECTS, matchesEmote } from "../../emoteFinder";
import { EMOTE_PROP_GRIPS } from "../../emoteProps";
import { automaticGarageEmoteIds, EMOTE_GROUPS, emoteCollection, type Emote } from "../../garageEmotes";
import { MAKEHUMAN_POSE_GROUPS } from "../../makehumanPoses";
import { MAKEUP_EMOTES, MIRROR_MAKEUP_EMOTES, makeupPreviewEmote } from "../../mirrorCheck";
import { CHARACTER_POSE_GROUPS, holdCharacterPose, POSE_MOTION_GROUPS } from "../../posePack";
import { SELECTION_POSES } from "../../selectionPoses";
import { HUB_CHARACTER_EMOTES } from "../../../hub/hubCharacterMotion";

export type AnimationKind = "standing-motion" | "held-pose" | "cockpit-take" | "makeup-motion" | "hub-motion";
export type AnimationResolver = "garage-emote" | "pose-pack" | "cockpit-take" | "makeup-preview" | "hub-motion";
export type AnimationContext = "standing-without-bag" | "standing-with-bag" | "held-pose" | "cockpit"
  | "makeup" | "side-mirror-fit" | "reference-hub-gait";
export type AuthoredAnimationVariant = {
  context: AnimationContext;
  sourceGroup: string;
  emote: Emote;
};
export type AnimationRecord = {
  id: string;
  name: string;
  kind: AnimationKind;
  resolver: AnimationResolver;
  collections: readonly string[];
  contexts: readonly AnimationContext[];
  durationSeconds: number | null;
  authored: readonly AuthoredAnimationVariant[];
  personalityIds: readonly string[];
  finder: { actions: readonly string[]; objects: readonly string[] };
  provenance: {
    catalogSource: string;
    origin: "native-authoring" | "imported-static-bvh" | "procedural-context" | "procedural-hub";
    sourcePack?: string;
    author?: string;
    licenseReview: "not-audited";
  };
  playback: {
    evaluation: "authored-keys" | "held-pose" | "contextual" | "hub-controller";
    repetition: "caller-controlled" | "held" | "controller-sampled" | "unknown";
    rootMotion: "authored-local-transform" | "scene-fitted" | "in-place-with-external-travel";
    layerReview: "unknown";
    rigFitReview: "not-audited";
  };
  requirements: readonly string[];
};
export type AnimationReference = {
  owner: string;
  targetId: string;
  relation: "personality" | "finder" | "automatic-garage" | "pose-sequence-motion" | "stance-pose" | "mirror-template";
};
export type AnimationCatalog = {
  records: readonly AnimationRecord[];
  references: readonly AnimationReference[];
  knownProps: readonly string[];
  coverage: { included: readonly string[]; excluded: readonly string[]; limits: readonly string[] };
};

const source = (file: string) => `frontend/src/game/characters/${file}`;
const unknownReview = { layerReview: "unknown", rigFitReview: "not-audited" } as const;

function record(id: string, name: string, kind: AnimationKind, resolver: AnimationResolver,
  catalogSource: string, origin: AnimationRecord["provenance"]["origin"]): AnimationRecord {
  return {
    id, name, kind, resolver, collections: [], contexts: [], durationSeconds: null, authored: [],
    personalityIds: [], finder: { actions: [], objects: [] },
    provenance: { catalogSource, origin, licenseReview: "not-audited" },
    playback: { evaluation: "authored-keys", repetition: "caller-controlled", rootMotion: "authored-local-transform", ...unknownReview },
    requirements: [],
  };
}

/** All associations derive from current exports; existing IDs are never renamed. */
export function buildAnimationCatalog(): AnimationCatalog {
  const records: AnimationRecord[] = [];
  const references: AnimationReference[] = [];
  const standing = new Map<string, AnimationRecord>();
  for (const bag of [false, true]) {
    const context: AnimationContext = bag ? "standing-with-bag" : "standing-without-bag";
    for (const group of EMOTE_GROUPS) for (const emote of emoteCollection(group, bag)) {
      let entry = standing.get(emote.id);
      if (!entry) {
        entry = record(emote.id, emote.name, "standing-motion", "garage-emote", source("garageEmotes.ts"), "native-authoring");
        entry.durationSeconds = emote.duration;
        standing.set(emote.id, entry);
        records.push(entry);
      }
      entry.collections = [...new Set([...entry.collections, group])];
      entry.contexts = [...new Set([...entry.contexts, context])];
      // Retain variants, including accidental repeats, so validation can detect
      // collisions rather than letting Map overwrite conceal them.
      entry.authored = [...entry.authored, { context, sourceGroup: group, emote }];
    }
    for (const item of availableFinderEmotes(bag)) {
      references.push({ owner: `finder:${context}`, targetId: item.id, relation: "finder" });
      const entry = standing.get(item.id);
      if (entry) entry.finder = {
        actions: FINDER_ACTIONS.filter(action => matchesEmote(item, [action.toLowerCase()])),
        objects: FINDER_OBJECTS.filter(object => matchesEmote(item, [object.toLowerCase()])),
      };
    }
    for (const id of automaticGarageEmoteIds(bag)) references.push({ owner: `automatic:${context}`, targetId: id, relation: "automatic-garage" });
  }
  for (const personality of CHARACTER_PERSONALITIES) for (const id of personality.emotes) {
    references.push({ owner: `personality:${personality.id}`, targetId: id, relation: "personality" });
    const entry = standing.get(id);
    if (entry) entry.personalityIds = [...entry.personalityIds, personality.id];
  }

  const imported = new Map<string, string>(MAKEHUMAN_POSE_GROUPS.flatMap(group => group.poses.map(pose => [pose.id, group.pack] as const)));
  const selectionIds = new Set<string>(SELECTION_POSES.map(pose => pose.id));
  for (const group of CHARACTER_POSE_GROUPS) for (const pose of group.poses) {
    const pack = imported.get(pose.id);
    const entry = record(pose.id, pose.name, "held-pose", "pose-pack",
      source(pack ? "makehumanPoses.ts" : selectionIds.has(pose.id) ? "selectionPoses.ts" : "posePack.ts"),
      pack ? "imported-static-bvh" : "native-authoring");
    entry.collections = [group.group]; entry.contexts = ["held-pose"];
    const held = holdCharacterPose(pose);
    entry.durationSeconds = held.duration;
    entry.authored = [{ context: "held-pose", sourceGroup: group.group, emote: held }];
    entry.provenance = { ...entry.provenance, ...(pack ? { sourcePack: pack } : {}), ...(pose.author ? { author: pose.author } : {}) };
    entry.playback = { ...entry.playback, evaluation: "held-pose", repetition: "held" };
    records.push(entry);
  }
  for (const pose of SELECTION_POSES) references.push({ owner: pose.emoteId, targetId: pose.id, relation: "stance-pose" });
  for (const group of POSE_MOTION_GROUPS) for (const motion of group.motions) {
    references.push({ owner: `pose-sequence:${group.group}`, targetId: motion.id, relation: "pose-sequence-motion" });
  }

  const withoutSteering = new Set<string>(cockpitTakesForWheel(false, true).map(take => take.id));
  const withoutDrivingSet = new Set<string>(cockpitTakesForWheel(true, false).map(take => take.id));
  for (const take of COCKPIT_TAKES) {
    const entry = record(take.id, take.name, "cockpit-take", "cockpit-take", source("cockpitEmotes.ts"), "procedural-context");
    entry.contexts = ["cockpit"]; entry.collections = ["Cockpit"]; entry.durationSeconds = take.duration;
    entry.playback = { ...entry.playback, evaluation: "contextual", repetition: "unknown", rootMotion: "scene-fitted" };
    entry.requirements = ["fitted-cockpit", ...(!withoutSteering.has(take.id) ? ["steering-parts"] : []),
      ...(!withoutDrivingSet.has(take.id) ? ["driving-set"] : [])];
    records.push(entry);
  }
  for (const item of MAKEUP_EMOTES) {
    const emote = makeupPreviewEmote(item.id);
    const entry = record(item.id, item.name, "makeup-motion", "makeup-preview", source("mirrorCheck.ts"), "native-authoring");
    entry.contexts = ["makeup"]; entry.collections = ["Makeup"];
    if (emote) {
      entry.authored = [{ context: "makeup", sourceGroup: "Makeup", emote }];
      entry.durationSeconds = emote.duration;
    }
    records.push(entry);
  }
  for (const item of MIRROR_MAKEUP_EMOTES) {
    const entry = record(item.id, item.name, "makeup-motion", "makeup-preview", source("mirrorCheck.ts"), "procedural-context");
    entry.contexts = ["side-mirror-fit"]; entry.collections = ["Side mirror"];
    entry.playback = { ...entry.playback, evaluation: "contextual", rootMotion: "scene-fitted" };
    entry.requirements = ["fitted-side-mirror"];
    // Do not invent a scene fit just to obtain keys or a duration for the audit.
    const template = MAKEUP_EMOTES.find(candidate => candidate.mirrorId === item.id);
    if (template) references.push({ owner: item.id, targetId: template.id, relation: "mirror-template" });
    records.push(entry);
  }
  for (const emote of HUB_CHARACTER_EMOTES) {
    const entry = record(emote.id, emote.name, "hub-motion", "hub-motion", "frontend/src/game/hub/hubCharacterMotion.ts", "procedural-hub");
    entry.contexts = ["reference-hub-gait"]; entry.collections = ["Hub"]; entry.durationSeconds = emote.duration;
    entry.authored = [{ context: "reference-hub-gait", sourceGroup: "Hub", emote }];
    entry.playback = { ...entry.playback, evaluation: "hub-controller", repetition: "controller-sampled", rootMotion: "in-place-with-external-travel" };
    entry.requirements = ["runtime-rig-calibration", "authoritative-hub-state"];
    records.push(entry);
  }
  return {
    records, references, knownProps: Object.keys(EMOTE_PROP_GRIPS),
    coverage: {
      included: ["Player standing collections and bag variants", "Held poses", "Cockpit take descriptors", "Makeup and mirror descriptors", "Default-rig hub authoring definitions"],
      excluded: ["NPC-specific clips and quest choreography", "Scene-fitted door, hood, chair and lean interactions", "User-device saved emotes and dynamic pose-sequence instances", "Dialogue/voice trigger graphs and compiled actor UUID tracks"],
      limits: ["Source inventory only; no visual, clothing-contact, license or device-performance certification",
        "Mirror and cockpit choreography is not evaluated without its real scene fit",
        "Held poses do not establish chair, floor, prop or gameplay contact support",
        "Hub definitions use the default gait rig; runtime calibrated variants are not evaluated",
        "Finder tags preserve existing search matches; collection names do not establish additive layers or loop safety"],
    },
  };
}
