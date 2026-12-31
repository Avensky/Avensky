#!/usr/bin/env node
/** Offline SVG drawings from authored joints. No renderer, mesh assets or browser. */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AnimationMixer, BoxGeometry, Group, LoopOnce, Mesh, MeshBasicMaterial, Quaternion, TorusGeometry, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { loadAnimationCatalog, withAnimationSourceImports } from "./audit-animation-catalog.mjs";

const outputDirectory = new URL("../public/previews/animations/", import.meta.url);
const manifestFile = new URL("../src/game/characters/animations/motionThumbnailManifest.ts", import.meta.url);
const rigFile = new URL("../tests/fixtures/villager-female-rig.json", import.meta.url);
const WIDTH = 120, HEIGHT = 160, PADDING = 12;
const THUMBNAIL_KINDS = new Set(["standing-motion", "held-pose", "makeup-motion"]);
const NUMBER = value => Number(value.toFixed(2)).toString();
const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const hash = value => createHash("sha256").update(value).digest("hex").slice(0, 12);
const jointNames = ["pelvis", "spine_02", "spine_04", "neck_01", "head", ...["l", "r"].flatMap(side => [
  "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball",
  ...["thumb", "index", "middle", "ring", "pinky"].flatMap(finger => [1, 2, 3].map(part => `${finger}_0${part}`)),
].map(name => `${name}_${side}`))];
const subtract = (a, b) => a.map((value, index) => value - b[index]);
const add = (a, b) => a.map((value, index) => value + b[index]);
const mix = (a, b, amount = .5) => a.map((value, index) => value + (b[index] - value) * amount);
const distance = (a, b) => Math.hypot(...subtract(a, b));

function capture(root, restHead) {
  root.updateMatrixWorld(true);
  const points = {};
  for (const name of jointNames) {
    const joint = root.getObjectByName(name);
    if (joint) points[name] = joint.getWorldPosition(new Vector3()).toArray();
  }
  const head = root.getObjectByName("head");
  const orientation = head.getWorldQuaternion(new Quaternion()).multiply(restHead.clone().invert());
  points.headCenter = add(points.head, new Vector3(0, .074, .006).applyQuaternion(orientation).toArray());
  points.headTop = add(points.headCenter, new Vector3(0, .11, 0).applyQuaternion(orientation).toArray());
  points.faceCenter = add(points.headCenter, new Vector3(0, -.007, .083).applyQuaternion(orientation).toArray());
  return points;
}

/** Prefer an expressive authored key. Endpoints are eligible only for held poses. */
export function candidatePhases(emote, held = false) {
  const keys = emote.keys.filter(([time]) => held || time > 0 && time < 1);
  return keys.length ? keys : emote.keys;
}

function expressionScore(points, rest, pose) {
  let score = 0;
  for (const [name, weight] of [["hand_l", 3], ["hand_r", 3], ["lowerarm_l", 1], ["lowerarm_r", 1],
    ["foot_l", 1.2], ["foot_r", 1.2], ["headCenter", 1.2], ["spine_04", .6]]) {
    score += distance(subtract(points[name], points.pelvis), subtract(rest[name], rest.pelvis)) * weight;
  }
  score += (pose.face?.reduce((sum, value) => sum + Math.abs(value), 0) ?? 0) * .02;
  score += (pose.blink ?? 0) * .01;
  return score;
}

// Face-framed cards sample the strongest facial key in actor-left/right order.
function facialStrength(pose) {
  const [left, right] = pose.lids ?? [pose.blink ?? 0, pose.blink ?? 0];
  const [smile, brow] = pose.face ?? [0, 0];
  return left + right + Math.abs(smile) + Math.abs(brow);
}

