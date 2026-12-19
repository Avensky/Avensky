import { AnimationMixer, Color, LoopOnce, DirectionalLight, GridHelper, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, PlaneGeometry, Scene, WebGLRenderer } from "three";
import { buildEmoteClips, type Emote } from "../src/game/characters/garageEmotes";
import { createHubSkirt } from "../src/game/hub/hubSkirt";
import { createHubCharacterEmotes, measureHubGait, measureHubVaultRig } from "../src/game/hub/hubCharacterMotion";
import { gaitCycleDistance } from "../src/game/hub/hubGait";
import { fitUprightWalk, fitVesperWalk, importMotion, readMotionFile, vesperWalkStride, walkStopSample } from "../scripts/humanoid-motion";
import { selectAuditRigs } from "../scripts/hub-audit-rigs";
import { installedVesperPants, loadAuditHero } from "./audit-hero";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = get("status"), file = get<HTMLInputElement>("file"), clip = get<HTMLSelectElement>("clip");
const gait = get<HTMLSelectElement>("gait"), view = get<HTMLSelectElement>("view");
const play = get<HTMLButtonElement>("play"), save = get<HTMLButtonElement>("save");
const seek = get<HTMLInputElement>("time"), slow = get<HTMLInputElement>("slow"), loop = get<HTMLInputElement>("loop");
const stop = get<HTMLInputElement>("stop");
const cameras: Record<string, [number, number]> = {
  Side: [7, 0], Front: [0, 6], Back: [0, -6], "Three-quarter": [4, 6],
};
const speeds = { idle: 0, walk: 1.05, brisk: 2.45, run: 5.15 };
const canvas = document.querySelector("canvas")!;
const ctx = canvas.getContext("2d")!;
file.disabled = true;

