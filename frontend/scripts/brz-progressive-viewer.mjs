import * as T from 'three';
import { VEHICLE_PORTRAIT } from '../src/game/preview/vehiclePortraitFrame.ts';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { brzProgressive } from './brz-progressive.mjs';
import { applyShowroomPaint } from '../src/game/preview/garageVehiclePaint.ts';
import { instanceBrzWheels, removeBrzHubEmblem } from './brz-wheel-instances.mjs';
import { applyStockRubber, hasStockRubber } from '../src/vehicles/tools/stockRubber.ts';
import { fitBrzFuelDoor } from '../src/vehicles/tools/brzFuelDoor.ts';
const $ = id => document.getElementById(id);
const data = id => {
  const bin = atob($(id).textContent);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
};
const offline = !!$('part0');
const sizes = JSON.parse($('sizes').textContent);
const names = ['Exterior', 'Hardware', 'Cabin'];
const toggle = (id, v) => $(id).setAttribute('aria-pressed', String(v));
const status = s => {
  $('busy').textContent = s;
  $('busy').hidden = !s;
};
const MB = n => (n / 1e6).toFixed(2) + ' MB';
const buttons = [...document.querySelectorAll('#steps button')];
const rail = [...document.querySelectorAll('.rail div')];
const original = Number($('originalSize').textContent);
const total = sizes.reduce((n, s) => n + s.size, 0);
sizes.forEach(({ size }, i) => {
  buttons[i].querySelector('.id').textContent = '0' + (i + 1) + ' · ' + (i ? '+' : '') + MB(size);
  rail[i].style.flexGrow = String(size);
});
$('savings').textContent = 'Sharing one detailed wheel across four corners and removing the badges saves ' +
  MB(original - total) + ' from the original ' + MB(original) + ' model. Each corner keeps its original brakes.';
const palette = [...document.querySelectorAll('[data-s]')];
$('mode').textContent = offline ? 'All three parts are stored inside this offline file. Choosing a step decodes and mounts only the parts it still needs. The totals count model bytes.' : 'Each step requests a separate file. The totals exclude the viewer, Draco decoder and page assets.';
// Browser smoke tests inspect timings and identity, never source data.
// Timings end at render submission, not GPU completion.
const stats = window.__stageStats = {
  reads: [],
  commits: [],
  visible: -1,
  rendererCount: 0
};
const started = [],
  received = [];
