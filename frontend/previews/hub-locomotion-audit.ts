import { AnimationMixer, Color, DirectionalLight, GridHelper, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { applyVillagerLook, prepareVillager } from "../src/game/characters/villagerModel";
import { isCompleteRookDorian } from "../src/game/characters/rookDorian";
import { selectAuditRigs, type hubAuditRigs } from "../scripts/hub-audit-rigs";
import { characterLook } from "../src/game/characters/characterCatalog";
import { buildEmoteClips } from "../src/game/characters/garageEmotes";
import { SIDEWAYS_CHECK, WALK_EMOTES, WALK_TO_MARK } from "../src/game/characters/walkingEmotes";
import { createHubCharacterEmotes, measureHubGait, measureHubVaultRig } from "../src/game/hub/hubCharacterMotion";
import { HUB_GAITS, sampleHubGait } from "../src/game/hub/hubGait";

// Offline, deterministic real-asset pose inspection. No socket or saved state.
// Screenshots of licensed heroes remain local; commit measurements and source only.
const scene = new Scene(); scene.background = new Color("#19282d");
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(640, 600); renderer.setPixelRatio(1); document.body.append(renderer.domElement);
const camera = new OrthographicCamera(-1.05, 1.05, .985, -.985, .05, 40);
const target = new Vector3(0, .88, 0);
scene.add(new HemisphereLight("#e6f0ff", "#89978e", 2));
const key = new DirectionalLight("#fff0dd", 3); key.position.set(3, 6, 5); scene.add(key);
const floor = new Mesh(new PlaneGeometry(30, 30), new MeshStandardMaterial({ color: "#435452", roughness: 1 }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const grid = new GridHelper(20, 80, "#9aa99c", "#647970"); grid.position.y = .002; scene.add(grid);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

async function load({ name, url }: typeof hubAuditRigs[number]) {
  const female = name === "Vesper";
  const source = await loader.loadAsync(url);
  if ((name === "Dorian") !== isCompleteRookDorian(source.scene))
    throw new Error(`Expected ${name} at ${url}. Check the installed rig before recording.`);
  const model = prepareVillager(source.scene, { female, fitted: !female });
  if (model.root.userData.animationRigName !== name) throw new Error(`Unexpected rig for ${name}`);
  applyVillagerLook(model, characterLook({ id: female ? "mara-vega" : "jules-okafor", outfit: female ? "shop-crew" : "race-crew" })!);
  const rig = measureHubGait(model.root);
  const clips = buildEmoteClips(model.root, [...createHubCharacterEmotes(rig, measureHubVaultRig(model.root)), ...WALK_EMOTES, WALK_TO_MARK, SIDEWAYS_CHECK]);
  const mixer = new AnimationMixer(model.root);
  model.root.visible = false; scene.add(model.root);
  return { model, rig, clips, mixer };
}

try {
  const requested = selectAuditRigs(new URLSearchParams(location.search).get("rig") ?? undefined);
  const heroes: Record<string, Awaited<ReturnType<typeof load>>> = {};
  for (const rig of requested) heroes[rig.name] = await load(rig);
  const point = new Vector3();
  type Kind = "idle" | "walk" | "brisk" | "run" | "backWalk" | "backRun" | "jumpTakeoff" | "jumpRise" | "jumpApex" | "jumpFall" | "jumpLand" | "climb" | "hang" | "shimmy" | "corner" | "swim" | "tread" | "vault" | "vaultLowFar" | "vaultHighNear" | "vaultHighFar" | "garage-casual" | "garage-mark" | "garage-sideways";
  const garageNames = { "garage-casual": "walk-casual Casual walk", "garage-mark": "171 Walk to the mark", "garage-sideways": "042 Sideways check" };
  const sample = (hero: keyof typeof heroes, kind: Kind, phase: number, view: "side" | "front" | "three-quarter" = "side", render = true) => {
    for (const state of Object.values(heroes)) { state.mixer.stopAllAction(); state.model.root.visible = false; }
    const state = heroes[hero], clipName = kind in garageNames ? garageNames[kind as keyof typeof garageNames] : `hub-${kind} ${kind}`;
    const clip = state.clips.find(candidate => candidate.name === clipName)!;
    const action = state.mixer.clipAction(clip); action.play(); action.paused = true;
    action.time = phase * clip.duration; state.mixer.update(0); state.model.root.visible = true;
    state.model.root.updateMatrixWorld(true);
    camera.position.set(...(view === "side" ? [5, 1.3, 0] : view === "front" ? [0, 1.3, 5] : [3.7, 1.3, 4]) as [number, number, number]);
    camera.lookAt(target); camera.updateMatrixWorld(); if (render) renderer.render(scene, camera);
    document.getElementById("label")!.textContent = `${hero} · ${kind} · cycle ${phase.toFixed(5)} · ${view} · actual hero rig`;
    const localZ = (name: string) => state.model.root.worldToLocal(state.model.root.getObjectByName(name)!.getWorldPosition(point)).z;
    return { rise: state.model.root.position.y,
      feet: ["l", "r"].map(side => state.model.root.getObjectByName(`foot_${side}`)!.getWorldPosition(point).toArray()),
      armFootOpposition: (localZ("hand_l") - localZ("hand_r")) * (localZ("foot_l") - localZ("foot_r")) };
  };
  const measure = () => Object.fromEntries(Object.entries(heroes).map(([name, { rig }]) => {
    const boundaries = [0, HUB_GAITS.run.contact, .5, .5 + HUB_GAITS.run.contact];
    const epsilon = 1e-6;
    const garageArmFootOpposition = Object.fromEntries((Object.keys(garageNames) as (keyof typeof garageNames)[]).map(kind => {
      let opposition = 0;
      for (let frame = 0; frame < 36; ++frame) opposition += sample(name as keyof typeof heroes, kind, .015 + frame / 36 * .19, "side", false).armFootOpposition / 36;
      return [kind, opposition];
    }));
    return [name, { scale: rig.scale, garageArmFootOpposition, runBoundarySamples: boundaries.map(phase => ({ phase,
      before: sampleHubGait(phase - epsilon, "run", rig).rise,
      after: sampleHubGait(phase + epsilon, "run", rig).rise,
      heightStep: Math.abs(sampleHubGait(phase + epsilon, "run", rig).rise! - sampleHubGait(phase - epsilon, "run", rig).rise!),
    })) }];
  }));
  Object.assign(window, { hubLocomotionAudit: { sample, measure, renderer: renderer.getContext().getParameter(renderer.getContext().RENDERER) } });
  sample(requested[0].name, "run", .3125);
} catch (error) {
  Object.assign(window, { hubLocomotionAuditError: String(error) });
  document.getElementById("label")!.textContent = String(error);
}
