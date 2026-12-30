import { inspectPavement } from "./installedPavement.mjs";
// Normal signed-in staging Free Drive. Palm Avenue uses built-in guides. Full laps use a private guide.
const RELEASE = Object.freeze({
  manifest: '46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf',
  collision: '3145e473aa2fcf345a56e43b58d827225af20f08755a5c9b47ed370e3157b121',
  mapRevision: '60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87',
});
export const routeDigest = '1900067f3df9d696c752b42c91658d2c4591b77596e2c4b61825395c3df7d8bb';
const CW = {
  kind: 'clockwise', digest: routeDigest, label: 'garage-connected-clockwise', last: 46148,
  crossing: 46044, firstCrossing: 230, bridge: [15375, 17275], turn: [17758, 17826],
};
const PALM = {
  kind:'palm',digest:'eff9970237c3f3550767260801a0c3f1fe84f6211ddb5e7ca62b3e1e4f5a051e',
  label:'garage-connected-clockwise',last:9770,palm:[9455,9505],apex:9480,
};
const POINT_LOMA = {
  kind:'point-loma', label:'point-loma-forward', last:14550, firstCrossing:161, crossing:14344,
  digest:'efd19c8fbea0e07f08eab9f2cd61bd751aa341c64367cd67e85be7f7d88e5e4c',
  grid:'point-loma',
  release:{
    manifest:'d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f',
    collision:'3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c',
    mapRevision:RELEASE.mapRevision,
  },
};
const profiles = [CW,PALM,POINT_LOMA];
export const reviewedRouteDigests = Object.freeze(profiles.map(spec => spec.digest));
const mph = mps => mps * 2.2369362920544;
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const distance = (a,b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const inWindow = (index, range) => range && index >= range[0] && index <= range[1];
function check(condition, message) {
  if (!condition) throw new Error(message);
}
function extend(range, value) {
  if (!Number.isFinite(value)) return range;
  return range ? [Math.min(range[0], value), Math.max(range[1], value)] : [value, value];
}
const admissionMessages = new Set([
  'Select the regional main world and exactly one collision provider.',
  'Configure the mixed room directory and its approved manifest SHA-256 together.',
  'Invalid SHA-256 revision','Invalid candidate revision','Invalid mixed candidate regional document',
  'Native mixed frame mismatch','Candidate anchor lacks native surface support','Could not load the world.',
  'That world is unavailable.','Invalid garage departure.','This garage departure is no longer active.',
  'The connection closed.','Enter the regional world first.','Sign in to the staging tester portal first.',
  'Enter the current regional Free Drive world first.','Choose a player profile first.',
  'A valid world invite or invite code is required.','The world password is incorrect.',
  'This world is full.','This server\'s active-player limit has been reached.',
  'The active-world limit has been reached. Join an active world or wait for one to empty.',
  'The alpha active-player limit is full.','This alpha world is full or has a reconnect reservation.',
  'The requested editor/practice world slot is busy.','Join a match through its hero selection queue.',
  'Regional mixed trial supports two stock BRZ drivers.',
  'Too many requests. Wait a few seconds and try again.',
  'Saved editor map is invalid. Restore the previous revision.','Saved editor map ID does not match its environment.',
  'Only the game master can select official worlds.','Choose a listed, unlocked player world.','Unknown world.',
]);
function serverFeedback(value) {
  if(admissionMessages.has(value)) return value;
  if(typeof value==='string' && /^(Cannot read mixed candidate (manifest\.json|collision\.bin|world\.json|prefabs\.json)|Mixed candidate (manifest\.json|collision\.bin|world\.json|prefabs\.json) revision mismatch)$/.test(value)) return value;
  if(typeof value==='string' && /^The [\w -]{1,32} world slot is busy\. Join its queue\.$/.test(value))
    return 'The selected world slot is busy. Join its queue.';
  return 'The game returned an unrecognized admission reason.';
}

// Generated from the same lane as the installed overlay. Only the fixed grid
// name crosses the wire. Uploaded guides still go through loadRoute.
async function exitRoute(lane) {
  if(lane==='west' || lane==='east') {
    const { avenueDrive } = await import('./palmNorthDrive.ts');
    const {rows,junctions,sign}=avenueDrive(lane);
    const grid='palm-avenue-'+lane;
    return {rows,spec:{kind:grid,grid,exitLane:lane,junctions,sign,
      release:{...POINT_LOMA.release,exit5a:true,palmWest:true}}};
  }
  if(lane==='flyoverLeft' || lane==='flyoverRight') {
    const {flyoverDrive}=await import('./palmNorthDrive.ts');
    const {rows,signal}=flyoverDrive(lane);
    const grid=lane==='flyoverLeft'?'palm-flyover-left':'palm-flyover-right';
    return {rows,spec:{kind:grid,grid,exitLane:lane,merge:signal,
      release:{...POINT_LOMA.release,exit5a:true,palmNorth:true}}};
  }
  if(lane==='left' || lane==='outsideLeft' || lane==='straight') {
    const { northDrive } = await import('./palmNorthDrive.ts');
    const {rows,signal} = northDrive(lane);
    // The outer left turn uses the through lane's fixed departure.
    const grid=lane==='left'?'palm-north-left':'palm-north-straight';
    const kind=lane==='outsideLeft'?'palm-north-outside-left':grid;
    return {rows,spec:{kind,grid,exitLane:lane,signal,
      release:{...POINT_LOMA.release,exit5a:true,palmNorth:true}}};
  }
  check(lane==='inside' || lane==='outside', 'Choose an Exit 5A lane.');
  const { palmLane } = await import('../../world/palmFreeDrive.ts');
  const points=palmLane(lane);
  const last=points.length-1, station=[0];
  check(last>100 && points.every(p=>p.length===3 && p.every(Number.isFinite)), 'Invalid Exit 5A path.');
  for(let i=1;i<=last;i++) {
    const step=distance(points[i-1],points[i]);
    check(step>0 && step<1, 'Discontinuous Exit 5A path.');
    station.push(station[i-1]+step);
  }
  // Identify the sharpest right turn without a second copy of the alignment.
  // A positive signed bend goes from south (+Z) to west (-X).
  let apex=0, bend=0;
  for(let i=8;i<=last-8;i++) {
    const a=points[i-8], b=points[i], c=points[i+8];
    const x=b[0]-a[0], z=b[2]-a[2], u=c[0]-b[0], v=c[2]-b[2];
    const angle=Math.atan2(x*v-z*u,x*u+z*v);
    if(angle>bend) { bend=angle; apex=i; }
  }
  check(bend>.15 && apex>60 && last-apex>60, 'Missing Exit 5A turn or runout.');
  const start=apex-50, end=apex+50;
  const rows=points.map((p,i)=>{
    const s=station[i], toTurn=Math.max(0,station[start]-s,s-station[end]);
    const toStop=Math.max(0,station[last]-s-4);
    // 9 m/s cruise, 4.5 m/s through the bend. Begin braking before
    // the bend and again before the final four metres of runout.
    return [p,null,Math.min(9,Math.sqrt(4.5**2+3*toTurn),Math.max(2,Math.sqrt(3*toStop)))];
  });
  const grid='exit-5a-'+lane;
  return {rows,spec:{kind:grid,grid,exitLane:lane,bend:[start,end],release:{...POINT_LOMA.release,exit5a:true}}};
}

async function loadRoute(bytes) {
  check(bytes && bytes.byteLength > 0 && bytes.byteLength <= 16000000, 'Choose the reviewed private route guide.');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const digest = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
  const spec = profiles.find(spec => spec.digest === digest);
  check(spec, 'Choose a reviewed Point Loma, IB or Palm guide.');
  const [label, ,rows] = JSON.parse(new TextDecoder().decode(bytes));
  check(label === spec.label && rows.length === spec.last + 1, 'Unexpected verified guide layout.');
  return {rows,spec};
}

function connection(signal) {
  check(location.origin === 'https://staging.avensky.com', 'This drive requires the private staging game.');
  const ws = new WebSocket('wss://staging.avensky.com/ws/');
  const latest = new Map(), waiting = new Set(), subscribers = new Set();
  let failed = '', requestNumber = 0;
  function finish(message) {
    failed = message;
    for (const listener of [...waiting]) listener.end(new Error(message));
  }
  const onAbort = () => finish('Drive stopped by the tester.');
  signal?.addEventListener('abort', onAbort);
  ws.addEventListener('error', () => finish('The signed-in staging game connection failed.'));
  ws.addEventListener('close', event => {
    const notices={
      4001:'Your staging account was signed in on another device.',
      4002:'This staging tester session is open in another game tab.',
      4003:'Your staging session ended. Sign in again.',
    };
    finish(notices[event.code] || 'Staging game disconnected. This run has ended.');
  });
  ws.addEventListener('message', event => {
    if (typeof event.data !== 'string') return;
    let packet;
    try { packet = JSON.parse(event.data); } catch { return; }
    latest.set(packet.type, packet);
    for (const visit of subscribers) visit(packet);
    for (const listener of [...waiting]) if (listener.accept(packet)) listener.end(null,packet);
  });
  function next(accept, timeout=15000) {
    const result = new Promise((resolve, reject) => {
      if (failed || signal?.aborted) { reject(new Error(failed || 'Drive stopped by the tester.')); return; }
      const timer = setTimeout(() => listener.end(new Error('Timed out waiting for the staging game.')), timeout);
      const listener = {accept,end(error,packet) {
        clearTimeout(timer); waiting.delete(listener);
        if (error) reject(error); else resolve(packet);
      }};
      waiting.add(listener);
    });
    // A disconnect between creating a waiter and sending a command can reject both.
    result.catch(() => {});
    return result;
  }
  function send(packet) {
    check(ws.readyState === WebSocket.OPEN, 'The staging game connection is closed.');
    ws.send(JSON.stringify(packet));
  }
  async function request(action, fields) {
    const request_id = 'loop-' + ++requestNumber;
    const response = next(p => p.type === 'social_result' && p.request_id === request_id, action==='world_join'?30000:15000);
    send({type:'social_request',action,request_id,...fields});
    const packet = await response;
    check(packet.ok, 'Staging declined '+ action + '. ' + serverFeedback(packet.message));
    return packet.data;
  }
  return {latest, next, send, request, subscribers,
    self: () => latest.get('welcome')?.player_id,
    vehicle: () => latest.get('snapshot')?.data?.entities?.find(e=>e.id === latest.get('welcome')?.player_id),
    close() {
      signal?.removeEventListener('abort', onAbort);
      finish('Drive ended.'); subscribers.clear();
      if (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN) ws.close();
    }};
}

// The reviewed race rooms originally ran at 20 m/s. The current server
// reports vehicle_setup::BRZ.max_speed. Keep the 3 m/s trial out of lap QA.
const approvedLimits = [20, 62];
async function verify(driver, world, release=RELEASE, expectedLimit, onReceipt) {
  const receipt = await driver.request('regional_installation_get',{world_id:world});
  const verified=verifyReceipt(receipt,world,release,expectedLimit);
  onReceipt?.(receipt);
  return verified;
}
function verifyReceipt(receipt, world, release, expectedLimit) {
  check(receipt.world_id === world && receipt.main_world_id === world &&
    receipt.map_revision === release.mapRevision && receipt.native?.source === 'regional_mixed' &&
    receipt.native.manifest_sha256 === release.manifest && receipt.native.collision_sha256 === release.collision &&
    approvedLimits.includes(receipt.native.speed_limit_mps) && receipt.native.halted === false &&
    (expectedLimit === undefined || expectedLimit === receipt.native.speed_limit_mps),
    'Staging did not report the reviewed native room, collision and map revision.');
  check(!release.exit5a || receipt.native.exit_5a===true,
    'Exit 5A is not active in this staging room. Check the native road installation.');
  check(!(release.palmNorth || release.palmWest) || (receipt.native.palm_crossing===1 && receipt.native.palm_avenue===2 &&
    receipt.native.palm_north===1 && receipt.native.palm_streets===1), 'The I-5 North junction is not active in this staging room.');
  check(!release.palmWest || receipt.native.palm_west===1,
    'The Palm Avenue route to the beach fork is not active in this staging room.');
  return {...release, worldId:world, speedLimitMps:receipt.native.speed_limit_mps};
}

async function depart(driver,report,spec,onReceipt) {
  const state = (driver.latest.get('social_state') || await driver.next(p=>p.type==='social_state')).data;
  check(state.profile?.active_character_id, 'Select the existing tester character in the Garage first.');
  const world = state.regional_world_id;
  check(Number.isSafeInteger(world), 'Saved regional Free Drive world is unavailable.');
  const worldId=value=>Number.isSafeInteger(value)?value:null;
  report.departure={regionalWorldId:world,mainWorldId:worldId(state.main_world_id),garageWorldId:worldId(state.garage_world_id),
    currentWorldId:worldId(state.current_world_id),selectedCharacter:true};
  if(spec.grid) {
    const details=worldInspection(state);
    check(details.mainWorldId===world && details.map==='binational_practice' && details.listed &&
      details.locked===false && details.mode===null,'The grid requires the active regional Free Drive room.');
  }
  const ticket = crypto.randomUUID();
  const joined = await driver.request('world_join',{world_id:world,garage_departure:ticket});
  check(joined.world_id===world && joined.map==='binational_practice','Unexpected Free Drive destination.');
  const ownsDeparture=joined.garage_departure===ticket;
  let entered=false;
  try {
    check(!spec.grid || ownsDeparture, 'The grid requires a fresh Garage departure.');
    const initial=await verify(driver,world,spec.release);
    const spawn = driver.next(p=>p.type==='spawn_ready' || p.type==='spawn_error');
    driver.send({type:'spawn_request',map:joined.map,vehicle:'brz',mode:'sandbox',...(spec.grid?{staging_grid:spec.grid}:{}),...(ownsDeparture?{garage_departure:ticket}:{})});
    const result=await spawn;
    check(result.type==='spawn_ready' && result.vehicle==='brz',spec.grid?'The staging grid did not accept the BRZ. Check for an occupied start or a changed release.':'The normal Garage BRZ spawn failed. '+serverFeedback(result.message));
    if(spec.grid) {
      check(result.newly_spawned===true,'The staging grid requires a new BRZ.');
      // Hold the vehicle while the server confirms the release and departure.
      driver.send({type:'input',seq:1,dt:1/30,throttle:0,brake:1,steer:0,handbrake:1,vehicleMask:1,playerMask:0,debug_mask:2});
    }
    await driver.next(p=>p.type==='snapshot' && driver.vehicle()?.wheels?.length===4 &&
      driver.vehicle().wheels.every(w=>w.grounded));
    const identity=await verify(driver,world,spec.release,initial.speedLimitMps,onReceipt);
    entered=true;
    return identity;
  } finally {
    if(ownsDeparture) await driver.request('garage_departure_finish',{world_id:world,garage_departure:ticket,entered});
  }
}

function chassisAxes([x,y,z,w]) {
  return {
    right:[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
    forward:[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)],
  };
}

// Classify centers in the body's coordinates. The full wheel snapshot swaps FL/FR labels in this build.
function wheelCorners(wheels, position, rotation, centerKey) {
  if (wheels?.length!==4 || !position || !rotation ||
      wheels.some(wheel => !Array.isArray(wheel?.[centerKey]))) return null;
  const {right,forward}=chassisAxes(rotation);
  const project=(p,a)=>a.reduce((sum,axis,i)=>sum+(p[i]-position[i])*axis,0);
  const sorted=wheels.map(wheel=>({wheel, x:project(wheel[centerKey],right),z:project(wheel[centerKey],forward)}))
    .sort((a,b)=>b.z-a.z);
  const [fl,fr]=sorted.slice(0,2).sort((a,b)=>a.x-b.x);
  const [rl,rr]=sorted.slice(2,4).sort((a,b)=>a.x-b.x);
  if (!(sorted[1].z-sorted[2].z>=1 && fr.x-fl.x>.8 && rr.x-rl.x>.8)) return null;
  return {FL:fl.wheel,FR:fr.wheel,RL:rl.wheel,RR:rr.wheel};
}
export const physicalLeftFront = (wheels, position, rotation, centerKey) =>
  wheelCorners(wheels,position,rotation,centerKey)?.FL ?? null;

function makeWheelStats() {
  return {samples:0,airborneSamples:0,debugSamples:0,debugAirborneSamples:0,lowLoadSamples:0,
    speedMph:null,compressionMm:null,normalForceN:null,compressionRatio:null,
    longestDebugGapTicks:0,firstTick:null,lastTick:null,lastDebugTick:null,snapshotWheelId:null,debugWheelId:null};
}
function palmStats() {
  return {status:'approaching',wheels:Object.fromEntries(['FL','FR','RL','RR'].map(key=>[key,makeWheelStats()])),
    minGrounded:4,allWheelAirborneSamples:0,frames:0,elevationM:null,peakElevation:null,compressionMm:null,normalForceN:null,
    crestSample:null,crestWheelForces:null,debugContactLost:false};
}
function reviewPalm(palm, issues) {
  const { crestSample, crestWheelForces } = palm;
  const stats = Object.values(palm.wheels);
  const complete = Number.isSafeInteger(crestSample?.tick) && crestWheelForces?.tick === crestSample.tick &&
    stats.every(w => w.samples === palm.frames && w.debugSamples > 0);
  const lostContact = palm.minGrounded < 4 || palm.debugContactLost;
  const unloaded = stats.some(w => w.normalForceN && w.normalForceN[0] <= 0) ||
    (complete && Object.values(crestWheelForces.wheels).some(w => w.normalForceN <= 0));
  if (!complete) issues.push('Missing matching four-wheel suspension data at the Palm crest tick.');
  if (lostContact) issues.push('At least one tire lost contact in the Palm crest window.');
  if (unloaded) issues.push('At least one tire had zero or negative load in the Palm crest window.');
  palm.status = lostContact || unloaded ? 'failed' : complete ? 'passed' : 'unverified';
}
function wheelFrame(stats,tick,speed,wheel) {
  if (!wheel) return;
  stats.firstTick ??= tick; stats.lastTick=tick; stats.samples++;
  stats.snapshotWheelId=wheel.id;
  if (!wheel.grounded) stats.airborneSamples++;
  stats.speedMph=extend(stats.speedMph,mph(speed));
}
function wheelDebug(stats,tick,wheel) {
  if (!wheel || !Number.isFinite(wheel.compression)||!Number.isFinite(wheel.normal_force) || stats.lastDebugTick===tick) return;
  stats.debugSamples++; stats.debugWheelId=wheel.id;
  stats.normalForceN=extend(stats.normalForceN,wheel.normal_force);
  stats.compressionMm=extend(stats.compressionMm,wheel.compression*1000);
  stats.compressionRatio=extend(stats.compressionRatio,wheel.compression_ratio);
  if (wheel.normal_force<50) stats.lowLoadSamples++;
  if (!wheel.grounded) stats.debugAirborneSamples++;
  if(stats.lastDebugTick!==null) stats.longestDebugGapTicks=Math.max(stats.longestDebugGapTicks,tick-stats.lastDebugTick);
  stats.firstDebugTick??=tick;
  stats.lastDebugTick=tick;
}
function sampleBrakes(stats, speed, controls, meters, tick) {
  stats.samples++;
  stats.speedMph=extend(stats.speedMph,mph(speed));
  if(!controls) return;
  stats.acknowledgedInputSamples++;
  stats.peakServiceBrake=Math.max(stats.peakServiceBrake,controls.brake);
  stats.peakHandbrake=Math.max(stats.peakHandbrake,controls.handbrake);
  if (controls.brake >= .05 && !stats.onset) stats.onset={tick,distanceM:meters,speedMph:mph(speed)};
  if (stats.onset && (!stats.slowest || mph(speed)<stats.slowest.speedMph)) {
    stats.slowest={tick,distanceM:meters,speedMph:mph(speed)};
    stats.brakingDistanceM=meters-stats.onset.distanceM;
  }
}

const yaw = q=>Math.atan2(2*(q[0]*q[2]+q[3]*q[1]),1-2*(q[0]*q[0]+q[1]*q[1]));
let busy=false;
let inspectedSelection=null;
function worldInspection(state) {
  const id=value=>Number.isSafeInteger(value)&&value>0?value:null;
  const target=id(state.regional_world_id);
  const world=state.worlds?.find(w=>w.id===target);
  const career=state.profile?.active_character_id;
  const name=state.profile?.characters?.find(c=>c.id===career)?.name || state.profile?.name;
  const gameMaster=state.permissions?.game_master===true;
  return {
    regionalWorldId:target, mainWorldId:id(state.main_world_id), garageWorldId:id(state.garage_world_id),
    currentWorldId:id(state.current_world_id),activeCharacterName:career&&typeof name==='string'?name:null,
    gameMaster, worldName:typeof world?.name==='string'?world.name:null,
    listed:typeof world?.listed==='boolean'?world.listed:null, locked:typeof world?.locked==='boolean'?world.locked:null,
    map:typeof world?.map==='string'?world.map:null, mode:typeof world?.mode==='string'?world.mode:null,
    eligible:!!(gameMaster && target && typeof state.profile?.id==='string' && typeof career==='string' && career &&
      state.main_world_id===null && world?.owner_id===null && world.name==='San Diego–Baja' &&
      world.map==='binational_practice' && world.mode===null && world.listed===true && world.locked===false),
    selected:false,
  };
}

// Only an admitted client can request the installed collision overview.
// A temporary admission is released before optional visual downloads.
async function inspectRoads(driver, first, summary, signal, onView) {
  const world = summary.regionalWorldId;
  check(world && world === summary.mainWorldId && summary.map === "binational_practice" &&
    summary.listed && summary.locked === false && summary.mode === null &&
    first.profile?.id && first.profile.active_character_id, "Select the active regional Free Drive room and character first.");
  const ticket = crypto.randomUUID();
  let receipt, identity, temporary = false;
  try {
    check(summary.currentWorldId === null || summary.currentWorldId === world,
      "Return to the Garage before checking pavement from another world.");
    if (summary.currentWorldId === null) {
      const joined = await driver.request("world_join",{world_id:world,garage_departure:ticket});
      temporary = joined?.garage_departure === ticket && joined.world_id === world;
      check(joined?.world_id === world && joined.map === summary.map, "Unexpected Free Drive destination.");
    }
    receipt = await driver.request("regional_installation_get",{world_id:world,...(onView?{}:{road_overview:true})});
    check(receipt?.map === summary.map && receipt.profile_id === first.profile.id,
      "The signed-in room changed. Check the room again.");
    const release = receipt.native?.manifest_sha256 === RELEASE.manifest ? RELEASE : POINT_LOMA.release;
    identity = verifyReceipt(receipt,world,release);
  } finally {
    if (temporary) {
      const finished=await driver.request("garage_departure_finish",{world_id:world,garage_departure:ticket,entered:false});
      check(finished?.released===true,"Unable to confirm that the temporary road check ended.");
    }
  }
  if (onView) {
    signal?.throwIfAborted();
    check(receipt.native?.palm_crossing===1 && receipt.native.exit_5a===true,"The installed world does not have the Palm crossing yet.");
    onView(receipt);
    return summary;
  }
  const pavement = inspectPavement(receipt.road_overview);
  try {
    pavement.widths = await (await import("./measureBayCuts.ts")).measureBayCuts(receipt,signal);
  } catch {
    pavement.widths = ["Road width samples unavailable."];
  }
  signal?.throwIfAborted();
  return {...summary,pavement:{...pavement,identity}};
}

// Read exclusively by default. The optional selection is limited to the same signed
// operator, career and unassigned regional entry just reviewed in this tab.
export async function inspectStagingWorld({signal,expectedWorldId,checkPavement=false,onView}={}) {
  check(!busy,'A staging game operation is already running.');
  check(!signal?.aborted,'Staging inspection stopped.');
  busy=true;
  let driver;
  const previous=inspectedSelection;
  inspectedSelection=null;
  try {
    driver=connection(signal);
    const first=(driver.latest.get('social_state') || await driver.next(p=>p.type==='social_state')).data;
    const summary=worldInspection(first);
    if(checkPavement || onView) {
      check(expectedWorldId===undefined,"Check the installed road separately from main world selection.");
      return await inspectRoads(driver,first,summary,signal,onView);
    }
    if(expectedWorldId===undefined) {
      if(summary.eligible) inspectedSelection={world:summary.regionalWorldId,account:first.profile.id,career:first.profile.active_character_id};
      return summary;
    }
    check(summary.eligible && expectedWorldId===summary.regionalWorldId && previous?.world===expectedWorldId &&
      previous.account===first.profile.id && previous.career===first.profile.active_character_id,
      'Staging selection or permission changed. Inspect the saved regional world again.');
    const applied=await driver.request('world_set_main',{world_id:expectedWorldId,enabled:true});
    check(applied?.world_id===expectedWorldId,'The server could not confirm the regional world selection.');
    const matches=p=>p?.type==='social_state' && p.data?.main_world_id===expectedWorldId &&
      p.data?.regional_world_id===expectedWorldId && p.data?.profile?.id===previous.account &&
      p.data?.profile?.active_character_id===previous.career;
    const latest=driver.latest.get('social_state');
    const confirmed=matches(latest)?latest:await driver.next(matches);
    return {...worldInspection(confirmed.data),selected:true};
  } finally {
    driver?.close();
    busy=false;
  }
}
export async function runStagingLap({routeBytes, exitLane, onReceipt, onFrame, onProgress=()=>{}, onCheckpoint=()=>{}, onJournal=()=>{}, signal}={}) {
  check(!busy,'A staging lap is already running.');
  busy=true;
  const report={version:1,source:'hosted-staging',status:'preparing',phase:'Checking private route',startedAt:new Date().toISOString(),
    distanceM:0,lapDistanceM:0,elapsedSeconds:0,speedMph:0,samples:0,issues:[],
    checkpoints:{palm:{status:'outside_clockwise_route',reason:'The northbound Palm on-ramp requires its own drive.'},
      bridge:makeWheelStats(),turn:{samples:0,acknowledgedInputSamples:0,peakServiceBrake:0,peakHandbrake:0,
        speedMph:null,onset:null,slowest:null,brakingDistanceM:null}},
    crossings:[],identity:null};
  let driver, seq=0, started=false;
  const controlsBySequence=new Map();
  const publish=()=>onProgress(structuredClone(report));
  const journal=()=>onJournal(structuredClone(report));
  function input(throttle,brake,steer,handbrake) {
    driver.send({type:'input',seq:++seq,dt:1/30,throttle,brake,steer,handbrake,vehicleMask:1,playerMask:0,debug_mask:2});
    controlsBySequence.set(seq,{brake,handbrake,sentTick:driver.latest.get('snapshot')?.data.tick});
    if(controlsBySequence.size>180) controlsBySequence.delete(controlsBySequence.keys().next().value);
  }
  const stop=()=>{if (started && driver) try{input(0,1,0,1);}catch{}};
  try {
    check(exitLane===undefined || routeBytes===undefined, 'Choose a grid or a private guide separately.');
    const {rows,spec}=exitLane===undefined ? await loadRoute(routeBytes) : await exitRoute(exitLane);
    check(!signal?.aborted,'Drive stopped by the tester.');
    if(spec.digest) report.routeSHA256=spec.digest;
    const flyover=!!spec.merge;
    const north=spec.release?.palmNorth===true;
    const avenue=spec.release?.palmWest===true;
    const destination=spec.exitLane==='west'?'the beach and Silver Strand fork':'I-5';
    const straight=north && spec.exitLane==='straight';
    const exit=spec.exitLane ? {
      lane:spec.exitLane,frames:0,minGrounded:4,maxLaneErrorM:0,maxSampleGapTicks:0,acknowledged:0,
      ...(avenue?{junctions:[],junctionCount:spec.junctions.length}:
        flyover?{returnFrames:0,mainlineFrames:0,runoutFrames:0}:
        north?{signalFrames:0,outboundFrames:0}:{bendFrames:0,westboundFrames:0}),
      peakMph:0,travelM:0,lengthM:0,
      wheels:Object.fromEntries(['FL','FR','RL','RR'].map(key=>[key,makeWheelStats()])),
    } : null;
    if(avenue) report.checkpoints.palmAvenue=exit;
    else if(flyover) report.checkpoints.palmFlyover=exit;
    else if(north) report.checkpoints.palmNorth=exit;
    else if(exit) report.checkpoints.exit5a=exit;
    report.routeKind=spec.kind; report.phase='Joining Garage Free Drive'; publish();
    if(spec.palm) report.checkpoints.palm=palmStats();
    driver=connection(signal);
    const circuit=spec===POINT_LOMA;
    const lap=circuit ? {
      wheels:Object.fromEntries(['FL','FR','RL','RR'].map(key=>[key,makeWheelStats()])),
      frames:0,minGrounded:4,peakMph:0,maxLaneErrorM:0,maxSampleGapTicks:0,lapSeconds:null,
      underpasses:{Voltaire:0,Famosa:0},acknowledged:0,maxInputDelayTicks:0,
    } : null;
    if(lap) report.checkpoints.pointLoma=lap;
    report.identity=await depart(driver,report,spec,exit ? onReceipt : undefined);
    const car=driver.vehicle(), start=car.position;
    const spawnOffset=distance(start,rows[0][0]);
    if(spec.grid) report.gridStartOffsetM=spawnOffset;
    else report.garageStartOffsetM=spawnOffset;
    check(car.vehicle_id==='brz' && spawnOffset<(exit?1.5:2.5),
      avenue?'The BRZ did not start on the selected Palm Avenue lane.':
      flyover?'The BRZ did not start on the selected flyover lane.':
      north?'The BRZ did not start on the I-5 North exit.':exit?'The BRZ did not start on the selected Exit 5A lane.':circuit?'The server did not place the BRZ on the Point Loma grid.':'The selected character’s normal Garage driveway is '+spawnOffset.toFixed(1)+' m from this guide. A continuous feeder from this driveway is needed.');
    const lead=rows.find(row=>distance(row[0],rows[0][0])>4);
    check(Math.cos(Math.atan2(lead[0][0]-start[0],lead[0][2]-start[2])-yaw(car.rotation))>.65,
      'The BRZ is facing away from the guide.');
    seq=Math.max(spec.grid?1:0,car.last_input_seq || 0);
    started=true;
    globalThis.addEventListener?.('pagehide',stop);
    report.status='driving'; report.phase=avenue?'Palm Avenue grid':flyover?'I-5 North flyover approach':north?'I-5 North grid':exit?'Exit 5A grid':circuit?'Point Loma grid':'Garage approach'; publish(); journal();
    const length=[0];
    for(let j=1;j<rows.length;j++) length.push(length[j-1]+distance(rows[j][0],rows[j-1][0]));
    if(exit) exit.lengthM=length.at(-1);
    const poseByTick=new Map(), debugByTick=new Map();
    const readDebug=packet=>{
      if(packet.type!=='debug' || packet.world_id!==report.identity.worldId || !Array.isArray(packet.data?.wheels)) return;
      const pose=poseByTick.get(packet.tick);
      if(!pose) {
        debugByTick.set(packet.tick,packet);
        if(debugByTick.size>30) debugByTick.delete(debugByTick.keys().next().value);
        return;
      }
      const player=driver.self();
      if(player==null) return;
      const own=packet.data.wheels.filter(w=>w?.player_id===player);
      if(pose.palm && own.some(w=>w.grounded===false)) report.checkpoints.palm.debugContactLost=true;
      const corners=wheelCorners(own,pose.position,pose.rotation,'center');
      if(corners) for(const [key,stats] of Object.entries(pose.stats)) {
        const wheel=corners[key];
        wheelDebug(stats,packet.tick,wheel);
        if(pose.palm){
          const palm=report.checkpoints.palm;
          if(Number.isFinite(wheel.compression)) palm.compressionMm=extend(palm.compressionMm,wheel.compression*1000);
          palm.normalForceN=extend(palm.normalForceN,wheel.normal_force);
        }
      }
      // The nearest chassis snapshot owns the measurement. A nearby debug
      // packet cannot stand in for missing telemetry at that tick.
      if(corners && pose.palm && packet.tick===report.checkpoints.palm.crestSample?.tick &&
          Object.values(corners).every(w => typeof w.grounded==='boolean' &&
            Number.isFinite(w.normal_force) && Number.isFinite(w.compression) && Number.isFinite(w.compression*1000))) {
        report.checkpoints.palm.crestWheelForces={tick:packet.tick,apexOffsetM:pose.apexOffsetM,
          wheels:Object.fromEntries(Object.entries(corners).map(([corner,w])=>[corner,
            {grounded:w.grounded,normalForceN:w.normal_force,compressionMm:w.compression*1000}]))};
      }
    };
    driver.subscribers.add(readDebug);
    let gate, signed;
    if(spec.crossing!==undefined) {
      gate=rows[spec.crossing][0];
      const nextGate=rows[spec.crossing+1][0];
      const dx=nextGate[0]-gate[0], dz=nextGate[2]-gate[2], gateSize=Math.hypot(dx,dz);
      signed=p=>((p[0]-gate[0])*dx+(p[2]-gate[2])*dz)/gateSize;
    }
    let previous=start, index=0, tick=driver.latest.get('snapshot').data.tick, initialTick=tick;
    let progressTick=tick,progressAt=0,restTick=null,lastPulse=-Infinity,lastJournal=-Infinity;
    let phase=report.phase;
    while(true) {
      check(!signal?.aborted,'Drive stopped by the tester.');
      const frame=driver.latest.get('snapshot');
      check(frame.world_id===report.identity.worldId,'The active game world changed.');
      const current=driver.vehicle(), p=current?.position;
      check(current?.vehicle_id==='brz' && current.wheels?.length===4,'The BRZ snapshot disappeared.');
      const frameTick=frame.data.tick, dt=frameTick-tick, traveled=distance(previous,p);
      check(dt>=0 && dt<60 && traveled<=dt/60*(report.identity.speedLimitMps+2)+.15,'Discontinuous hosted vehicle snapshots.');
      const speed=Math.abs(current.speed);
      const before=report.distanceM;
      report.distanceM+=traveled; report.samples++; report.elapsedSeconds=(frameTick-initialTick)/60; report.speedMph=mph(speed);
      let best=Infinity,candidate=index;
      for(let j=Math.max(0,index-3);j<=Math.min(index+32,rows.length-1);j++){
        const error=distance(p,rows[j][0]);if(error<best){best=error;candidate=j;}
      }
      index=Math.max(index,candidate);
      if(exit) {
        onFrame?.(current);
        exit.frames++;
        exit.travelM=length[index];
        exit.minGrounded=Math.min(exit.minGrounded,current.wheels.filter(w=>w.grounded===true).length);
        exit.peakMph=Math.max(exit.peakMph,mph(speed));
        exit.maxLaneErrorM=Math.max(exit.maxLaneErrorM,best);
        exit.maxSampleGapTicks=Math.max(exit.maxSampleGapTicks,dt);
        if(controlsBySequence.has(current.last_input_seq)) exit.acknowledged++;
        if(avenue) {
          check(Math.sin(yaw(current.rotation))*spec.sign>.65,'Wrong direction on Palm Avenue.');
          const next=spec.junctions[exit.junctions.length];
          if(next && Math.abs(p[0]-next.x)<=6) exit.junctions.push(next.name);
        } else if(flyover) {
          // Require actual northbound travel in both tapers and in the
          // runout beyond them, even when the two routes share a start.
          if(index>=spec.merge[0] && -Math.cos(yaw(current.rotation))>.65 && speed>1) {
            if(index>spec.merge[1]) exit.runoutFrames++;
            else if(p[2]>14300) exit.returnFrames++;
            else exit.mainlineFrames++;
          }
        } else if(north) {
          if(inWindow(index,spec.signal)) exit.signalFrames++;
          const heading=yaw(current.rotation);
          if(index>spec.signal[1] && (straight?-Math.cos(heading):-Math.sin(heading))>.65) exit.outboundFrames++;
        } else {
          if(inWindow(index,spec.bend)) exit.bendFrames++;
          if(index>spec.bend[1]) exit.westboundFrames++;
        }
        check(Math.abs(p[1]-rows[index][0][1])<2.5,avenue?'The BRZ left the expected road level on Palm Avenue.':
          north?'The BRZ left the expected road level at the I-5 North junction.':'The BRZ left the expected road level at Exit 5A.');
      }
      check(best<=(exit?1.65:3),'The BRZ left the recorded lane.');
      if (length[index]-progressAt>.18) {progressAt=length[index];progressTick=frameTick;}
      const nearGate=Math.abs(index-spec.firstCrossing)<12 || Math.abs(index-spec.crossing)<12;
      if (gate && nearGate) {
        const sideA=signed(previous),sideB=signed(p);
        if(sideA<0 && sideB>=0 && distance(p,gate)<3) {
          const f=-sideA/(sideB-sideA);
          report.crossings.push({tick:tick+f*dt,distanceM:before+f*traveled});
        }
      }
      if (report.crossings.length) report.lapDistanceM=(report.crossings[1]?.distanceM??report.distanceM)-report.crossings[0].distanceM;
      const bridge=inWindow(index,spec.bridge), turn=inWindow(index,spec.turn), palm=inWindow(index,spec.palm);
      const timed=lap && report.crossings.length===1;
      const pass=timed && (Math.abs(index-1289)<=32?'Voltaire':Math.abs(index-1858)<=32?'Famosa':null);
      if(timed){
        const grounded=current.wheels.filter(w=>w.grounded===true).length;
        lap.frames++;
        lap.minGrounded=Math.min(lap.minGrounded,grounded);
        lap.peakMph=Math.max(lap.peakMph,mph(speed));
        lap.maxLaneErrorM=Math.max(lap.maxLaneErrorM,best);
        lap.maxSampleGapTicks=Math.max(lap.maxSampleGapTicks,dt);
        const ack=controlsBySequence.get(current.last_input_seq);
        if(ack){lap.acknowledged++;lap.maxInputDelayTicks=Math.max(lap.maxInputDelayTicks,frameTick-ack.sentTick);}
        if(pass){
          check(Math.abs(p[1]-rows[index][0][1])<2.5,'The BRZ left the lower road at '+pass+'.');
          lap.underpasses[pass]++;
        }
      }
      if(lap && report.crossings.length===2) lap.lapSeconds=(report.crossings[1].tick-report.crossings[0].tick)/60;
      report.phase=avenue?'Palm Avenue '+exit.lane+'bound toward '+(spec.junctions[exit.junctions.length]?.name ?? destination):
        flyover?(index<spec.merge[0]?'I-5 North flyover':index>spec.merge[1]?
          spec.exitLane==='flyoverLeft'?'I-5 North past the merge':'Main Street auxiliary lane':
          p[2]>14300?'Palm return merge':'I-5 North mainline merge'):
        north?(index<spec.signal[0]?'I-5 North exit ramp':index<=spec.signal[1]?
          straight?'Straight across Palm Avenue':'Left turn onto Palm':straight?'I-5 North entrance ramp':'Palm Avenue westbound'):
        exit?(index<spec.bend[0]?'I-5 South exit ramp':index<=spec.bend[1]?'Right turn onto Palm':'Palm Avenue westbound'):
        lap?(pass?'Nimitz under '+pass:timed?'Point Loma and Ocean Beach':lap.lapSeconds?'Runout':'Grid approach'):
        bridge?'Coronado Bridge':turn?'I-5 South braking':palm?'Northbound Palm crest':
        spec.palm?'Palm approach and runout':report.crossings.length?'Clockwise lap':'Garage approach';
      if(bridge || palm || timed || exit){
        const corners=wheelCorners(current.wheels,p,current.rotation,'position');
        const stats=exit?exit.wheels:timed?lap.wheels:bridge?{FL:report.checkpoints.bridge}:report.checkpoints.palm.wheels;
        const apexOffsetM=palm?distance(p,rows[spec.apex][0]):null;
        if(corners) for(const [key,wheelStats] of Object.entries(stats)) wheelFrame(wheelStats,frameTick,speed,corners[key]);
        if(palm){
          const result=report.checkpoints.palm;
          result.status='measuring';result.frames++;
          result.elevationM=extend(result.elevationM,p[1]);
          const grounded=current.wheels.filter(w=>w.grounded===true).length;
          result.minGrounded=Math.min(grounded,result.minGrounded);
          if(!grounded) result.allWheelAirborneSamples++;
          if(!result.peakElevation || p[1]>result.peakElevation.elevationM)
            result.peakElevation={elevationM:p[1],tick:frameTick,speedMph:mph(speed),groundedWheels:grounded};
          if(!result.crestSample || apexOffsetM<result.crestSample.apexOffsetM) {
            result.crestSample={tick:frameTick,apexOffsetM,speedMph:mph(speed),elevationM:p[1],groundedWheels:grounded};
            result.crestWheelForces=null;
          }
        }
        poseByTick.set(frameTick,{stats,position:p,rotation:current.rotation,palm,apexOffsetM});
        if(poseByTick.size>30) poseByTick.delete(poseByTick.keys().next().value);
        const debug=debugByTick.get(frameTick);
        if(debug) {debugByTick.delete(frameTick);readDebug(debug);}
      }
      if(turn) sampleBrakes(report.checkpoints.turn,speed,controlsBySequence.get(current.last_input_seq),report.distanceM,frameTick);
      if(phase!==report.phase) {phase=report.phase;onCheckpoint(structuredClone(report));journal();}
      if(frameTick-lastPulse>=60){publish();lastPulse=frameTick;}
      if(frameTick-lastJournal>=900){journal();lastJournal=frameTick;}
      const ending=index>=rows.length-8;
      if(ending && speed<.15) restTick??=frameTick;else restTick=null;
      if(restTick!==null && frameTick-restTick>=120)break;
      check(frameTick-progressTick<=(ending?900:300),'The BRZ stopped making progress.');
      const facing=yaw(current.rotation);
      let j=Math.min(index+1,rows.length-1);
      const lookahead=spec.grid?Math.max(3.6,3+.64*speed)-1.15:clamp(3.1+.45*speed,3.1,11.5);
      while(j<rows.length-1 && length[j]-length[index]<lookahead)j++;
      const tx=rows[j][0][0]-p[0], tz=rows[j][0][2]-p[2];
      const lateral=tx*Math.cos(facing)-tz*Math.sin(facing);
      const along=tx*Math.sin(facing)+tz*Math.cos(facing)+1.22;
      const steer=clamp(-Math.atan(5.2*lateral/Math.max(.25,lateral*lateral+along*along))/.6,-1,1);
      const target=spec.grid?Math.min(rows.length-1,index+Math.round(.38*speed/.5)):index;
      const delta=rows[target][2]-speed;
      const brake=ending?1:clamp(-.30*delta,0,1), handbrake=ending && speed<.5?1:0;
      const pending=driver.next(packet=>packet.type==='snapshot' && packet.data.tick>frameTick,5000);
      input(ending?0:clamp(.45*delta,0,1),brake,ending && speed<.5?0:steer,handbrake);
      previous=p; tick=frameTick;
      await pending;
    }
    stop();
    await verify(driver,report.identity.worldId,spec.release,report.identity.speedLimitMps);
    if(exit) {
      const crossed=avenue ? exit.junctions.length===exit.junctionCount && report.distanceM>=exit.lengthM-5 :
        flyover ? exit.returnFrames && exit.mainlineFrames && exit.runoutFrames :
        north ? exit.signalFrames && exit.outboundFrames : exit.bendFrames && exit.westboundFrames;
      check(crossed && exit.acknowledged && exit.lengthM-exit.travelM<4.5,
        avenue?'The full Palm Avenue route, intersection sequence or live controls were not verified.':
        flyover?'The BRZ did not verify both northbound merges and the runout.':
        north?'The signal crossing, departure direction or live controls were not verified.':
          'The turn, westbound runout or live controls were not verified.');
      const site=avenue?'Palm Avenue':north?'the I-5 North route':'Exit 5A';
      const wheels=Object.values(exit.wheels);
      if(exit.minGrounded<4 || wheels.some(w=>w.debugAirborneSamples || w.normalForceN?.[0]<=0))
        report.issues.push('A tire lost contact or load on '+site+'.');
      if(wheels.some(w=>w.samples!==exit.frames || !w.debugSamples || w.longestDebugGapTicks>12 ||
         w.firstDebugTick-initialTick>12 || tick-w.lastDebugTick>12))
        report.issues.push('Incomplete wheel telemetry on '+site+'.');
      report.phase=avenue?'Stopped at '+destination:
        flyover?(spec.exitLane==='flyoverLeft'?'Stopped past the I-5 North merge':'Stopped in the Main Street auxiliary lane'):straight?'Stopped on the I-5 North return':'Stopped on westbound Palm Avenue';
    } else if(lap) {
      check(report.crossings.length===2 && lap.lapSeconds>0 && report.lapDistanceM>=7000 &&
        report.lapDistanceM<7200 && lap.underpasses.Voltaire && lap.underpasses.Famosa && lap.acknowledged,
        'The two forward crossings, live controls and both underpasses were not verified.');
      if(lap.minGrounded<4) report.issues.push('At least one sampled tire lost contact.');
      if(Object.values(lap.wheels).some(w=>!w.debugSamples)) report.issues.push('Incomplete native wheel telemetry.');
      if(Object.values(lap.wheels).some(w=>w.debugAirborneSamples || w.compressionRatio?.[1]>=.999))
        report.issues.push('Review wheel travel and contact in the suspension samples.');
      report.phase='Point Loma lap finished';
    } else if(spec.palm) {
      const palm=report.checkpoints.palm;
      check(palm.frames>0 && palm.peakElevation,'The upper Palm crest was not traversed.');
      reviewPalm(palm,report.issues);
      report.phase='Northbound Palm drive finished';
    } else {
      check(report.crossings.length===2 && report.lapDistanceM>=35700 && report.lapDistanceM<36000,
        'Full forward start/finish crossings were not verified.');
      if (!report.checkpoints.bridge.debugSamples) report.issues.push('No measured bridge load or compression samples.');
      if (!report.checkpoints.turn.onset) report.issues.push('No acknowledged brake application was observed on the approach or tight turn.');
      report.phase='Clockwise lap finished';
    }
    report.status='completed';
  } catch(error) {
    report.status=signal?.aborted?'stopped':'incomplete'; report.phase='Drive ended';
    report.error=error instanceof Error?error.message:'Drive could not finish.';
  } finally {
    stop(); globalThis.removeEventListener?.('pagehide',stop);
    // Only a confirmed fresh diagnostic departure belongs to this run.
    // End it before closing the socket so a second lane can start immediately.
    if (driver && exitLane && report.identity && !signal?.aborted) {
      try { await driver.request("world_leave",{}); }
      catch { report.issues.push("Garage return was not confirmed. Leave the current drive before the next start."); }
    }
    driver?.close(); report.finishedAt=new Date().toISOString();
    busy=false;publish();journal();
  }
  return report;
}
