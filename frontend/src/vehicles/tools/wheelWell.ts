import { fitEnforcerBadges } from './enforcerBadges.ts';
import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Mesh, Vector3, type Matrix4, type Object3D } from 'three';
import { camaroCenter } from './factoryWheelFit.ts';

// The BRZ panels have eight UV sets. The AE86 trim carries shared detail
// colors. Cache only corrected positions and retain the other attributes.
const sharedLiners = new WeakMap<BufferGeometry, BufferGeometry>();

// Local clearances in metres on the unscaled full-detail shells. Leave the
// suspension and tire contact patches in their original pose.
const chargerLiners = new Map([
  ['chargerBase', ['Interior_Geo_lodA003_1', 'Base']],
  ['chargerPaint', ['Interior_Geo_lodA003_8', 'Paint']],
  ['chargerLink', ['Interior_Geo_lodA003_2', 'Coloured']],
]);
const supraLiners = new Map([
  ['supraPaint', ['tKit6_Paint_Geo_lodA_Kit6_Paint_Geo_lodA_Toyota_GRSupraTNR6_2020PaintTNR_Material', 't:Toyota_GRSupraTNR6_2020PaintTNR_Material1']],
  ['supraHood', ['tHood6b_Paint_Geo_lodA_Hood6b_Paint_Geo_lodA_Toyota_GRSupraTNR6_2020PaintTNR_Material_002', 't:Toyota_GRSupraTNR6_2020PaintTNR_Material1']],
  ['supraBase', ['tKit6_Base_Geo_lodA_Kit6_Base_Geo_lodA_Toyota_GRSupraTNR6_2020Base_Material', 't:Toyota_GRSupraTNR6_2020Base_Material1']],
  ['supraTrim', ['tKit6_Coloured_Geo_lodA_Kit6_Coloured_Geo_lodA_Toyota_GRSupraTNR6_2020Coloured_Material', 't:Toyota_GRSupraTNR6_2020Coloured_Material1']],
  ['supraWall', ['tEngine_Geo_lodA_Engine_Geo_lodA_Toyota_GRSupraTNR6_2020EngineA_Material', 't:Toyota_GRSupraTNR6_2020EngineA_Material1']],
]);
const miniLiners = new Map([
  ['mini', ['TRIM_GEO_4', 'Underbody']],
  ['miniTrim', ['TRIM_GEO_3', 'BumperTrim']],
  ['miniEdge', ['TRIM_GEO_2', 'ExteriorBlack']],
  ['miniPaint', ['BODYWORK_GEO_1', 'body']],
]);
const wells = new Map([
  ['enforcerSill', ['Mesh020', 'swatch']],
  ['enforcerLip', ['Mesh020_12', 'livvery']],
  ['enforcer',['Mesh020_4','chassis']],
  ['interceptor',['Mesh083','Under']],
  ['interceptorLip',['Mesh083_6','Livery']],
  ['ae86',['Plane012','Trim2.002']],
  ['camaro',['CHASSIS','chassis.001']],
  ['cx30',['bottom001','black']],
  ['cx30Paint',['BODYWORK_MESH','body']],
  ['cx30Seat',['console_air_intake001_12','interior_sixth']],
  ['cx30Duct',['console_air_intake001_2','interior_fourth']],
  ['fortuner',['BODYWORK_GEO_1','fortuner_chassis']],
  ['landcruiserCrown',['TRIM_GEO_4','landcruiser_met_plastic']],
  ['timecar',['Mesh046_2','Time:BTTF_TimeMachine1_1985Coloured_Material1']],
  ['supra-1998',['body002_4','undercarriage']],
  ['landcruiser',['TRIM_GEO_14','landcruiser_plas_black_shine']],
  ['sierraTrim', ['TRIM_GEO_3', 'Plasitc_Diff']],
  ['sierra',['TRIM_GEO_2','chassis']],
]);
// Both sides of each BRZ arch span multiple materials. Apply the same
// correction to the lip and its adjoining trim to keep shared edges closed.
const brzOpenings = /^(?:BODY_CHASSIS|Mesh(?:73|74|75|191|194)_body_0|Mesh(?:75|200|201)_black1_0)$/;
// These height corrections only move the detailed shell. The server still
// owns all four contact patches and every suspension setting.
const socketRise = new Map([
  ['skyline34', .030], ['interceptor', .030], ['mini', .030],
  ['charger70', .035], ['enforcer', .020], ['sierra', .030],
]);
export function socketBodyRise(model: string) {
  return socketRise.get(model) ?? 0;
}
function lowerParkedHubs(root: Object3D, rise: number) {
  const restores: (() => void)[] = [];
  for (const corner of ['FL', 'FR', 'RL', 'RR']) {
    const hub = root.getObjectByName('WHEEL_' + corner);
    if (!hub) continue; // SocketCar already detached the live carriers.
    const y = hub.position.y;
    hub.position.y -= rise;
    restores.push(() => { hub.position.y = y; });
  }
  return () => { for (const restore of restores) restore(); };
}
const skylineLiners = new Map([
  ['skylineBase', ['Object_1373001_1', 'rNissan_SkylineGTRR34F2_1999Base_Material1']],
  ['skylineTrim', ['Object_1373001_3', 'rNissan_SkylineGTRR34F2_1999Coloured_Material1']],
  ['skylineInner', ['Object_1373001_4', 'rNissan_SkylineGTRR34F2_1999EngineA_Material1']],
  ['skylinePaint', ['Object_1373001_17', 'rNissan_SkylineGTRR34F2_1999Paint_Material1']],
]);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const archSlots = new Map([
  ['charger70', [...chargerLiners.keys()]], ['skyline34', [...skylineLiners.keys()]],
  ['mini', [...miniLiners.keys()]], ['supra', [...supraLiners.keys()]],
  ['cx30', ['cx30','cx30Paint','cx30Seat','cx30Duct']],
  ['sierra', ['sierra', 'sierraTrim']], ['interceptor', ['interceptor', 'interceptorLip']],
  ['enforcer', ['enforcer', 'enforcerSill', 'enforcerLip']],
]);
export function fitWheelWells(root: Object3D, model: string, carriers?: readonly (Object3D | null)[]) {
  const slots = archSlots.get(model);
  if (slots) {
    const trim = model === 'enforcer' ? fitEnforcerBadges(root, carriers) : undefined;
    const rise = socketBodyRise(model);
    const parked = rise ? lowerParkedHubs(root, rise) : undefined;
    const restores = slots.map(slot => fitWell(root, slot));
    return () => {
      for (const restore of restores) restore?.();
      parked?.();
      trim?.();
    };
  }
  if (model === 'brz') {
    const restores: (() => void)[] = [];
    root.traverse(mesh => {
      if (mesh instanceof Mesh && brzOpenings.test(mesh.name))
        restores.push(fitMesh(root, model, mesh));
    });
    return () => { for (const restore of restores) restore(); };
  }
  if (model === 'landcruiser') {
    const liner = fitWell(root, model);
    const edge = fitWell(root, 'landcruiserCrown');
    return () => { edge?.(); liner?.(); };
  }
  return fitWell(root, model);
}
function fitWell(root: Object3D, model: string) {
  const slot = miniLiners.get(model) ?? skylineLiners.get(model) ?? supraLiners.get(model) ?? chargerLiners.get(model) ?? wells.get(model);
  if (!slot) return;
  const mesh=root.getObjectByName(slot[0]);
  if (!(mesh instanceof Mesh) || mesh.material.name!==slot[1]) return;
  return fitMesh(root, model, mesh);
}
function fitMesh(root: Object3D, model: string, mesh: Mesh) {
  mesh.updateWorldMatrix(true,false);
  const local=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const inverse=local.clone().invert();
  const original: BufferGeometry = mesh.geometry;
  const shapeArch = model.startsWith('cx30') || miniLiners.has(model) || supraLiners.has(model) ||
    model === 'chargerPaint' || model === 'chargerBase' || model === 'enforcerSill' || model === 'enforcerLip' ||
    skylineLiners.has(model) || model === 'interceptor' || model === 'interceptorLip';
  const share = shapeArch || model === 'sierraTrim' || model === 'ae86' || model === 'brz';
  const cached = share ? sharedLiners.get(original) : undefined;
  if (cached) {
    mesh.geometry = cached;
    return () => { mesh.geometry = original; };
  }
  const geometry = share ? new BufferGeometry() : original.clone();
  if (share) {
    geometry.setIndex(original.index);
    for (const [name, attribute] of Object.entries(original.attributes))
      geometry.setAttribute(name, name === 'position' ? attribute.clone() : attribute);
    for (const group of original.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  }
  const position=geometry.attributes.position, p=new Vector3();
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(local);
    const x=Math.abs(p.x), side=Math.sign(p.x);
    if (chargerLiners.has(model)) {
      const dz=p.z-1.632, d=Math.abs(dz);
      if (model === 'chargerLink' && x > .73 && x < .79 &&
          Math.hypot(p.y + .365, p.z + 1.292) < .08) {
        // Stop the fixed axle ends behind the moving rear brakes.
        p.x = side * (.569 + (x - .73) * .30);
      } else if (model !== 'chargerLink' && x >= .90 && d < .35 && p.y > -.32 && p.y < .155) {
        // Share the crown displacement across the painted lip and inner edge.
        const crown = clamp01(Math.min((.35 - d) / .155,
          (p.y + .32) / .18, (.155 - p.y) / .16));
        p.y += .025 * crown;
      } else if (model === 'chargerPaint') continue;
      else if(model==='chargerBase' && x>.85 && x<.89 && p.y>.075 && p.y<.185 && Math.abs(p.z+1.292)<.36){
        // Open the rear liner crown for a wide replacement under compression.
        p.x+=side*.055;
      } else if(d>.61 || x<.24)continue;
      else if(model==='chargerBase'){
        if(x<.56 && p.y<0)p.x-=side*(x-.24)*.36;
        else if(x>=.56 && x<.90 && d<.32 && p.y>-.09 && p.y<.06)p.y+=.050;
        else continue;
      } else {
        const f=Math.min(1,(.865-x)/.07,(-.03-p.y)/.15,(.61-d)/.08);
        if(f<=0)continue;
        // A wheel can move down past a fixed link on rebound. Keep the
        // link behind the inner shoulder even at full steering lock.
        const inset = Math.max(0, x - .39) * .80;
        p.x -= side * Math.max(inset, Math.min(.105, (x - .24) * .40)) * f;
        p.y+=(-.365-p.y)*.38*Math.min(1,(x-.24)/.25,Math.max(0,(.29-d)/.12));
        p.z-=dz*.57*Math.min(1,(x-.24)/.25,Math.max(0,(.27-d)/.15));
      }
    } else if (supraLiners.has(model)) {
      // The arch spans the painted fender, hood return, trim and inner liner.
      // Use the same displacement on shared edges, easing back into the sill.
      const d = Math.abs(p.z - 1.239), y = p.y;
      const lip = clamp01(Math.min((x - .705) / .115, (.330 - d) / .165,
        (y - .31) / .260, (.842 - y) / .135));
      p.y += .041 * lip;
      // Recess the stationary inner walls away from a steered tire.
      const wall = clamp01((x - .48) / .13) * clamp01((.735 - x) / .078) *
        clamp01((.365 - d) / .12) * clamp01((y - .05) / .13) * clamp01((.665 - y) / .165);
      if (!lip && !wall) continue;
      p.x -= side * .074 * wall;
    } else if(model==='interceptor' && Math.abs(x-.5925)<.003){
      if(p.z<0){
        if(Math.abs(p.z+1.38)>.12||p.y<.15||p.y>.17)continue;
        p.y+=.022;
      } else {
        const dz=p.z-1.301,dy=p.y+.27,r=Math.hypot(dz,dy);
        if(Math.abs(dz)>.386||dy<-.21||dy>.35)continue;
        p.x=side*.442;
        if(dy>0&&r>.27&&r<.40){
          const scale=Math.max(1,.437/r);
          p.y+=dy*(scale-1);p.z+=dz*(scale-1);
        }
      }
    } else if (model === 'interceptor' || model === 'interceptorLip') {
      // Both meshes share the opening edge. Fade the crown into the
      // original sill and fender below the window trim.
      const front = p.z > 0, d = Math.abs(p.z - (front ? 1.301 : -1.38));
      const blend = Math.min(1, (x - (front ? .82 : .88)) / (front ? .070 : .08),
        ((front ? .167 : .208) - p.y) / .08, (p.y + .315) / .3, (.30 - d) / .125);
      if (blend <= 0) continue;
      p.y += blend * (front ? .047 : .025);
    } else if(model==='enforcer' || model==='enforcerSill' || model==='enforcerLip'){
      // The lower corners around the front tire join three materials.
      // Blend them equally for clearance at partial lock under rebound.
      const corner = clamp01(Math.min((p.z-.84)/.045, (.94-p.z)/.035,
        (-.36-p.y)/.070, (x-.45)/.08));
      const valance = clamp01(Math.min((p.z-1.56)/.035, (1.68-p.z)/.065,
        (-.36-p.y)/.070, (x-.45)/.08));
      p.z += .010 * valance - .018 * corner;
      if (model!=='enforcer') {
        if (!corner && !valance) continue;
      } else if(p.z<0){
        // Recess the stationary backing and lower links behind the barrel.
        // Keep the lip clear of the outside shoulder at full compression.
        const edge=Math.abs(p.z+1.438);
        if (x>.63 && x<.86 && edge<.220 && p.y<-.018) {
          p.x=side*(.63+(x-.63)*.17);
        } else if(x>.559 && x<.567 && edge<.25 && p.y>.05 && p.y<.14)p.y+=.020;
        else continue;
      } else {
        const dz=p.z-1.243;
        // Leave room at 42 degrees of steering, including full droop.
        // Taper the fixed backing, links and inner wall together so the
        // outer lip and livery are unchanged.
        if (x>.53 && x<.85 && p.y<-.065 && Math.abs(dz)<.39) {
          p.x=side*(.495+(x-.495)*.08);
        } else if (Math.abs(dz)<.29 && Math.abs(x-.539)<.002 && p.y>0 && p.y<.104) {
          if(Math.abs(dz)<.02){p.y+=.075;p.x+=side*.14;p.z-=.04;}
          else if(dz<0)p.y+=.100;
          else {p.y+=.075;p.x+=side*.06;}
        } else if (Math.abs(dz)<.14 && x>.58 && x<.85 && p.y<=(x>.70 ? .127 : .104)) {
          p.x=side*(.58+(x-.58)*.12);
        } else if (!corner && !valance) continue;
      }
    } else if(model==='camaro'){
      // Camaro CHASSIS contains the inner wall, stationary axle ends and
      // wheel tubs. Shorten the axle ends to stop behind the rotating rims.
      const front=p.z>0,dz=p.z-(front?1.419:-1.396),dy=p.y-.363;
      const r=Math.hypot(dy,dz),cx=Math.abs(p.x-camaroCenter);
      if(cx<.44||r>.475||dy<-.185) continue;
      if(cx>.81&&cx<.87&&Math.abs(dz)<.05&&dy<.06){
        p.x=side*((front ? .444 : .510)+(cx-.81)*.65)+camaroCenter;
      }
      if(cx<.655){
        p.x=side*((front ? .350 : .487)+(cx-.44)*.29)+camaroCenter;
      }
      if(r>.25&&dy>-.15){
        const scale=Math.max(1,(.408+.080*Math.max(0,dy/r))/r);
        p.z+=dz*(scale-1);p.y+=dy*(scale-1);
      }
    } else if (model === 'brz') {
      if (mesh.name === 'Mesh200_black1_0' || mesh.name === 'Mesh201_black1_0') {
        // Recess the stationary front links toward their inboard mounts.
        p.x = side * (.30 + (x - .30) * .70);
      } else if (mesh.name === 'BODY_CHASSIS' && p.z < 0) {
        // Give the rear shoulder room under full hydraulic compression.
        // Leave the outer seam fixed and keep the liner's original curvature.
        const d = Math.abs(p.z + 1.299);
        const blend = Math.min(1, (.966 - x) / .045, (x - .66) / .08,
          (.297 - d) / .077, (p.y - .450) / .150, (.764 - p.y) / .089);
        if (blend <= 0) continue;
        // The three upper returns under the fuel door have less headroom
        // than the outer shoulder. A full lift breaks through the body.
        const fuelReturn = position.count === 3456 && original.index?.count === 3480 &&
          p.x < -.78 && p.x > -.90 && p.y > .61 && p.z < -1.4;
        const travel = fuelReturn ? .12 * blend : blend;
        p.x += side * .037 * travel;
        p.y += .044 * travel;
      } else {
        const d = Math.abs(p.z - (p.z > 0 ? 1.313 : -1.299));
        const edge = p.z > 0 ? 1 : (.95 - x) / .04;
        const blend = Math.min(1, edge, (x - .47) / .14, (.350 - d) / .065, (p.y - .18) / .26, (.730 - p.y) / .082);
        if (blend <= 0 || d >= .328) continue;
        const rise = .034 * blend * Math.min(1, (.328 - d) / .18);
        // Raise the inner quarter along its slope under the right fuel door.
        // A purely vertical lift pushes the shell through the painted lid.
        if (mesh.name === 'Mesh75_body_0' && position.count === 14627 && original.index?.count === 14745 &&
            p.x < -.80 && p.z < -1.40 && p.y > .64) p.x += .68 * rise;
        p.y += rise;
      }
    } else if(model==='ae86'){
      const cx=p.x+.02925;
      // Only the inside seams of the two liners share these X coordinates.
      if(Math.abs(Math.abs(cx)-.592)<.002 && Math.abs(p.z+1.16)<.38 && p.y>.31 && p.y<.60){
        p.x+=Math.sign(cx)*Math.max(0,p.y-.47)*.07;
        p.y+=(p.y-.31)*.38;
      } else {
        if(Math.abs(Math.abs(cx)-.5275)>.0025 || Math.abs(p.z-1.26)>.405 || p.y<.14 || p.y>.61)continue;
        p.x-=Math.sign(cx)*.052;
        const dy=p.y-.2835,dz=p.z-1.26,r=Math.hypot(dy,dz);
        if(p.y>.36 && r<.350){
          // Fade the crown into its neighboring seams clear of the footwell.
          const f=(.350/r-1)*Math.max(0,Math.min(1,(dz+.08)/.16,(.32-dz)/.115));
          p.y+=dy*f;
          p.z+=dz*f;
        }
      }
    } else if(model==='supra-1998'){
      // Recess only the inner supports behind the stock wheel assemblies.
      const cx = Math.abs(p.x - .0075);
      if (Math.abs(p.z - 1.094) < .14 && p.y < .523 && cx > .29 && cx < .632)
        p.x -= side * (cx - .29) * .72;
      else if (Math.abs(p.z + .956) < .27 && p.y < .455 && cx > .43 && cx < .64)
        p.x -= side * (cx - .43) * .65;
      else continue;
    } else if(model==='timecar'){
      // Keep the painted skin and outside wheel arches untouched.
      // Recess inner suspension surfaces with a gradual transition to their
      // adjoining edges. Retain a nonzero width between neighboring points.
      if(Math.abs(x-.649)<.003 && Math.abs(p.z+1.043)<.003 && Math.abs(p.y+.400)<.006) {
        p.x-=side*.023;
      }
      const innerX=Math.abs(p.x), front=p.z>0;
      const dz=Math.abs(p.z-(front?1.2727:-1.1613));
      const limit=front?.42:.52;
      const blend=Math.max(0,Math.min(1,((front?.735:.72)-innerX)/.025,
        ((front?.47:.36)-dz)/.09,((front?.02:-.10)-p.y)/.09));
      if(innerX<=limit || blend<=0) {
        if (Math.abs(p.x)===x) continue;
      } else p.x-=side*(innerX-limit)*blend*.85;
    } else if (skylineLiners.has(model)) {
      const base = model === 'skylineBase', y = p.y;
      const d = Math.abs(p.z - (p.z > 0 ? 1.3365 : -1.3011));
      if (p.z > 0) {
        // Taper the old inboard recess back into the two lower corners.
        if (base && x >= .37 && x <= .72 && d <= .47 && y >= -.51 && y <= .08) {
          const edge = (.45 - d) / .075 + clamp01((y + .389) / .08);
          p.x -= side * (x - .37) * .85 * clamp01(Math.min(edge, (y + .51) / .025));
        }
        // Use identical falloffs where the inner tub and painted lip meet.
        const tub = clamp01(Math.min((.34 - d) / .070, (x - .52) / .070, (y + .22) / .13, (.12 - y) / .105));
        const lip = clamp01(Math.min((.305 - d) / .145, (y + .149) / .11, (.155 - y) / .14, (x - .76) / .09));
        p.y += .044 * lip + .042 * tub * clamp01((.84 - x) / .1);
      } else {
        const crown = clamp01(Math.min((.32 - d) / .115, (x - .595) / .05, (y + .11) / .1, (.2 - y) / .1));
        p.y += .018 * crown;
        // Stop the fixed axle-end detail behind the rotating brake and rim.
        if (base && x >= .52 && x < .8 && y < -.13 && d < .22) p.x -= side * (x - .52) * .8;
      }
      if (p.y === y && Math.abs(p.x) === x) continue;
    } else if (miniLiners.has(model)) {
      const front = p.z > 0, d = Math.abs(p.z - (front ? 1.168 : -1.320));
      // The painted lip, both trim pieces and underbody meet at shared
      // vertices. Raise their crowns together and taper before the lamps.
      const lift = clamp01(Math.min((x - .385) / .08, (.338 - d) / .143,
        (p.y + .45) / .17, (-.039 - p.y) / .061));
      if (model === 'mini' && front && Math.abs(x - .576) <= .003 && d <= .42 &&
          p.y >= -.63 && p.y <= -.07) p.x = side * .435;
      else if (!lift) continue;
      p.y += .029 * lift;
    } else if(model==='fortuner'){
      // The inside rear edge of the front wheel well meets the shoulder
      // at partial lock, before the tire swings past the chassis rail.
      if(Math.abs(x-.425)<.004 && Math.abs(p.z-1.35)<.19 && p.y<-.04){
        p.x-=side*.008;
      } else {
        if(x<.60 || x>.71 || Math.abs(p.z-1.10)>.09 || p.y<-.345 || p.y>-.20)continue;
        p.x-=side*.014;
        p.z-=.010;
      }
    } else if ((model === 'cx30Seat' || model === 'cx30Duct') && p.z < 0) {
      // Behind the rear doors the pale seat base and lining are proud
      // of the inboard wall of the tub. Tuck them behind the liner.
      const recess = clamp01(Math.min((.535 - Math.abs(p.z + 1.374)) / .12,
        (.08 - p.y) / .13, (x - .54) / .10));
      if (!recess) continue;
      p.x -= side * .055 * recess;
    } else if (model === 'cx30Seat') {
      continue;
    } else if(model==='cx30Duct'){
      // Tuck the end of the under-dash duct behind the front tire shoulder.
      if(x<.695 || x>.73 || Math.abs(p.z-.932)>.004 || Math.abs(p.y+.237)>.015)continue;
      p.z-=.008;
    } else if(model==='landcruiserCrown'){
      // Raise the inner edge of the plastic lip without shifting the flared outer edge.
      if(x<.94 || x>.965 || Math.abs(p.z-1.526)>.27 || Math.abs(p.y+.046)>.009)continue;
      p.y+=.009;
    } else if(model==='cx30' && Math.abs(x-.496)<.005 && Math.abs(p.z-1.245)<.24 && p.y>-.15 && p.y<-.09){
      // Recess the inboard mounting edge of the front liner at full air compression.
      p.y+=.022;
    } else if (model === 'cx30' || model === 'cx30Paint') {
      if (model === 'cx30Paint' && p.z > 0) continue;
      const dz=p.z-(p.z>0?1.245:-1.374);
      if(x<.54 || Math.abs(dz)>.56 || p.y<-.55)continue;
      const dy=p.y+.51;
      const r=Math.hypot(dy,dz);
      if(r<.20 || r>.50)continue;
      if(p.z<0) p.x-=side*.011*Math.max(0,1-Math.abs(x-.68)/.055);
      // Use the same rear lip profile on the door hem and plastic trim.
      // The tub needs more clearance at the inside shoulder than at the
      // sill. Ease outwards to retain thickness on the visible moulding.
      const crown = Math.max(0,dy/r);
      const inside = p.z < 0 ? clamp01((.855 - x) / .12) : 1;
      const inner = Math.max(0,.397 + .11*crown - r);
      const lip = .04 * crown * clamp01((.515 - r) / .09);
      const scale = 1 + (inner * inside + lip * (1 - inside)) / r;
      p.z+=dz*(scale-1);
      p.y+=dy*(scale-1);
    } else if (model === 'sierraTrim') {
      // The inside corners of the lower valance meet the wide front tires
      // at partial lock. Taper the recess to zero before the outer bumper.
      const recess = clamp01(Math.min((x - .45) / .09, (.64 - x) / .06,
        (.12 - Math.abs(p.y + .535)) / .08, (.09 - Math.abs(p.z - 2.35)) / .06));
      if (!recess) continue;
      p.z += .009 * recess;
    } else {
      const truck=model==='sierra';
      const rear=!truck && p.z<0;
      const dz=Math.abs(p.z-(truck?2.006:rear?-1.327:1.526));
      if(dz>.72 || p.y>.12 || x<.28 || x>(truck?.66:rear?.78:.59))continue;
      const limit=truck?.442:rear?.65:.47;
      p.x=side*Math.min(x,limit+.07*(x-limit));
    }
    p.applyMatrix4(inverse);
    position.setXYZ(i,p.x,p.y,p.z);
  }
  if (shapeArch && original.attributes.normal) {
    // Rebuild shading at the adjusted lips without writing through a shared
    // normal buffer or changing the artist's shading on the rest of the car.
    const { position: source, normal } = original.attributes;
    geometry.deleteAttribute('normal');
    geometry.computeVertexNormals();
    const adjusted = geometry.attributes.normal;
    for (let i=0; i<position.count; i++) {
      if (Math.abs(position.getX(i)-source.getX(i)) < 1e-6 &&
          Math.abs(position.getY(i)-source.getY(i)) < 1e-6 &&
          Math.abs(position.getZ(i)-source.getZ(i)) < 1e-6)
        adjusted.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
    }
  }
  // Retain the Supra trim's attribute layout so it can still batch with the
  // belt and wing. Road damage indexes parts within that shared draw call.
  if (supraLiners.has(model)) {
    for (const name of ['position', 'normal']) {
      const attr = geometry.attributes[name];
      if (!(original.attributes[name] instanceof InterleavedBufferAttribute) || !(attr instanceof BufferAttribute)) continue;
      const data = new InterleavedBuffer(attr.array, attr.itemSize);
      geometry.setAttribute(name, new InterleavedBufferAttribute(data, attr.itemSize, 0, attr.normalized));
    }
  }
  if (model === 'camaro') {
    retainCamaroLip(original, geometry, local);
    geometry.computeVertexNormals();
    if (geometry.index && geometry.attributes.tangent && geometry.attributes.uv) geometry.computeTangents();
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.geometry=geometry;
  if (share) {
    sharedLiners.set(original, geometry);
    function release() {
      sharedLiners.delete(original);
      original.removeEventListener('dispose', release);
      geometry.dispose();
    }
    original.addEventListener('dispose', release);
    return () => { mesh.geometry = original; };
  }
  return ()=>{mesh.geometry=original;geometry.dispose();};
}

// The Camaro tubs and the painted shell share a rim. Split the triangles
// spanning that rim so the inner liner can move without opening a gap.
function retainCamaroLip(original: BufferGeometry, fitted: BufferGeometry, frame: Matrix4) {
  const index = original.index;
  if (!index) return;
  const raw = original.attributes.position, moved = fitted.attributes.position;
  const cut = .87, x: number[] = [], lip = new Set<number>();
  const p = new Vector3(), q = new Vector3();
  for (let i = 0; i < raw.count; i++) {
    p.fromBufferAttribute(raw, i).applyMatrix4(frame);
    q.fromBufferAttribute(moved, i).applyMatrix4(frame);
    x.push(Math.abs(p.x - camaroCenter));
    if (x[i] > cut && p.distanceToSquared(q) > 1e-10) lip.add(i);
  }

  // Use the same interpolated vertex on both faces of a crossing edge.
  const edges = new Map<number, number>();
  const ring: { a: number; b: number; t: number }[] = [];
  function split(a: number, b: number) {
    if (lip.has(b)) [a,b] = [b,a];
    if (!lip.has(a) || x[b] > cut) return;
    const key = a * raw.count + b;
    if (!edges.has(key)) {
      edges.set(key, raw.count + ring.length);
      ring.push({ a, b, t: (x[a] - cut) / (x[a] - x[b]) });
    }
    return edges.get(key);
  }
  const faces: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i+1), index.getX(i+2)];
    const mid = v.map((a,j) => split(a, v[(j+1)%3]));
    const k = mid.findIndex((m,j) => m !== undefined && mid[(j+2)%3] === undefined);
    if (k < 0) { faces.push(...v); continue; }
    // Start at the first crossing edge and preserve the face winding.
    const next = (k+1)%3, a = v[k], b = v[next], c = v[(k+2)%3];
    const d = mid[k]!, e = mid[next];
    if (e === undefined) faces.push(a,d,c, d,b,c);
    else faces.push(d,b,e, a,d,e, a,e,c);
  }
  for (const [name, attr] of Object.entries(fitted.attributes)) {
    const size = attr.itemSize;
    const data = new Float32Array((raw.count + ring.length) * size);
    // Decoders can interleave positions, normals and UVs in one array.
    // Read each attribute at its own stride and restore the outer seam.
    let offset = 0;
    for (let i = 0; i < raw.count; i++) {
      const source = name === 'position' && lip.has(i) ? raw : attr;
      for (let j = 0; j < size; j++) data[offset++] = source.getComponent(i, j);
    }
    for (const {a,b,t} of ring) for (let j = 0; j < size; j++)
      data[offset++] = (1-t)*attr.getComponent(a, j) + t*attr.getComponent(b, j);
    fitted.setAttribute(name, new BufferAttribute(data, size));
  }
  fitted.setIndex(faces);
}