function drawFacialSvg(id, name, { phase, pose }) {
  const [left, right] = pose.lids ?? [pose.blink ?? 0, pose.blink ?? 0];
  const [smile, brow] = pose.face ?? [0, 0];
  // The actor faces the player. The actor's right eye is on the card's left.
  function eye(x, side, closure) {
    const open = 1 - closure;
    const lid = NUMBER(74 + closure * 2);
    const browY = NUMBER(65 - brow * 8);
    return `<g data-side="${side}" data-closure="${NUMBER(closure)}"><path d="M${x - 8} ${browY}q8 -4 16 -1" fill="none" stroke="#665e51" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M${x - 8} ${lid}q8 ${NUMBER(-9 * open)} 16 0q-8 ${NUMBER(7 * open)} -16 0Z" fill="#f7f3e8" stroke="#48453e" stroke-width="1.5"/>${open > .08 ? `<ellipse cx="${x}" cy="${lid}" rx="2.6" ry="${NUMBER(3.4 * open)}" fill="#4b463d"/>` : ""}</g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160" viewBox="0 0 120 160" data-motion-id="${escape(id)}" data-phase="${NUMBER(phase)}"><title>${escape(name)}</title><desc>Schematic facial expression sampled from the authored motion.</desc><rect width="120" height="160" rx="10" fill="#1b2022"/>
    <path d="M5 151q6-22 39-27l2-17h28l2 17q33 5 39 27v9H5Z" fill="#c8bca4" stroke="#15191c" stroke-width="2"/>
    <path d="M25 71q-2-43 35-44q37 1 35 44l-3 21q-8 27-32 34q-23-6-32-34Z" fill="#efe2c7" stroke="#15191c" stroke-width="2"/>
    ${eye(43, "right", right)}${eye(77, "left", left)}
    <path d="M59 80l-3 9q3 2 7 1M46 100q14 ${NUMBER(1 + smile * 13)} 28 0" fill="none" stroke="#766958" stroke-width="1.8" stroke-linecap="round"/></svg>\n`;
}

function captureProps(props) {
  const shapes = [];
  for (const prop of props.values()) {
    prop.root.updateMatrixWorld(true);
    if (!prop.root.visible || prop.root.scale.lengthSq() < .001) continue;
    prop.root.traverse(part => {
      if (!part.isMesh) return;
      for (let parent = part; parent; parent = parent.parent) if (!parent.visible) return;
      const geometry = part.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      // These are code-authored boxes/cylinders, not installed character assets.
      const corners = [];
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        corners.push(new Vector3(x, y, z).applyMatrix4(part.matrixWorld).toArray());
      }
      shapes.push({ corners, outline: part.userData.thumbnailOutline === true });
    });
  }
  return shapes;
}