async function start() {
  const params = new URLSearchParams(location.search);
  const [hero] = selectAuditRigs(params.get("hero") ?? "Dorian");
  const outfit = get<HTMLSelectElement>("outfit");
  const trousers = hero.name === "Vesper" ? installedVesperPants() : [];
  for (const item of trousers) outfit.add(new Option(item.label, item.id));
  outfit.hidden = !trousers.length;
  outfit.disabled = true;
  const model = await loadAuditHero(hero);
  const root = model.root, rig = measureHubGait(root);
  const motions = createHubCharacterEmotes(rig, measureHubVaultRig(root));
  const baseMixer = new AnimationMixer(root);
  const skirt = createHubSkirt(root);
  async function dress(item: typeof trousers[number]) {
    const dressed = await loadAuditHero(hero, item);
    const fit = measureHubGait(dressed.root);
    return { item, model: dressed, rig: fit, mixer: new AnimationMixer(dressed.root),
      idle: createHubCharacterEmotes(fit, measureHubVaultRig(dressed.root)).find(m => m.name === "idle")! };
  }
  let pants: Awaited<ReturnType<typeof dress>> | undefined;
  const title = () => hero.name + (pants ? " · " + pants.item.label : "");
  const scene = new Scene();
  scene.background = new Color("#20333b");
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(612, 540);
  const camera = new OrthographicCamera(-1.19, 1.19, 1.05, -1.05, .05, 40);
  scene.add(root, new HemisphereLight("#e6f0ff", "#a7a18f", 2.2));
  const key = new DirectionalLight("#fff2e0", 3.2);
  key.position.set(3, 6, 5);
  const floor = new Mesh(new PlaneGeometry(30, 30), new MeshStandardMaterial({ color: "#41545a", roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  const grid = new GridHelper(20, 40, "#91abae", "#91abae");
  grid.position.y = .002;
  scene.add(key, floor, grid);
  let source: Awaited<ReturnType<typeof readMotionFile>> | undefined;
  let candidate: Emote | undefined;
  type Clip = ReturnType<typeof buildEmoteClips>[number];
  let clips: Clip[] = [], pantsClips: Clip[] = [];
  let elapsed = 0, paused = true, last = performance.now();
  const pause = (value: boolean) => { paused = value; play.textContent = value ? "Play" : "Pause"; };
  const label = (text: string, x: number, y: number, size: number, color = "#f5f7ee", align: CanvasTextAlign = "left") => {
    ctx.font = "600 " + size + "px Arial, sans-serif";
    ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(text, x, y, 576);
  };
  const repeats = () => loop.checked && !stop.checked;
  const length = (motion: Emote) => stop.checked ? walkStopSample(0, clips[0].duration).length : motion.duration;
  function render(seconds: number) {
    if (!candidate) return;
    const kind = gait.value as keyof typeof speeds;
    const speed = speeds[kind];
    const review = stop.checked ? walkStopSample(seconds, clips[0].duration) : undefined;
    const weight = review?.idleWeight ?? 0;
    const period = pants || review || kind === "idle" ? clips[0].duration : gaitCycleDistance(kind, rig) / speed;
    const angle = view.value;
    const [x, z] = cameras[angle];
    camera.position.set(x, 1.48, z);
    camera.lookAt(0, .9, 0);

    grid.position.z = -(((review?.walkingSeconds ?? seconds) * speed) % .5);
    ctx.fillStyle = "#0d1a20"; ctx.fillRect(0, 0, 1280, 720);
    label("AVENSKY     /     MOTION COMPARISON", 24, 34, 17, "#7beac6");
    label(hero.name + "    /    " + (review ? "Walk to idle" : gait.selectedOptions[0].text.split(" · ")[0]), 24, 83, 34);
    label(angle + "     •     " + (speed * (1 - weight)).toFixed(2) + " m/s     •     " + (slow.checked ? "0.5×" : "1×"), 1256, 79, 20, "#b7cccd", "right");
    // Outfit comparisons use the same camera and clock, with independently
    // fitted poses. A single-rig comparison restores bindings between takes.
    for (const i of [0, 1]) {
      const other = i === 1 ? pants : undefined;
      root.visible = !other;
      if (pants) pants.model.root.visible = Boolean(other);
      const mixer = other?.mixer ?? baseMixer;
      const motion = other ? pantsClips[0] : clips[i];
      const rest = review && (other ? pantsClips[1] : clips.at(-1));
      const action = mixer.clipAction(motion);
      action.play(); action.paused = true;
      action.time = !i && !pants ? (seconds % period) / period * motion.duration :
        loop.checked ? seconds % motion.duration : Math.min(seconds, motion.duration);
      if ((i || pants) && !loop.checked) { action.clampWhenFinished = true; action.setLoop(LoopOnce, 1); }
      const idle = rest && mixer.clipAction(rest);
      if (idle && rest) {
        action.setEffectiveWeight(1 - weight);
        idle.play(); idle.paused = true;
        idle.time = seconds % rest.duration;
        idle.setEffectiveWeight(weight);
      }
      mixer.update(0);
      if (skirt && !other) {
        root.updateMatrixWorld(true);
        skirt.update(kind === "run" ? 1 : 0);
      }
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 24 + i * 620, 104);
      action.stop(); idle?.stop();
    }
    ctx.fillStyle = "#80edd0"; ctx.fillRect(24, 645, 612, 4);
    ctx.fillStyle = "#f6be77"; ctx.fillRect(644, 645, 612, 4);
    label(pants ? "SKIRT" : review ? "BEFORE" : "CURRENT", 24, 690, 20, "#80edd0");
    label(pants ? "Shop Crew" : review ? "Imported walk" : "Avensky", 154, 690, 22);
    label(pants ? "PANTS" : review ? "AFTER" : "IMPORTED", 644, 690, 20, "#f6be77");
    const clipLabel = review ? hero.name + " · Revised walk" : candidate.name.replace(/_Loop$/i, "").replaceAll("_", " ");
    label(pants?.item.label ?? clipLabel, 780, 690, 22);
    seek.valueAsNumber = repeats() ? (seconds / candidate.duration) % 1 : Math.min(1, seconds / length(candidate));
  }
  function clear() {
    pause(true);
    skirt?.reset();
    baseMixer.stopAllAction(); baseMixer.uncacheRoot(root);
    pants?.mixer.stopAllAction(); pants?.mixer.uncacheRoot(pants.model.root);
    pantsClips = [];
    candidate = undefined; clips = []; elapsed = 0;
    play.disabled = save.disabled = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  function fit() {
    clear();
    const walk = gait.value === "walk" && loop.checked;
    stop.disabled = !walk;
    if (!walk) stop.checked = false;
    if (!source) return;
    try {
      const kind = gait.value as keyof typeof speeds;
      const original = motions.find(motion => motion.name === kind)!;
      const sourceScene = source.scene;
      const sourceClip = source.animations[clip.selectedIndex];
      const options = {
        loop: loop.checked, speed: loop.checked && speeds[kind] ? speeds[kind] : undefined,
      };
      const vesper = walk && hero.name === "Vesper";
      const fitFor = (target: typeof rig, pantsId?: string) => {
        const raw = importMotion(sourceScene, sourceClip, target, {
          ...options, maxStride: vesper ? vesperWalkStride(target) : undefined,
        });
        const fitted = walk ? fitUprightWalk(raw) : raw;
        return { raw, fitted: vesper ? fitVesperWalk(fitted, pantsId) : fitted };
      };
      const base = fitFor(rig);
      const idle = motions.find(motion => motion.name === "idle")!;
      if (pants) {
        candidate = fitFor(pants.rig, pants.item.id).fitted;
        clips = buildEmoteClips(root, stop.checked ? [base.fitted, idle] : [base.fitted]);
        pantsClips = buildEmoteClips(pants.model.root, stop.checked ? [candidate, pants.idle] : [candidate]);
        canvas.setAttribute("aria-label", "Vesper in a skirt on the left and " + pants.item.label + " on the right");
      } else {
        candidate = base.fitted;
        const before = stop.checked && vesper ? importMotion(sourceScene, sourceClip, rig, options) : base.raw;
        clips = buildEmoteClips(root, stop.checked ? [before, candidate, idle] : [original, candidate]);
        canvas.setAttribute("aria-label", stop.checked
          ? "Imported and revised walks blending into the same idle"
          : "Current animation on the left and imported candidate on the right");
      }
      play.disabled = save.disabled = false;
      status.textContent = title() + " · " + candidate.duration.toFixed(2) + " s per imported clip · Local preview only";
      pause(false); render(0);
    } catch (error) { clear(); status.textContent = String(error); }
  }
  const ready = () => title() + " ready. Choose a local GLB or FBX with an in-place humanoid walk.";
  async function changeOutfit() {
    const item = trousers.find(option => option.id === outfit.value);
    outfit.disabled = true;
    status.textContent = item ? "Fitting " + item.label + "…" : "Restoring skirt…";
    try {
      const next = item && await dress(item);
      const time = elapsed, held = paused;
      clear();
      if (pants) {
        scene.remove(pants.model.root);
        pants.model.dispose();
      }
      pants = next;
      if (pants) {
        scene.add(pants.model.root);
        params.set("pants", pants.item.id);
      } else params.delete("pants");
      history.replaceState(null, "", "?" + params);
      if (!source) status.textContent = ready();
      else {
        fit();
        if (candidate) {
          elapsed = repeats() ? time : Math.min(time, length(candidate));
          pause(held);
          render(elapsed);
        }
      }
    } catch (error) {
      outfit.value = pants?.item.id ?? "";
      status.textContent = String(error);
    } finally { outfit.disabled = false; }
  }
  outfit.onchange = changeOutfit;
  file.onchange = async () => {
    const input = file.files?.[0];
    file.value = "";
    if (!input) return;
    clear(); clip.replaceChildren(); source = undefined;
    file.disabled = clip.disabled = true;
    try {
      if (input.size > 128 * 1024 * 1024) throw new Error("Export a smaller animation file (128 MiB maximum)");
      source = await readMotionFile(await input.arrayBuffer(), input.name);
      if (!source.animations.length) throw new Error("No animations in this file");
      source.animations.forEach((motion, index) => clip.add(new Option(motion.name || "Clip " + (index + 1), String(index))));
      clip.selectedIndex = Math.max(0, source.animations.findIndex(animation => /^walk(_loop)?$/i.test(animation.name)));
      clip.disabled = false; fit();
    } catch (error) { status.textContent = String(error); }
    finally { file.disabled = false; }
  };
  gait.onchange = clip.onchange = loop.onchange = stop.onchange = fit;
  view.onchange = slow.onchange = () => render(elapsed);
  seek.oninput = () => { if (candidate) { pause(true); elapsed = seek.valueAsNumber * length(candidate); render(elapsed); } };
  play.onclick = () => {
    if (candidate && !repeats() && elapsed >= length(candidate)) elapsed = 0;
    pause(!paused);
  };
  save.onclick = () => {
    if (!candidate) return;
    const a = document.createElement("a");
    a.download = hero.name + (pants ? "-" + pants.item.id : "") + "-" + candidate.id + ".json";
    a.href = URL.createObjectURL(new Blob([JSON.stringify(candidate)], { type: "application/json" }));
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  function tick(now: number) {
    if (candidate && !paused) {
      elapsed += Math.min(.1, (now - last) / 1000) * (slow.checked ? .5 : 1);
      if (!repeats() && elapsed >= length(candidate)) { elapsed = length(candidate); pause(true); }
      render(elapsed);
    }
    last = now; requestAnimationFrame(tick);
  }
  outfit.disabled = false;
  status.textContent = ready();
  const requested = params.get("pants");
  if (requested) {
    outfit.value = requested;
    if (outfit.value) await changeOutfit();
    else {
      outfit.value = "";
      status.textContent = "Requested trousers unavailable. Choose an installed pair on Vesper.";
    }
  }
  file.disabled = false;
  Object.assign(window, { motionComparison: { frame(seconds: number) {
    if (!candidate) throw new Error(status.textContent ?? "No clip");
    pause(true); elapsed = seconds; render(seconds);
  } } });
  requestAnimationFrame(tick);
}
start().catch(error => { status.textContent = String(error); });