function setup() {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  stats.rendererCount++;
  const mount = $('view');
  mount.append(renderer.domElement);
  const scene = new T.Scene();
  const room = new RoomEnvironment();
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(room, .025, .1, 100, {
    size: 64
  }).texture;
  room.dispose();
  pm.dispose();
  scene.environmentIntensity = 1.13;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .94;
  renderer.outputColorSpace = T.SRGBColorSpace;
  const cam = new T.PerspectiveCamera(31, 1, .03, 65);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.enablePan = false;
  controls.rotateSpeed = .74;
  controls.zoomSpeed = .85;
  controls.minDistance = 1.3;
  controls.maxDistance = 15;
  controls.maxPolarAngle = Math.PI * .502;
  const shadow = document.createElement('canvas');
  shadow.width = 512;
  shadow.height = 1024;
  const c = shadow.getContext('2d');
  c.filter = 'blur(36px)';
  c.fillStyle = 'rgba(2,6,12,.86)';
  c.fillRect(76, 89, 360, 850);
  c.filter = 'blur(13px)';
  c.fillStyle = '#030810';
  for (const x of [95, 417]) for (const y of [265, 777]) {
    c.beginPath();
    c.ellipse(x, y, 40, 56, 0, 0, Math.PI * 2);
    c.fill();
  }
  const floor = new T.Mesh(new T.PlaneGeometry(2.62, 5.28), new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shadow),
    transparent: true,
    depthWrite: false
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.005;
  scene.add(floor);
  const light = (x, y, z, color, p) => {
    const l = new T.DirectionalLight(color, p);
    l.position.set(x, y, z);
    scene.add(l);
  };
  light(3, 5, 2, 0xf5faff, 2.25);
  light(-3, 2, -1, 0xabcfff, 1.8);
  light(0, 0, 5, 0xfff2e4, .72);
  const draw = () => renderer.render(scene, cam);
  const wheelCenter = new T.Vector3();
  let inspecting = false;
  const distance = () => inspecting ? Math.max(1.62, 1.55 / cam.aspect) : Math.max(5.94, 9.35 / cam.aspect);

  function resize() {
    const a = distance(),
      w = mount.clientWidth,
      h = mount.clientHeight;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.setSize(w, h, false);
    cam.position.sub(controls.target).multiplyScalar(distance() / a).add(controls.target);
    controls.update();
    draw();
  }

  function reset() {
    inspecting = false;
    toggle('wheel', false);
    controls.target.set(0, .54, 0);
    cam.position.setFromSphericalCoords(distance(),
      T.MathUtils.degToRad(90 - VEHICLE_PORTRAIT.elevationDegrees),
      -T.MathUtils.degToRad(VEHICLE_PORTRAIT.yawDegrees)).add(controls.target);
    controls.update();
    draw();
  }
  resize();
  reset();
  new ResizeObserver(resize).observe(mount);
  controls.addEventListener('change', draw);
  $('reset').onclick = reset;
  $('wheel').onclick = () => {
    if (inspecting) return reset();
    inspecting = true;
    toggle('wheel', true);
    controls.target.copy(wheelCenter);
    cam.position.set(-.79, .08, .61).setLength(distance()).add(wheelCenter);
    controls.update();
    draw();
  };
  const library = {
    'draco_decoder.wasm': data('wasm'),
    'draco_wasm_wrapper.js': data('wrapper')
  };
  const manager = new T.LoadingManager();
  const blobs = Object.fromEntries(Object.entries(library).map(([k, b]) => [k, URL.createObjectURL(new Blob([b]))]));
  manager.setURLModifier(path => blobs[path] || path);
  const decoder = new DRACOLoader(manager).setWorkerLimit(2).setDecoderPath('');
  const loader = new GLTFLoader().setDRACOLoader(decoder);
  const known = new Map(),
    batches = [[], [], []],
    logs = [];
  let body = null,
    paint = '#2263d4',
    visible = -1,
    wanted = 0,
    hood = null,
    door = null,
    passenger = null,
    busy = false,
    highest = -1,
    wheels, releaseRubber;

  function paintNow(render = true) {
    if (!body) return;
    applyShowroomPaint(body, 'brz', 'factory', paint);
    for (const btn of palette) btn.setAttribute('aria-pressed', String(btn.dataset.s === paint));
    stats.color = paint;
    if (render) draw();
  }
  for (const btn of palette) btn.onclick = () => {
    paint = btn.dataset.s;
    paintNow();
  };

  function refresh() {
    let count = 0;
    for (let i = 0; i < 3; i++) {
      batches[i].forEach(m => {
        m.visible = i <= visible && !m.userData.hidePreview;
        if (m.visible) count++;
      });
      buttons[i].setAttribute('aria-pressed', String(visible === i));
      rail[i].classList.toggle('loaded', i <= highest);
    }
    $('hood').disabled = visible < 1;
    $('door').disabled = visible < 2;
    $('badge').textContent = names[visible];
    $('bytes').textContent = MB(sizes.slice(0, highest + 1).reduce((n, s) => n + s.size, 0)) + ' of ' + MB(total) + ' loaded';
    $('reused').textContent = count + ' meshes visible · ' + known.size + ' resident';
    $('ledger').innerHTML = logs.map(t => '<div>' + t + '</div>').join('');
    stats.visible = visible;
    stats.loaded = highest;
    stats.color = paint;
    draw();
  }

  function pivot(name, xyz, re) {
    const p = new T.Group();
    p.name = name;
    p.position.fromArray(xyz);
    body.add(p);
    body.updateMatrixWorld(true);
    for (const m of known.keys()) if (re.test(m.name)) p.attach(m);
    return p;
  }

  function setStage(level) {
    visible = level;
    if (door && level < 2) {
      door.rotation.y = passenger.rotation.y = 0;
      $('door').textContent = 'Open door';
      toggle('door', false);
    }
    if (hood && level < 1) {
      hood.rotation.x = 0;
      $('hood').textContent = 'Open hood';
      toggle('hood', false);
    }
    refresh();
  }
  $('hood').onclick = () => {
    if (!hood) return;
    const open = !hood.rotation.x;
    hood.rotation.x = open ? -1.04 : 0;
    $('hood').textContent = open ? 'Close hood' : 'Open hood';
    toggle('hood', open);
    draw();
  };
  $('door').onclick = () => {
    if (!door) return;
    const open = !door.rotation.y && !passenger.rotation.y;
    const right = cam.position.x < 0;
    door.rotation.y = open && !right ? -1.05 : 0;
    passenger.rotation.y = open && right ? 1.05 : 0;
    $('door').textContent = open ? 'Close door' : 'Open door';
    toggle('door', open);
    draw();
  };

  function commit(root, i, bytes) {
    // The parser and all resources are dedicated to this one asset.
    // Fit the flap on the initial frame, before measuring retained buffers.
    if (!body) {
      body = root;
      fitBrzFuelDoor(root);
      releaseRubber = applyStockRubber(root, 'brz');
      root.updateWorldMatrix(true, true);
      const tire = root.getObjectByName('WHEEL_FR_Detail').children.find(hasStockRubber);
      if (!tire) throw Error('Missing projected BRZ rubber');
      new T.Box3().setFromObject(tire, true).getCenter(wheelCenter);
      removeBrzHubEmblem(root);
      wheels = instanceBrzWheels(root);
      stats.wheels = wheels.counts;
      $('wheel').disabled = false;
      stats.fuel = root.getObjectByName("Mesh167_body_0")?.geometry.index.count;
      scene.add(root);
    }
    if (body !== root) throw Error('Lost scene identity');
    const retained = known.size;
    for (const [m, geo] of known) if (m.geometry !== geo.geometry || m.geometry.attributes.position !== geo.position || m.geometry.attributes.position.array !== geo.array || m.material !== geo.material || m.material.map !== geo.map || !m.parent) throw Error('Replaced an existing resource');
    root.traverse(obj => {
      if (!obj.isMesh || known.has(obj)) return;
      known.set(obj, {
        geometry: obj.geometry,
        position: obj.geometry.attributes.position,
        array: obj.geometry.attributes.position.array,
        material: obj.material,
        map: obj.material.map
      });
      batches[i].push(obj);
      if (obj.isInstancedMesh && hasStockRubber(obj)) stats.instancedTires = obj.count;
      const m = obj.material,
        n = m.name;
      if (/wheel.*logo|_logo$/i.test(n) || /door_stickers/i.test(obj.name)) obj.userData.hidePreview = true;
      if (n === 'window13') {
        m.transparent = true;
        m.depthWrite = false;
        m.opacity = .11;
        m.roughness = .22;
      } else if (n === 'window') {
        m.opacity = .41;
        m.transparent = true;
        m.depthWrite = false;
        m.roughness = .14;
      }
      if (n === 'body') {
        m.roughness = .26;
        m.metalness = .35;
      }
    });
    // Inspection-only hinges. The axle and panel transforms remain on the model.
    if (i === 1) hood = pivot('Bonnet', [0, .756, .885], /^HOOD($|_VENT|_FRAME)/);
    if (i === 2) passenger = pivot('Passenger door', [-.825, .64, .693], /^(Mesh(15[0-6]|161|162)_|WINDOW_(FRONT_)?RIGHT(_TINT)?$)/);
    if (i === 2) door = pivot('Driver door', [.825, .64, .693], /^(Mesh(138|139|140|141|142|143|148|149)_|WINDOW_(FRONT_)?LEFT(_TINT)?$)/);
    paintNow(false);
    logs.push(names[i] + ' · ' + MB(bytes) + ' added · ' + batches[i].length + ' new meshes · ' + retained + ' retained');
    highest = i;
    setStage(Math.min(wanted, i));
    const bounds = new T.Box3().setFromObject(root);
    stats.commits.push({
      stage: i,
      added: batches[i].length,
      kept: retained,
      bytes,
      total: known.size,
      bounds: [...bounds.min.toArray(), ...bounds.max.toArray()],
      triangles: renderer.info.render.triangles,
      camera: cam.position.toArray(),
      readMs: received[i] - started[i],
      decodeAndSubmitMs: performance.now() - received[i],
      at: performance.now()
    });
  }

  async function read(i, signal) {
    started[i] = performance.now();
    stats.reads.push(i);
    status('Loading ' + names[i].toLowerCase() + '…');
    await new Promise(r => setTimeout(r, 0));
    signal.throwIfAborted();
    let bytes;
    if (offline) bytes = data('part' + i);else {
      const response = await fetch('./' + i + '.part', {
        signal
      });
      if (!response.ok) throw Error('Could not fetch part ' + i);
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    if (bytes.length !== sizes[i].size) throw Error('Incomplete part');
    if (crypto.subtle) {
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
      if (digest !== sizes[i].sha) throw Error('Unexpected source data');
    }
    received[i] = performance.now();
    return bytes;
  }
  const session = brzProgressive({
    loader,
    read,
    commit
  });

  async function select(n) {
    wanted = n;
    if (n <= highest) {
      setStage(n);
      return;
    }
    if (busy) return;
    busy = true;
    try {
      while (highest < wanted) await session.promote(highest + 1);
      status('');
    } catch (e) {
      status('Could not load this step. Reopen the file to retry.');
      console.error(e);
    } finally {
      busy = false;
    }
  }
  buttons.forEach((el, i) => el.onclick = () => select(i));
  window.addEventListener('pagehide', e => {
    if (!e.persisted) {
      session.cancel();
      wheels?.dispose();
      releaseRubber?.();
      decoder.dispose();
      renderer.dispose();
      Object.values(blobs).forEach(u => URL.revokeObjectURL(u));
    }
  }, {
    once: true
  });
  select(0);
}
try {
  setup();
} catch (e) {
  status('Open this file in a browser with WebGL 2 enabled.');
  console.error(e);
}