function convexHull(points) {
  const sorted = points.map(point => point.slice(0, 2)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const lower = [], upper = [];
  for (const point of sorted) {
    while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
    lower.push(point);
  }
  for (const point of sorted.slice().reverse()) {
    while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
    upper.push(point);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const project = ([x, y, z]) => {
  const yaw = -.30, pitch = .065;
  const depth = x * Math.sin(yaw) + z * Math.cos(yaw);
  return [x * Math.cos(yaw) - z * Math.sin(yaw), y * Math.cos(pitch) - depth * Math.sin(pitch), depth];
};

/** Draw a schematic mannequin, not the licensed character or its garments. */
export function drawMotionSvg({ id, name, points, pose = {}, phase = 0, generic = false, props = [] }) {
  const projected = Object.fromEntries(Object.entries(points).map(([key, point]) => [key, project(point)]));
  const projectedProps = props.map(shape => ({ ...shape, corners: shape.corners.map(project) }));
  const bounds = [...Object.values(projected), ...projectedProps.flatMap(shape => shape.corners)];
  const left = Math.min(...bounds.map(point => point[0])) - .09;
  const right = Math.max(...bounds.map(point => point[0])) + .09;
  const bottom = Math.min(...bounds.map(point => point[1])) - .07;
  const top = Math.max(...bounds.map(point => point[1])) + .05;
  const scale = Math.min((WIDTH - PADDING * 2) / (right - left), (HEIGHT - PADDING * 2 - 7) / (top - bottom));
  const toScreen = point => [WIDTH / 2 + (point[0] - (left + right) / 2) * scale, HEIGHT - PADDING - 3 - (point[1] - bottom) * scale];
  const at = name => toScreen(projected[name]);
  const path = points => points.map((point, index) => `${index ? "L" : "M"}${point.map(NUMBER).join(" ")}`).join(" ");
  const shapes = [];
  for (const { corners, outline: outlineOnly } of projectedProps) {
    const outline = convexHull(corners.map(toScreen));
    if (outline.length < 3) continue;
    shapes.push({ depth: corners.reduce((sum, point) => sum + point[2], 0) / corners.length,
      svg: `<path d="${path(outline)} Z" fill="${outlineOnly ? "none" : "#b89762"}" stroke="${outlineOnly ? "#b89762" : "#29271f"}" stroke-width="${outlineOnly ? "1.2" : ".7"}" stroke-linejoin="round"/>` });
  }
  function segment(from, to, radius, shade, depth = (projected[from][2] + projected[to][2]) / 2) {
    const d = path([at(from), at(to)]), width = radius * 2 * scale;
    shapes.push({ depth, svg: `<path d="${d}" fill="none" stroke="#15191c" stroke-width="${NUMBER(width + 1.5)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${shade}" stroke-width="${NUMBER(width)}" stroke-linecap="round"/>` });
  }
  const farSide = projected.upperarm_l[2] < projected.upperarm_r[2] ? "l" : "r";
  for (const side of ["l", "r"]) {
    const shade = side === farSide ? "#b8ad98" : "#e3d7bd";
    segment(`thigh_${side}`, `calf_${side}`, .064, shade);
    segment(`calf_${side}`, `foot_${side}`, .044, shade);
    segment(`foot_${side}`, `ball_${side}`, .044, shade);
    segment(`upperarm_${side}`, `lowerarm_${side}`, .043, shade);
    segment(`lowerarm_${side}`, `hand_${side}`, .032, shade);
    if (projected[`middle_01_${side}`]) segment(`hand_${side}`, `middle_01_${side}`, .025, shade, projected[`hand_${side}`][2] + .004);
    for (const finger of ["thumb", "index", "middle", "ring", "pinky"]) {
      for (let part = 1; part < 3; part++) {
        const from = `${finger}_0${part}_${side}`, to = `${finger}_0${part + 1}_${side}`;
        if (projected[from] && projected[to]) segment(from, to, .007, shade, projected[`hand_${side}`][2] + .008);
      }
    }
  }
  // The shoulder/hip outline follows the sampled joints; the drawing adds no outfit geometry.
  const shoulders = mix(points.upperarm_l, points.upperarm_r);
  const hips = mix(points.thigh_l, points.thigh_r);
  const waist = mix(shoulders, hips, .72);
  const span = subtract(points.upperarm_l, points.upperarm_r);
  const hipSpan = subtract(points.thigh_l, points.thigh_r);
  const torso = [add(points.upperarm_l, span.map(value => value * .09)), add(shoulders, [0, .027, 0]),
    add(points.upperarm_r, span.map(value => -value * .09)), add(waist, hipSpan.map(value => -value * .48)),
    add(points.thigh_r, hipSpan.map(value => -value * .12)), add(points.thigh_l, hipSpan.map(value => value * .12)),
    add(waist, hipSpan.map(value => value * .48))].map(point => toScreen(project(point)));
  shapes.push({ depth: project(mix(shoulders, hips))[2], svg: `<path d="${path(torso)} Z" fill="#e3d7bd" stroke="#15191c" stroke-width="1.5" stroke-linejoin="round"/>` });
  const neck = toScreen(project(shoulders)), head = at("headCenter"), headTop = at("headTop");
  const headAngle = Math.atan2(headTop[0] - head[0], head[1] - headTop[1]) * 180 / Math.PI;
  const headRadius = .088 * scale, headHeight = .111 * scale;
  const smile = Math.max(-1, Math.min(1, pose.face?.[0] ?? .1));
  const blink = Math.max(0, Math.min(1, pose.blink ?? 0));
  const faceX = (at("faceCenter")[0] - head[0]) * .5;
  const eyeY = -headHeight * .03, eyeHalf = headRadius * .14;
  const face = `<g transform="translate(${NUMBER(head[0])} ${NUMBER(head[1])}) rotate(${NUMBER(headAngle)})"><ellipse rx="${NUMBER(headRadius)}" ry="${NUMBER(headHeight)}" fill="#efe2c7" stroke="#15191c" stroke-width="1.4"/>
    <g fill="none" stroke="#665e51" stroke-width=".8" stroke-linecap="round"><path d="M${NUMBER(faceX - headRadius * .46)} ${NUMBER(eyeY)}h${NUMBER(eyeHalf * 2)} M${NUMBER(faceX + headRadius * .17)} ${NUMBER(eyeY)}h${NUMBER(eyeHalf * 2)}"${blink > .5 ? "" : ' stroke-width="1.2"'}/><path d="M${NUMBER(faceX - headRadius * .29)} ${NUMBER(headHeight * .37)}q${NUMBER(headRadius * .28)} ${NUMBER(smile * headHeight * .26)} ${NUMBER(headRadius * .56)} 0"/></g></g>`;
  shapes.push({ depth: projected.headCenter[2] + .015, svg: `<path d="${path([neck, head])}" stroke="#e3d7bd" stroke-width="${NUMBER(.075 * scale)}" stroke-linecap="round"/>${face}` });
  shapes.sort((a, b) => a.depth - b.depth);
  const symbol = generic ? '<g fill="none" stroke="#be9a5d" stroke-width="1.2" opacity=".9"><path d="M89 17h14v14M103 17L91 29M17 129v14h14M17 143l12-12"/></g>' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="160" viewBox="0 0 120 160" data-motion-id="${escape(id)}" data-phase="${NUMBER(phase)}"><title>${escape(name)}</title><desc>${generic ? "Generic schematic for a contextual or unavailable thumbnail." : "Schematic posture sampled from authored animation; not a garment or rig-fit approval."}</desc><rect width="120" height="160" rx="10" fill="#1b2022"/><ellipse cx="60" cy="150" rx="27" ry="4" fill="#101516" opacity=".7"/>${shapes.map(shape => shape.svg).join("")}${symbol}</svg>\n`;
}

export async function generateThumbnailAssets() {
  const { buildAnimationCatalog, validateAnimationCatalog } = await loadAnimationCatalog();
  const catalog = buildAnimationCatalog();
  const issues = validateAnimationCatalog(catalog);
  if (issues.length) throw new Error(`Animation source audit failed: ${issues[0].code} at ${issues[0].at}`);
  // The source library is already loaded through the shared Node-24 importer.
  const [{ buildEmoteClips, driverArm, aimDriverJoint }, { createEmoteProp }, { bindFlagPoleGrip }, { createHeldBagFit }, { FLAG_DROP_PHASE }] = await withAnimationSourceImports(() => Promise.all([
    import("../src/game/characters/garageEmotes.ts"), import("../src/game/characters/emoteProps.ts"),
    import("../src/game/characters/flagPoleGrip.ts"), import("../src/game/characters/heldBagFit.ts"),
    import("../src/game/characters/starterEmotes.ts"),
  ]));
  const rig = JSON.parse(await readFile(rigFile, "utf8"));
  if (rig.meshes || rig.buffers || rig.images) throw new Error("Thumbnail fixture must contain joints only, never character assets.");
  const { scene: root } = await new GLTFLoader().parseAsync(JSON.stringify(rig), "");
  root.name = "animation-thumbnail-schematic";
  root.userData.fittedClothing = true;
  for (const side of ["l", "r"]) {
    const { shoulder, elbow, hand } = driverArm(root, side);
    const sign = Math.sign(elbow.getWorldPosition(new Vector3()).x - shoulder.getWorldPosition(new Vector3()).x);
    aimDriverJoint(shoulder, elbow, new Vector3(sign * .12, -1, -.06));
    aimDriverJoint(elbow, hand, new Vector3(sign * .035, -.96, .25));
  }
  root.updateMatrixWorld(true);
  const restHead = root.getObjectByName("head").getWorldQuaternion(new Quaternion());
  const rest = capture(root, restHead);
  const assets = new Map();
  assets.set("generic", drawMotionSvg({ id: "generic", name: "Motion schematic", points: rest, generic: true }));
  for (const record of catalog.records) {
    if (!THUMBNAIL_KINDS.has(record.kind) || !record.authored.length) continue;
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(record.id)) throw new Error(`Unsafe thumbnail ID: ${record.id}`);
    const variant = record.authored.find(item => item.context === "standing-without-bag") ?? record.authored[0];
    const emote = variant.emote;
    const props = new Map();
    let fitProp;
    if (emote.prop) {
      const prop = createEmoteProp(emote.prop);
      root.add(prop.root); props.set(emote.prop, prop);
      if (emote.prop === "flag") fitProp = bindFlagPoleGrip(root, prop);
    } else if (record.id === "bag-lift" || record.id === "bag-check") {
      // The existing DriverBag fallback's body dimensions, fitted by its existing
      // grip controller. No licensed bag mesh or guessed hand anchor is imported.
      const holder = new Group();
      const geometry = new BoxGeometry(.29, .19, .12);
      const material = new MeshBasicMaterial();
      const body = new Mesh(geometry, material);
      const handleGeometry = new TorusGeometry(.052, .009, 5, 14);
      const handle = new Mesh(handleGeometry, material);
      handle.position.y = -.067; handle.scale.y = 1.3; handle.userData.thumbnailOutline = true;
      body.position.y = -.165; holder.add(body, handle); root.add(holder);
      const fit = createHeldBagFit(root);
      fitProp = () => fit?.(holder);
      props.set("bag", { root: holder, dispose() { holder.removeFromParent(); geometry.dispose(); handleGeometry.dispose(); material.dispose(); } });
    }
    const mixer = new AnimationMixer(root);
    try {
      // A single source card represents multiple rig fits. Draw the authored
      // pose here. The catalog tests sample the fitted playback on both rigs.
      const [clip] = buildEmoteClips(root, [emote], props, "authored");
      const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      action.clampWhenFinished = true; action.paused = true;
      let selected;
      const candidates = candidatePhases(emote, record.kind === "held-pose");
      // Narrative identifiers sometimes have a more useful contact beat than
      // their widest pose. Keep that beat tied to the source's authored marker.
      const phases = record.id === "178" ? candidates.filter(([phase]) => phase === FLAG_DROP_PHASE) : candidates;
      if (!phases.length) throw new Error(`No representative authored phase for ${record.id}`);
      for (const [phase, pose] of phases) {
        action.time = phase * clip.duration;
        mixer.update(0);
        fitProp?.();
        const points = capture(root, restHead);
        const score = emote.thumbnail === "face" ? facialStrength(pose) : expressionScore(points, rest, pose);
        if (!selected || score > selected.score + 1e-7) selected = { phase, pose, points, score, props: captureProps(props) };
      }
      assets.set(record.id, emote.thumbnail === "face" ? drawFacialSvg(record.id, record.name, selected)
        : drawMotionSvg({ id: record.id, name: record.name, ...selected }));
    } finally {
      mixer.stopAllAction(); mixer.uncacheRoot(root);
      for (const prop of props.values()) prop.dispose();
    }
  }
  const sorted = [...assets].sort(([a], [b]) => a.localeCompare(b, "en"));
  const files = new Map(sorted.map(([id, svg]) => [`${id}.${hash(svg)}.svg`, svg]));
  const manifest = "// Generated by scripts/build-animation-thumbnails.mjs. Do not edit.\n"
    + "// Schematic joint drawings; no character meshes, runtime mixers, or fit certification.\n"
    + "export const MOTION_THUMBNAIL_REVISIONS: Readonly<Record<string, string>> = {\n"
    + sorted.map(([id, svg]) => `  ${JSON.stringify(id)}: ${JSON.stringify(hash(svg))},`).join("\n") + "\n};\n";
  return { files, manifest, count: assets.size, ids: sorted.map(([id]) => id) };
}

export async function buildThumbnails({ check = false } = {}) {
  const { files, manifest, count } = await generateThumbnailAssets();
  const actual = await readdir(outputDirectory).catch(error => error.code === "ENOENT" ? [] : Promise.reject(error));
  if (check) {
    const mismatches = [];
    for (const [name, contents] of files) {
      if (await readFile(new URL(name, outputDirectory), "utf8").catch(() => null) !== contents) mismatches.push(name);
    }
    for (const name of actual) if (name.endsWith(".svg") && !files.has(name)) mismatches.push(`stale:${name}`);
    if (await readFile(manifestFile, "utf8").catch(() => null) !== manifest) mismatches.push("motionThumbnailManifest.ts");
    if (mismatches.length) throw new Error(`Static animation art is stale: ${mismatches.slice(0, 5).join(", ")}. Run node scripts/build-animation-thumbnails.mjs.`);
  } else {
    await mkdir(outputDirectory, { recursive: true });
    await mkdir(new URL("../src/game/characters/animations/", import.meta.url), { recursive: true });
    for (const [name, contents] of files) await writeFile(new URL(name, outputDirectory), contents);
    for (const name of actual) if (name.endsWith(".svg") && !files.has(name)) await unlink(new URL(name, outputDirectory));
    await writeFile(manifestFile, manifest);
  }
  return { count, check };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length > 1 || args[0] && args[0] !== "--check") {
    console.error("Usage: node scripts/build-animation-thumbnails.mjs [--check]"); process.exitCode = 2;
  } else {
    const result = await buildThumbnails({ check: args[0] === "--check" });
    console.log(`${result.check ? "Verified" : "Generated"} ${result.count} static motion drawings in ${fileURLToPath(outputDirectory)}.`);
  }
}
