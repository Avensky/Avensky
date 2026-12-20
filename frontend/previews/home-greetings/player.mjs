import {scanDishwasherContact} from "./dishwasher-contact-check.mjs";
import {dishwasherTake,dishwasherState,dishwasherUnloadTake,dishwasherUnloadState} from "./dishwasher-motion.mjs";
import {dishwasherRoom} from "./dishwasher-room.mjs";
import {scanRinseCupContact} from "./rinse-cup-contact-check.mjs";
import {rinseCupTake,rinseCupState} from "./rinse-cup-motion.mjs";
import {rinseCupRoom} from "./rinse-cup-room.mjs";
import {scanWashContact} from "./wash-contact-check.mjs";
import {washDishesTake,washDishesState} from "./wash-dishes-motion.mjs";
import {washDishesRoom} from "./wash-dishes-room.mjs";
import {scanCarryContact} from "./carry-contact-check.mjs";
import {carryDishesTake,carryDishesState} from "./carry-dishes-motion.mjs";
import {carryDishesRoom} from "./carry-dishes-room.mjs";
import {scrapeState,scrapeTake} from "./scrape-scraps-motion.mjs";
import {scanScrapeContact} from "./scrape-contact-check.mjs";
import {scrapeScrapsRoom} from "./scrape-scraps-room.mjs";
import {clearTableTake,stackPlatesTake,clearTableState} from "./clear-table-motion.mjs";
import {clearTableRoom} from "./clear-table-room.mjs";
import {packLeftoversTake,packLeftoversState} from "./pack-leftovers-motion.mjs";
import {packLeftoversRoom} from "./pack-leftovers-room.mjs";
import {thankCookTake,thankCookState,thankCookHeroes} from "./thank-cook-motion.mjs";
import {thankCookRoom} from "./thank-cook-room.mjs";
import {lastPieceTake,lastPieceState,lastPieceHeroes} from "./last-piece-motion.mjs";
import {lastPieceRoom} from "./last-piece-room.mjs";
import {raiseGlassTake,raiseGlassState,glassHeroes} from "./raise-glass-motion.mjs";
import {raiseGlassRoom} from "./raise-glass-room.mjs";
import {mealTalkTake,mealTalkState,mealHeroes} from "./meal-talk-motion.mjs";
import {mealTalkRoom} from "./meal-talk-room.mjs";
import {napkinState} from "./napkin-motion.mjs";
import {napkinRoom} from "./napkin-room.mjs";
import {passDishTake,passDishState,dishHeroes} from "./pass-dish-motion.mjs";
import {passDishRoom} from "./pass-dish-room.mjs";
import {biteTake,biteState} from "./bite-motion.mjs";
import {biteRoom} from "./bite-room.mjs";
import { portionTake,portionState } from "./portion-motion.mjs";
import { portionRoom } from "./portion-room.mjs";
import { dinnerCallTake,dinnerHeroes } from "./dinner-call-motion.mjs";
import { dinnerCallRoom } from "./dinner-call-room.mjs";
import { setPlacesTake,tablePosition } from "./set-places-motion.mjs";
import { setPlacesRoom } from "./set-places-room.mjs";
import { cookTogetherTake } from "./cook-together-motion.mjs";
import { cookTogetherRoom } from "./cook-together-room.mjs";
import { burntTake } from "./burnt-motion.mjs";
import { burntRoom } from "./burnt-room.mjs";
import { reheatTake } from "./reheat-motion.mjs";
import { reheatRoom } from "./reheat-room.mjs";
import { hotDishTake } from "./hot-dish-motion.mjs";
import { ovenTake, ovenCheckTake } from "./oven-motion.mjs";
import { ovenRoom, hotDishRoom } from "./oven-room.mjs";
import { plateTake } from "./plate-motion.mjs";
import { plateRoom } from "./plate-room.mjs";
import { BoxGeometry, Color, CylinderGeometry, TorusGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, PCFSoftShadowMap, Scene, WebGLRenderer } from "three";
import { drainTake } from "./drain-motion.mjs";
import { drainRoom } from "./drain-room.mjs";
import { boilTake } from "./boil-motion.mjs";
import { boilRoom } from "./boil-room.mjs";
import { flipTake } from "./flip-motion.mjs";
import { flipRoom } from "./flip-room.mjs";
import { sealTake } from "./seal-motion.mjs";
import { sealRoom } from "./seal-room.mjs";
import { tasteTake, tasteView } from "./taste-motion.mjs";
import { seasonTake } from "./season-motion.mjs";
import { seasonRoom } from "./season-room.mjs";
import { batterTake } from "./batter-motion.mjs";
import { batterRoom } from "./batter-room.mjs";
import { measureTake } from "./measure-motion.mjs";
import { measureRoom } from "./measure-room.mjs";
import { sandwichTake, sandwichState } from "./sandwich-motion.mjs";
import { sandwichRoom } from "./sandwich-room.mjs";
import { produceTake, produceState } from "./produce-motion.mjs";
import { produceRoom } from "./produce-room.mjs";
import { fridgeTakes, fridgeState } from "./fridge-motion.mjs";
import { fridgeRoom } from "./fridge-room.mjs";
import { wipeState } from "./wipe-motion.mjs";
import { refillTake, refillState, tableTakes, pourState, stirState } from "./pour-motion.mjs";
import { pourRoom } from "./pour-room.mjs";
import { basinTakes } from "./basin-motion.mjs";
import { basinRoom } from "./basin-room.mjs";
import { jointPanel } from "./joint-panel.mjs";
import { describe } from "./joint-audit.mjs";
import { lateRoom, lateCamera } from "./late-room.mjs";
import { lateTakes, rowCount, reserveEnd } from "./late-motion.mjs";
import { loadHero, loadSofa, loadBed } from "./assets.mjs";
import { bindPartner } from "./rig.mjs";
import { brushProp, takes as initialTakes, crossedClasp, createMatch, matchStatus, diningPhase, diningTakes, cupTakes, cupPhase, coffee, cupGap,
  serviceTake, serviceChoices, chooseService, coffeeService, servingSlots, stationZ, trayRestY } from "./motion.mjs";
import { diningFurniture } from "./dining.mjs";
import { coffeeStation, tableRadius, trayRadius, trayThickness } from "./coffee-station.mjs";
import { palmSlap } from "./palm-slap.mjs";
import { sofaTakes, sofaAction, sofaPhase, sofaDepth } from "./sofa-motion.mjs";
import { createSofaProps } from "./sofa-props.mjs";

const standingTakes={unloadDishwasher:dishwasherUnloadTake,loadDishwasher:dishwasherTake,rinseCup:rinseCupTake,washDishes:washDishesTake,carryDishes:carryDishesTake(),scrapeScraps:scrapeTake,clearTable:clearTableTake(),stackPlates:stackPlatesTake(),setPlaces:setPlacesTake(),burnt:burntTake,reheat:reheatTake,hotDish:hotDishTake,oven:ovenTake,ovenCheck:ovenCheckTake,plate:plateTake,drain:drainTake,boil:boilTake,flip:flipTake,seal:sealTake,taste:tasteTake,season:seasonTake,batter:batterTake,measure:measureTake,sandwich:sandwichTake,produce:produceTake,...fridgeTakes,...basinTakes};
const takes = { thankCook:thankCookTake(),lastPiece:lastPieceTake(),raiseGlass:raiseGlassTake(),mealTalk:mealTalkTake(),dishPass:passDishTake(),dinnerCall:dinnerCallTake(),cookTogether:cookTogetherTake(), ...standingTakes, ...lateTakes, ...sofaTakes, service: serviceTake(), ...tableTakes, ...cupTakes, ...diningTakes, ...initialTakes };
const $ = id => document.getElementById(id);
const canvas = $("stage"), room = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, .05, 30);
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
room.background = new Color(0xd3c5af);
const sky = new HemisphereLight(0xfffaf1, 0xe1d0c5, 1.98);
room.add(sky);
const sun = new DirectionalLight(0xffe5c5, 2.06);
sun.position.set(-2.5, 4.5, 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
Object.assign(sun.shadow.camera, { left: -3, right: 3, bottom: -3, top: 3, far: 14 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = .008;
room.add(sun);
const backdrop = new Group();
room.add(backdrop);
function box(size, pos, color, parent = pos[2] < -2 ? backdrop : room) {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({ color, roughness: .9 }));
  mesh.position.set(...pos);
  mesh.receiveShadow = true;
  if (parent !== backdrop && parent !== room) mesh.castShadow = true;
  parent.add(mesh);
}
const kitchenOccupancy=new Map();
const diningClaims=new Map();
const scraping=scrapeScrapsRoom(room,diningClaims);
const loadingDishwasher=dishwasherRoom(room,diningClaims,kitchenOccupancy);
const unloadingDishwasher=dishwasherRoom(room,diningClaims,kitchenOccupancy,"unload");
const rinsingCup=rinseCupRoom(room,diningClaims,kitchenOccupancy);
const washingDishes=washDishesRoom(room,diningClaims,kitchenOccupancy);
const carrying=carryDishesRoom(room,diningClaims,kitchenOccupancy);
const clearing=clearTableRoom(room,diningClaims);
const settings=setPlacesRoom(room,diningClaims);
const dinnerCall=dinnerCallRoom(room,diningClaims);
const fridge=fridgeRoom(room,kitchenOccupancy);
const kitchen=produceRoom(room,kitchenOccupancy);
const togetherCooking=cookTogetherRoom(room,kitchenOccupancy);
const burntReaction=burntRoom(room,kitchenOccupancy);
const reheating=reheatRoom(room,kitchenOccupancy);
const unloading=hotDishRoom(room,kitchenOccupancy);
const oven=ovenRoom(room,kitchenOccupancy);
const inspection=ovenRoom(room,kitchenOccupancy,true);
const plating=plateRoom(room,kitchenOccupancy);
const draining=drainRoom(room,kitchenOccupancy);
const boiling=boilRoom(room,kitchenOccupancy);
const flipping=flipRoom(room,kitchenOccupancy);
const sealing=sealRoom(room,kitchenOccupancy);
const tasting=seasonRoom(room,kitchenOccupancy,true);
const seasoning=seasonRoom(room,kitchenOccupancy);
const mixing=batterRoom(room,kitchenOccupancy);
const weighing=measureRoom(room,kitchenOccupancy);
const sandwiches=sandwichRoom(room,kitchenOccupancy);
const basin=basinRoom(room,box);
const basinHero=document.createElement("select");
basinHero.setAttribute("aria-label","Solo actor");
basinHero.add(new Option("Vesper","Vesper"));
basinHero.add(new Option("Dorian","Dorian"));
$("takes").after(basinHero);
basinHero.onchange=()=>select(id);
const evening = lateRoom(room,box);
const choices = document.createElement("div");
choices.innerHTML = '<label id="clearControls">Collection tray <select id="clearSide"><option value="1">Right</option><option value="-1">Left</option></select></label>'+'<span id="dishControls"><label>Sender <select id="dishSender"><option value="0">Dorian</option><option value="1">Vesper</option></select></label> &nbsp; <label>Reply <select id="dishReply"><option value="accept">Accept</option><option value="decline">Decline</option></select></label></span>'+'<label id="portionControls">Serving <select id="portionKind"><option value="roll">Bread roll</option><option value="fruit">Fruit</option></select></label>'+'<span id="party"><label>Places <select id="places"><option>2</option><option>4</option><option>6</option></select></label> &nbsp; <label>Aisle <select id="aisle"><option value="open">Open</option><option value="blocked">Near end blocked</option></select></label></span>'+
  '<label id="entry">Vesper’s side <select id="edge"><option value="1">Right</option><option value="-1">Left</option></select></label>'+
  '<span id="cookPairControls"><label>Tasks <select id="cookRoles"><option value="normal">Dorian mixes</option><option value="swap">Vesper mixes</option></select></label> &nbsp; <label>Vesper’s reply <select id="cookReply"><option value="accept">Accept</option><option value="decline">Decline</option></select></label></span>'+
  '<span id="callControls"><label>Places <select id="callSize"><option>2</option><option>4</option><option>6</option></select></label> &nbsp; <label>Host <select id="callHost"><option value="0">Dorian</option><option value="1">Vesper</option></select></label> &nbsp; <label>Guest reply <select id="callReply"><option value="accept">Accept</option><option value="decline">Decline</option></select></label></span>'+
  '<span id="settingControls"><label>Places <select id="settingSize"><option>2</option><option>4</option><option>6</option></select></label> &nbsp; <label>Current place <select id="settingSlot"><option value="0">1</option><option value="1">2</option></select></label></span>';
choices.style.margin = "8px 0";
$("takes").after(choices);
let reserved;
const occupied = new Set();
$("places").onchange = $("aisle").onchange = () => select("supper");
$("edge").onchange = () => select(id);
function settingSlots(size,slot=0){
  $("settingSlot").replaceChildren(...Array.from({length:size},(_,i)=>new Option(String(i+1),String(i))));
  $("settingSlot").value=String(slot);
}
$("settingSize").onchange=()=>{settingSlots(Number($("settingSize").value));select("setPlaces");};
$("clearSide").onchange=()=>select(id);
$("settingSlot").onchange=()=>select("setPlaces");
$("dishSender").onchange=$("dishReply").onchange=()=>select(["mealTalk","raiseGlass","lastPiece","thankCook"].includes(id)?id:"dishPass");
$("portionKind").onchange=()=>select(id==="packLeftovers"?"packLeftovers":id==="bite"?"bite":"portion");
$("callSize").onchange=$("callHost").onchange=$("callReply").onchange=()=>select("dinnerCall");
$("cookRoles").onchange=$("cookReply").onchange=()=>select("cookTogether");
const soloChair = new Group(), dinner = new Group();
room.add(soloChair, dinner);
for (const layout of [soloChair, dinner]) {
  diningFurniture((size, pos, color) => box(size, pos, color, layout), layout === soloChair);
}
// Stationary cups mark the table edge. Neither actor owns a cup in these takes.
for (const side of [-1, 1]) {
  const mug = new Group();
  mug.position.set(.151 * side, .79, -.117 * side);
  function part(geometry, color, y, z = 0) {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: .68 }));
    mesh.position.set(0, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mug.add(mesh);
    return mesh;
  }
  const glaze = side === -1 ? 0x24615b : 0xe4b587;
  part(new CylinderGeometry(.075, .075, .007, 24), 0x683d2c, .0035);
  part(new CylinderGeometry(.042, .037, .092, 24), glaze, .053);
  part(new CylinderGeometry(.036, .036, .002, 24), 0x55311b, .099);
  part(new TorusGeometry(.029, .005, 8, 20), glaze, .053, -.038 * side).rotation.y = Math.PI / 2;
  dinner.add(mug);
}
// Use a separate layout for supported cup work. A seated actor cannot
// reach the middle of the table from the chair entry mark.
function roundPart(parent, geometry, y, color, metalness = .1) {
  const piece = new Mesh(geometry, new MeshStandardMaterial({ color, metalness, roughness: .43 }));
  piece.castShadow = piece.receiveShadow = true;
  piece.position.y = y;
  parent.add(piece);
  return piece;
}
function disc(group, radius, height, y, color, metalness) {
  roundPart(group, new CylinderGeometry(radius, radius, height, 80), y, color, metalness);
}
function rim(group, radius, wire, y, color) {
  roundPart(group, new TorusGeometry(radius, wire, 10, 80), y, color, .46).rotation.x = Math.PI / 2;
}
function cafeTable(group, solo, top, aisle = false) {
  diningFurniture((size, pos, tint) => box(size, pos, tint, group), solo, cupGap + .01, false, top, aisle);
  const black = 0x191b1e, brass = 0xb8894c;
  disc(group, tableRadius, .032, top - .016, black);
  rim(group, tableRadius - .003, .004, top - .006, 0x333438);
  rim(group, tableRadius - .002, .002, top - .024, brass);
  disc(group, .126, .023, top - .0435, black);
  disc(group, .036, top - .075, (top - .035) / 2, black, .34);
  disc(group, .044, .027, .037, brass, .55);
  disc(group, .146, .024, .012, black, .38);
}
const pouring = pourRoom(room,cafeTable);
const napkins=napkinRoom(room,cafeTable,diningClaims);
const biting=biteRoom(room,cafeTable,diningClaims);
const packing=packLeftoversRoom(room,cafeTable,diningClaims);
const portions=portionRoom(room,cafeTable,diningClaims);
const thankingCook=thankCookRoom(room,cafeTable,diningClaims);
const lastPieces=lastPieceRoom(room,cafeTable,diningClaims);
const raisingGlasses=raiseGlassRoom(room,cafeTable,diningClaims);
const mealTalking=mealTalkRoom(room,cafeTable,diningClaims);
const dishPassing=passDishRoom(room,cafeTable,diningClaims);
const service = new Group(), cups = [];
room.add(service);
for (const [solo, layout] of [[true, new Group()], [false, new Group()]]) {
  layout.name = solo ? "one" : "two";
  service.add(layout);
  cafeTable(layout, solo, .79);
}
for (const i of [0, 1]) {
  const mug = new Group(), side = i ? 1 : -1;
  function cylinder(parent, top, bottom, height, color, y, open = false) {
    const m = new Mesh(new CylinderGeometry(top, bottom, height, 36, 1, open),
      new MeshStandardMaterial({ color, roughness: .38 }));
    m.castShadow = m.receiveShadow = true;
    m.position.y = y;
    parent.add(m);
    return m;
  }
  const coaster = cylinder(service, .073, .073, .007, 0x683d2c, .0035);
  coaster.position.set(.164 * side, .7935, -.142 * side);
  cylinder(mug, .042, .037, .092, i ? 0xe8b777 : 0x216863, 0, true);
  cylinder(mug, .042, .042, .004, 0xeac18c, .044);
  cylinder(mug, .038, .038, .002, 0x452418, .046);
  cylinder(mug, .0387, .0385, .004, 0xdfba81, -.026);
  service.add(mug);
  cups.push({ mug, coaster });
}
function serve() {
  const state = coffee(id, time);
  for (const [i, { mug, coaster }] of cups.entries()) {
    const cup = state.cups.find(p => p.role === i);
    mug.visible = !!cup;
    coaster.visible = id !== "sip" || i === 1;
    if (cup) {
      const [x, y, z, tilt] = cup.pos;
      mug.position.set(x, y, z);
      mug.rotation.z = tilt;
    }
  }
}

const station = new Group(), bench = new Group(), rack = new Group(), tray = new Group();
const batch = [];
room.add(station);
station.add(bench, rack, tray);
rack.position.z = stationZ;
coffeeStation((key, size, pos, tint) => box(size, pos, tint, {bench, rack, tray}[key]));
cafeTable(bench, false, trayRestY - trayThickness, true);
disc(tray, trayRadius, trayThickness, -trayThickness / 2, 0x353a3b);
rim(tray, trayRadius - .006, .006, .004, 0x14181a);
rim(tray, trayRadius - .001, .0018, -.009, 0xcb9555);
for (const [i, [x,z]] of servingSlots.entries()) {
  const body = new Group();
  station.add(body);
  function piece(parent, r, lower, h, tint, y, open = false) {
    const mesh = new Mesh(new CylinderGeometry(r, lower, h, 32, 1, open),
      new MeshStandardMaterial({ color: tint, roughness: .39 }));
    mesh.position.y = y;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const color = [0x216863, 0xe8b777, 0xa7563e, 0x496484][i];
  const wall = piece(body,.042,.037,.092,color,0,true);
  const lip = piece(body,.042,.042,.004,0xeac18c,.044,true);
  const foot = piece(body,.037,.037,.003,color,-.044);
  const waterWall = new MeshStandardMaterial({color:0xb7e8ed,transparent:true,opacity:.26,
    depthWrite:false,roughness:.16});
  const coffeeWall = wall.material;
  const volume = piece(body,.036,.035,1,0x5594a5,0,true);
  const liquid = piece(body,.037,.037,.002,0x4c2916,0);
  const flow = piece(station,.003,.003,1,0x6d371b,0);
  flow.position.set(x,0,z + stationZ);
  function setDrink(water) {
    wall.material = water ? waterWall : coffeeWall;
    lip.material.color.setHex(water ? 0xd2f6fd : 0xeac18c);
    foot.material.color.setHex(water ? 0x79a5af : color);
    liquid.material.color.setHex(water ? 0xa3e1ef : 0x4c2916);
    flow.material.color.setHex(water ? 0x80d6ed : 0x6d371b);
  }
  batch.push({ body, liquid, flow, volume, setDrink });
}
function updateService(state) {
  tray.position.set(...state.tray);
  rack.position.y = state.spout;
  rack.position.x = state.slide;
  for (const [i, { body, liquid, flow, volume, setDrink }] of batch.entries()) {
    const cup = state.cups[i];
    body.visible = !!cup;
    flow.visible = !!cup?.pouring;
    if (!cup) continue;
    const [x,y,z] = cup.pos;
    body.position.set(x,y,z);
    const water = state.drink === "water";
    setDrink(water);
    volume.visible = water && cup.fill > 0;
    volume.scale.y = .071 * cup.fill;
    volume.position.y = -.041 + volume.scale.y / 2;
    liquid.visible = cup.fill > 0;
    liquid.position.y = -.041 + .071 * cup.fill;
    const surface = y + liquid.position.y;
    flow.position.y = (surface + state.spout) * .5;
    flow.scale.y = state.spout - surface;
  }
}

box([14, .05, 14], [0, -.035, 0], 0x94694b);
box([3.65, .01, 2.12], [0, -.005, .23], 0xc6b293);
box([10, 4, .08], [0, 2, -2.26], 0x91a49d);
box([10, .11, .04], [0, .055, -2.2], 0x374d49);
for (let i = 0; i < 10; i++) box([.055, 4, .04], [-2.1 + i * .09, 2, -2.2], 0x845d40);
box([1.3, .94, .045], [.5, 1.58, -2.2], 0x544232);
box([1.24, .88, .03], [.5, 1.58, -2.164], 0xffeac6);
for (const [y, c] of [[1.84, 0xe8aa74], [1.58, 0x4f827d], [1.32, 0x235051]])
  box([1.11, .26, .018], [.5, y, -2.14], c);

let id, actors = [], time = 0, playing = false, speed = 1, serial = 0, last = 0;
let angle = 0, tilt = 0, view = 0, drag, dirty = true, audio, sound = false, buffer;
const cache = new Map();
const sofaProps = createSofaProps(room);
let couch, homeZ;
function placeSofa() {
  if (!couch) return;
  couch.visible = id!=="thankCook"&&id!=="lastPiece"&&id!=="raiseGlass"&&id!=="mealTalk"&&id!=="dishPass" && id!=="napkin" && id!=="bite" && id!=="portion" && id!=="packLeftovers" && !standingTakes[id] && id !== "service" && id!=="cookTogether" && id!=="dinnerCall" && !lateTakes[id];
  couch.position.z = sofaTakes[id] ? 0 : homeZ;
}
const sofaReady = loadSofa().then(sofa => {
  sofa.traverse(m => { if (m.isMesh) m.receiveShadow = m.castShadow = true; });
  couch = sofa;
  homeZ = couch.position.z;
  placeSofa();
  room.add(sofa);
  dirty = true;
  return "Loft 13 sofa";
}, error => "Sofa unavailable • " + error.message);

function actor(name,row=0) {
  const key = row ? name+row : name;
  if (!cache.has(key)) {
    cache.set(key, loadHero(name).then(model => {
      if(row) {
        const tone = (name==="Dorian" ? [0,0x839e9b,0xb99675] : [0,0x82a5b4,0xbf8b9f])[row];
        model.root.traverse(m=>{
          if(!m.isMesh || !m.material || Array.isArray(m.material)) return;
          if(/hair|shirt|pants|collar|corset|cloth|trim/i.test(m.name+" "+m.material.name)) {
            m.material=m.material.clone();
            m.material.color?.multiply(new Color(tone));
          }
        });
      }
      const stage = new Group();
      stage.add(model.root);
      model.root.traverse(m => { if (m.isMesh) m.castShadow = true; });
      return { name, model, stage, row, rig: bindPartner(stage, model.root, name === "Dorian" ? 0 : 1) };
    }).catch(error => { cache.delete(key); throw error; }));
  }
  return cache.get(key);
}
let focusJoint=null;
function setView(index) {
  focusJoint=null;
  view = index;
  [angle, tilt] = [[id === "sip" ? -.64 : id === "toast" ? -.35 : id === "chair" ? -.5 : id === "dap" ? -.28 : .1, id === "showdown" ? .59 : id === "toast" ? .32 : .19],
    [id === "sip" ? -2.66 : -.23, id === "showdown" ? .86 : cupTakes[id] ? .47 : .26],
    [0, .04], [0, 1.56], [.22, .15], [1.12, .085], [-1.12, .085]][index];
  if(id==="burnt" || id==="reheat" || id==="hotDish" || id==="ovenCheck" || id==="oven" || id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="taste" || id==="season" || id==="batter" || id==="measure" || id==="produce" || id==="sandwich"){
    [angle,tilt]=[[-.47,.25],[-.54,.49],[.48,.18],[0,1.52],[-.43,.15],[1,.12],[-1,.12]][index];
    if((id==="taste" || id==="season") && index===1)[angle,tilt]=[1.44,.36];
    if((id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="measure" || id==="batter") && index===1)[angle,tilt]=[1.57,.65];
    if(id==="burnt")[angle,tilt]=[[.68,.14],[1.56,.12],[-.18,.1],[0,1.52],[.75,.12],[1.12,.085],[-1.12,.085]][index];
    if(id==="reheat")[angle,tilt]=[[-.56,.27],[-.91,.39],[-.08,.12],[0,1.52],[-.53,.15],[-1,.12],[-1,.12]][index];
    if(id==="hotDish")[angle,tilt]=[[-.34,.36],[-.64,.69],[-.08,.14],[0,1.52],[-.43,.15],[-1,.12],[-1,.12]][index];
    if(id==="ovenCheck")[angle,tilt]=[[.09,.12],[-.92,.25],[-.35,.18],[0,1.52],[-.23,.11],[.91,.09],[.91,.09]][index];
    if(id==="oven")[angle,tilt]=[[-.34,.36],[-.65,.87],[-.08,.14],[0,1.52],[-.43,.15],[-1,.12],[-1,.12]][index];
    if(basinHero.value==="Vesper")angle+=Math.PI;
  } else if (fridgeTakes[id]) {
    [angle,tilt]=[[-2.25,.16],[-.65,.58],[-.46,.12],[0,1.54],[-2.51,.13],[2.75,.1],[2.75,.08]][index];
    if(basinHero.value==="Vesper")angle+=Math.PI;
  } else if (basinTakes[id]) {
    [angle,tilt]=[[-.48,.29],[-.25,.74],[.44,.14],[0,1.56],[-.49,.18],[0,.1],[-1.12,.1]][index];
    if(basinTakes[id]?.mirror){
      const near=basinHero.value==="Dorian"?1.99:1.14;
      [angle,tilt]=[[near,.064],[id==="collar"?-1.83:id==="makeup"?-2.27:.42,.15],[Math.PI-near,.08],[0,1.56],[near,.12],[-1.31,.04],[-1.31,.04]][index];
    }
    if(id==="brush" && index===1) [angle,tilt]=[-.6,.15];
    if(basinHero.value==="Dorian") angle+=Math.PI;
  }
  if(id==="dishPass"||id==="mealTalk"||id==="raiseGlass"||id==="lastPiece"||id==="thankCook")[angle,tilt]=[[-.32,.26],[.28,.49],[2.83,.29],[0,1.56],[-.28,.16],[1.6,.1],[-1.6,.1]][index];
  if (id==="refill") {
    [angle,tilt]=[[-.26,.23],[.38,.32],[Math.PI,.14],[0,1.56],[-.22,.16],[1,.08],[-1.18,.08]][index];
  } else if (tableTakes[id]) {
    [angle,tilt]=[[-.39,.24],[-2.77,.36],[0,.08],[0,1.56],[-.24,.18],[1,.08],[-1.18,.08]][index];
    if(basinHero.value==="Dorian")angle+=Math.PI;
  }
  if(id==="unloadDishwasher"||id==="loadDishwasher"||id==="rinseCup"||id==="washDishes"||id==="carryDishes"||id==="scrapeScraps"||id==="setPlaces"||id==="clearTable"||id==="stackPlates"){
    [angle,tilt]=[[-.63,.27],[1.57,.55],[.54,.19],[0,1.54],[-1.43,.12],[1,.1],[1,.1]][index];
    if((id==="unloadDishwasher"||id==="loadDishwasher"||id==="rinseCup"||id==="washDishes")&&index===1)[angle,tilt]=[.88,.66];
    if(basinHero.value==="Vesper")angle+=Math.PI;
  }
  if(id==="dinnerCall")[angle,tilt]=[[2.89,.24],[2.89,.18],[-.25,.19],[0,1.54],[2.82,.12],[1.34,.1],[-1.34,.1]][index];
  if(id==="cookTogether")[angle,tilt]=[[1.28,.23],[1.57,.55],[-1.32,.3],[0,1.54],[-1.43,.12],[1.4,.12],[1.4,.12]][index];
  if (id === "service" && view < 5) {
    [angle, tilt] = [[-.66,.224], [-.54,.38], [0,.06], [0,1.56], [-.85,.18]][view];
  }
  if (sofaTakes[id]) {
    [angle,tilt] = [[-.28,.24],[3.1,1.44],[1.38,.32],[0,1.56],[-.28,.19],[.53,.12],[-.44,.12]][index];
  }
  if(id==="supper") {
    [angle,tilt]=[[-.39,.326],[takes[id].entry===1?-1.66:-1.4,.645],[1.57,.24],[0,1.56],[.41,.41],[1.12,.1],[-1.12,.1]][index];
  } else if(id==="bedside" || id==="sleep") {
    const s=takes[id].side;
    [angle,tilt]=[[s*.76,.47],[s*.41,1.34],[s*1.55,.32],[0,1.56],[s*.63,.44],[s*.16,1.5],[s*1.32,.68]][index];
  }
  Array.from($("views").children).forEach((b, i) => b.setAttribute("aria-pressed", String(i === view)));
  dirty = true;
}
function resize() {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  dirty = true;
}
new ResizeObserver(resize).observe(canvas);
function positionCamera() {
  backdrop.visible = Math.cos(angle) >= 0;
  const aspect = canvas.clientWidth / canvas.clientHeight;
  if(focusJoint && actors[focusJoint.index]){
    const focus=actors[focusJoint.index];
    for(const actor of actors) actor.stage.visible=true;
    const at=focus.rig.inspectionPoint(focusJoint.part);
    const half=Math.max(.309,.401/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(at.x+4*Math.sin(angle)*Math.cos(tilt),at.y+4*Math.sin(tilt),at.z+4*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(at);
    camera.updateProjectionMatrix();
    return;
  }
  const face = view >= 5 && actors.length ? actors.at(view === 5 ? 0 : lateTakes[id] ? 1 : -1) : null;
  // In a close-up, avoid blocking the selected face with its partner.
  for (const actor of actors) actor.stage.visible = !face || face === actor;
  if (face) {
    const at = face.rig.faceCenter();
    const half = Math.max(.197, .214 / aspect);
    Object.assign(camera, { top: half, bottom: -half, left: -half * aspect, right: half * aspect });
    camera.position.set(at.x + 4 * Math.sin(angle) * Math.cos(tilt), at.y + 4 * Math.sin(tilt),
      at.z + 4 * Math.cos(angle) * Math.cos(tilt));
    camera.lookAt(at);
    camera.updateProjectionMatrix();
    return;
  }
  if(id==="carryDishes"){
    const side=basinHero.value==="Vesper"?-1:1,q=carryDishesState(time,takes[id]),s=takes[id].side;
    const [x,y,z,h,w]=view===1?[q.plate.x,q.plate.y+.07,q.plate.z,.31,.50]:view===3?[.42,.85,s*.44,.82,1.12]:[.31,.93,s*.44,1.04,1.18];
    const half=Math.max(h,w/aspect);Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(side*x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),side*z+6*Math.cos(angle)*Math.cos(tilt));camera.lookAt(side*x,y,side*z);camera.updateProjectionMatrix();return;
  }
  if(id==="unloadDishwasher"||id==="loadDishwasher"||id==="rinseCup"||id==="washDishes"||id==="scrapeScraps"||id==="clearTable"||id==="stackPlates"){
    const side=basinHero.value==="Vesper"?-1:1,q=(id==="loadDishwasher"||id==="unloadDishwasher")?{plate:{x:.43,y:.87,z:.13}}:id==="rinseCup"?{plate:{x:.43,y:1.0,z:.10}}:id==="washDishes"?{plate:{x:.43,y:.87,z:0}}:id==="scrapeScraps"?{plate:{x:.46,y:.83,z:0}}:clearTableState(time,takes[id]),detail=view===1;
    const [x,y,z,h,w]=detail?[q.plate.x,q.plate.y+.06,q.plate.z,.30,.46]:view===3?[.48,.83,0,.64,.75]:[.31,.93,0,.99,1.04];
    const half=Math.max(h,w/aspect);Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(side*x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),side*z+6*Math.cos(angle)*Math.cos(tilt));camera.lookAt(side*x,y,side*z);camera.updateProjectionMatrix();return;
  }
  if(id==="setPlaces"){
    const side=basinHero.value==="Vesper"?-1:1,tb=tablePosition(takes[id]);
    const [x,y,z,h,w]=view===1?[.41,1.04,0,.30,.47]:view===3?[tb.x,.85,tb.z,.8,tb.halfLength+.55]:view===4?[.14,.94,0,1.05,1.2]:[.4,.97,0,.95,1.1];
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(side*x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),side*z+6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(side*x,y,side*z);camera.updateProjectionMatrix();return;
  }
  if(id==="dinnerCall"){
    const full=view===4,over=view===3;
    const [y,z,h,w]=view===1?[1.19,0,.47,1.02]:over?[.82,.91,1.48,1.55]:full?[.94,.59,1.03,1.46]:[1.02,.55,1.02,1.46];
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),z+6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(0,y,z);camera.updateProjectionMatrix();return;
  }
  if(id==="cookTogether"){
    const [x,y,z,h,w]=view===1?[.34,1.09,0,.44,1.08]:view===3?[.36,.91,0,.96,1.45]:view===4?[.16,.94,0,1.05,1.42]:[.28,1.01,0,.94,1.42];
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),z+6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,z);camera.updateProjectionMatrix();return;
  }
  if(id==="thankCook"){
    const q=thankCookState(time,takes[id]),focus=q.people.find(p=>p.gesture>0)??q.people[takes[id].sender],detail=view===1;
    const x=detail?(focus.role?.43:-.43):0,y=detail?1.06:.87,h=detail?.38:view===3?.78:.94,w=detail?.52:1.13;
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,0);camera.updateProjectionMatrix();return;
  }
  if(id==="lastPiece"){
    const q=lastPieceState(time,takes[id]),detail=view===1;
    const x=detail?q.worldCenter[0]:0,z=detail?q.worldCenter[2]:0,y=detail?.91:.87,h=detail?.32:view===3?.78:.94,w=detail?.54:1.13;
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),z+6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,z);camera.updateProjectionMatrix();return;
  }
  if(id==="raiseGlass"){
    const x=view===1?(takes[id].lead?.27:-.27):0,y=view===1?1.02:.87,h=view===1?.36:view===3?.78:.94,w=view===1?.56:1.13;
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,0);camera.updateProjectionMatrix();return;
  }
  if(id==="mealTalk"){
    const q=mealTalkState(time,takes[id]),focus=q.people.find(p=>p.speaking>0)??q.people.find(p=>p.eating)??q.people[takes[id].lead];
    const side=focus.role?1:-1,detail=view===1;
    const x=detail?side*.43:0,y=detail?1.10:.87,h=detail?.40:view===3?.78:.94,w=detail?.47:1.13;
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,0);camera.updateProjectionMatrix();return;
  }
  if(id==="dishPass"){
    const [y,h,w]=view===1?[.91,.34,.66]:view===3?[.80,.78,1.10]:[.87,.94,1.13];
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(0,y,0);camera.updateProjectionMatrix();return;
  }
  if (tableTakes[id]) {
    const paired=id==="refill", side=paired || basinHero.value==="Dorian"?-1:1;
    const packed=view===1&&id==="packLeftovers"?packLeftoversState(time,takes[id]):null;
    const bite=view===1&&(id==="bite"||id==="napkin")?(id==="napkin"?napkinState:biteState)(time,basinHero.value==="Vesper"?1:0,takes[id]):null;
    const [x,y,z,h,w]=packed?[packed.center[0],packed.center[1]+.035,packed.center[2],.255,.39]:bite ? [bite.center[0],bite.center[1]+.025,bite.center[2],.255,.39] : paired ? (view===1?[.105,.962,-.1,.274,.39]:[0,.84,0,view===4?.94:.72,1.06])
      : view===1?[.17,.953,-.12,.255,.39]:view===4?[.39,.74,0,.94,.95]:[.375,.945,0,.65,.78];
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(side*x+6*Math.sin(angle)*Math.cos(tilt),y+6*Math.sin(tilt),side*z+6*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(side*x,y,side*z);
    camera.updateProjectionMatrix();
    return;
  }
  if (lateTakes[id] || standingTakes[id]) {
    const side=basinHero.value==="Vesper"?-1:1;
    const brush=id==="brush" && view===1 ? brushProp(time,side===1?0:1).center : null;
    const pull=fridgeTakes[id] && view===1 ? fridgeState(id,time) : null;
    // Follow the free hand from the shelf to the landing spot, then back to the pull.
    const food=pull?.food;
    const follow=food?Math.max(0,Math.min(1,(time-2.58)/.78,(9.12-time)/.91)):0;
    const weight=follow*follow*(3-2*follow);
    // Orbit past the open panel for a clear view of the jar and fingers.
    const yaw=angle-weight*(1.75+.54*(food?.carry??0))+
      (id==="groceries" && food ? .19*weight*(1-food.carry) : 0);
    const fruit=id==="produce" && view===1 ? produceState(time) : null;
    const bread=id==="sandwich" && view===1 ? sandwichState(time) : null;
    const [x,y,z,h,w]=bread ? [bread.x*side,bread.y+.04,0,.237,.329]
      : fruit ? [fruit.x*side,fruit.y+.04,fruit.z*side,.244,.327]
      : id==="burnt" && view===1 ? [.20*side,side===1?1.41:1.31,.18*side,.40,.52]
      : id==="reheat" && view===1 ? [.45*side,1.10,.17*side,.31,.39]
      : id==="hotDish" && view===1 ? [.53*side,1.016,0,.36,.487]
      : id==="ovenCheck" && view===1 ? [.63*side,1.115,0,.361,.50]
      : id==="oven" && view===1 ? [.521*side,1.061,0,.357,.479]
      : id==="plate" && view===1 ? [.51*side,.96,0,.346,.46]
      : id==="drain" && view===1 ? [.44*side,.99,0,.334,.46]
      : id==="boil" && view===1 ? [.401*side,1.012,.054*side,.302,.425]
      : id==="flip" && view===1 ? [.411*side,1.03,0,.325,.42]
      : id==="seal" && view===1 ? [.401*side,1.03,-.023*side,.258,.38]
      : id==="taste" && view===1 ? tasteView(time,side)
      : id==="season" && view===1 ? [.414*side,1.075,-.042*side,.264,.353]
      : id==="batter" && view===1 ? [.4*side,1.04,0,.245,.375]
      : id==="measure" && view===1 ? [.4*side,.99,0,.31,.48]
      : (id==="burnt" || id==="reheat" || id==="hotDish" || id==="ovenCheck" || id==="oven" || id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="taste" || id==="season" || id==="batter" || id==="measure" || id==="produce" || id==="sandwich") ? [.3*side,view===4?.96:1.23,.06*side,view===4?1.1:.74,.81]
      : food ? [side*(pull.x+(food.x-pull.x)*weight),
      1.3+(food.y+.08-1.3)*weight,side*(pull.z+(food.z-pull.z)*weight),.315,.422]
      : pull ? [side*pull.x,1.3,side*pull.z,.282,.38]
      : fridgeTakes[id] ? [.35*side,view===4?1.06:1.32,.055*side,view===4?1.21:.74,.91]
      : brush ? [side*brush[0],brush[1]+.035,side*brush[2],.245,.302]
      : basinTakes[id]?.mirror && (view===0 || view===2) ? [.69*side,1.458,0,.615,.874]
      : basinTakes[id]?.mirror && view===4 ? [.55*side,.986,0,1.124,.824]
      : id==="collar" && view===1 ? [.14*side,side===1?1.435:1.335,0,.287,.382]
      : id==="makeup" && view===1 ? [.20*side,basinHero.value==="Dorian"?1.54:1.44,0,.31,.34]
      : basinTakes[id]?.mirror && view===1 ? [.184*side,1.325,0,.478,.519]
      : (id==="rinse" || id==="facewash") && view===1 ? [.31*side,1.25,0,.402,.37]
      : basinTakes[id] ? view===1 ? [.385*side,1.04,0,.308,.405]
      : [.23*side,view===4?.92:1.21,0,view===4?1.06:.736,.75] : lateCamera(id,time,takes[id],view);
    const half=Math.max(h,w/aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+6*Math.sin(yaw)*Math.cos(tilt),y+6*Math.sin(tilt),z+6*Math.cos(yaw)*Math.cos(tilt));
    camera.lookAt(x,y,z);
    camera.updateProjectionMatrix();
    return;
  }
  if (id === "service") {
    const s = coffeeService(takes.service, time);
    const hands = view === 1, full = view === 4;
    const u = Math.max(0,Math.min(1,(s.t-9.9)/2.2));
    const seated = u*u*(3-2*u);
    const [x,y,z] = hands ? s.tray : [0,.93,-.54*(1-seated)];
    const center = y + (hands ? .15 : 0);
    const half = Math.max(hands ? .416 : full ? 1.17 : 1.025-.29*seated,
      (hands ? .64 : full ? 1.52 : 1.52-.48*seated) / aspect);
    Object.assign(camera, { top: half, bottom: -half, left: -half * aspect, right: half * aspect });
    camera.position.set(x + 6 * Math.sin(angle) * Math.cos(tilt), center + 6 * Math.sin(tilt), z + 6 * Math.cos(angle) * Math.cos(tilt));
    camera.lookAt(x, center, z);
    camera.updateProjectionMatrix();
    return;
  }
  if (sofaTakes[id]) {
    const s=sofaAction(id,time), hands=view===1, full=view===4;
    const [x,y,z]=hands ? [s.center[0],s.center[1],s.center[2]+sofaDepth] : [0,full ? .7 : .884,.235];
    const half = Math.max(hands ? .222 : full ? .85 : .514, (hands ? .325 : full ? 1.26 : s.solo ? .535 : .765) / aspect);
    Object.assign(camera,{top:half,bottom:-half,left:-half*aspect,right:half*aspect});
    camera.position.set(x+5*Math.sin(angle)*Math.cos(tilt), y+5*Math.sin(tilt), z+5*Math.cos(angle)*Math.cos(tilt));
    camera.lookAt(x,y,z);
    camera.updateProjectionMatrix();
    return;
  }
  const solo = id === "chair", dining = !!diningTakes[id];
  const center = id === "sip" ? .43 : solo ? .69 : 0;
  const height = cupTakes[id] ? view === 1 ? .99 : view === 4 ? .72 : .91 : dining ? (view === 1 ? .9 : id === "talk" ? .72 : .816) : view === 1 ? (id === "five" ? 1.45 : 1.19) : view === 4 ? .95 : 1.22;
  const size = cupTakes[id] ? (view === 1 ? [.68, id === "sip" ? .86 : 1.12]
    : [view === 4 ? 1.91 : 1.41, id === "sip" ? 1.32 : 2.24]) : dining ? [view === 1 ? .97 : view === 4 ? 2.29 : id === "talk" ? 1.72 : 2.08,
    solo ? 1.76 : view === 1 ? 2.19 : view === 4 ? 3.12 : 2.7] : [[1.54, id === "dap" ? 2.52 : 1.82], [1, 1.22], [1.53, 2.31],
    [1.74, 2.35], [2.16, 2.68]][view];
  const half = Math.max(size[0], size[1] / aspect) / 2;
  Object.assign(camera, { top: half, bottom: -half, left: -half * aspect, right: half * aspect });
  camera.position.set(center + 6 * Math.sin(angle) * Math.cos(tilt), height + 6 * Math.sin(tilt), 6 * Math.cos(angle) * Math.cos(tilt));
  camera.lookAt(center, height, 0);
  camera.updateProjectionMatrix();
}
function run(on) {
  playing = on && actors.length > 0;
  $("play").textContent = playing ? "Pause" : "Play";
  last = performance.now();
  dirty = true;
}
function seek(to) {
  run(false);
  time = Math.min(takes[id].duration, Math.max(0, to));
}
function setTimeline(take) {
  $("seek").max = take.duration;
  $("marks").replaceChildren();
  for (const [t, name] of take.cues) {
    const b = document.createElement("button");
    b.textContent = name + " · " + t.toFixed(2) + " s";
    b.onclick = () => seek(t);
    $("marks").append(b);
  }
}
function updateScore() {
  const { names, score, phase } = matchStatus(takes.showdown, time);
  const values = { left: names[0], score: score.join(" – "), right: names[1] };
  for (const [key, value] of Object.entries(values)) {
    if ($(key).textContent !== value) $(key).textContent = value;
  }
  return phase;
}
async function select(key,review=false) {
  if(!review)checks.reset();
  const request = ++serial;
  run(false);
  for (const a of actors) room.remove(a.stage);
  actors = [];
  id = key;
  time = 0;
  $("partner").hidden = id !== "dap";
  if (id === "service") {
    const drink = $("drink").value;
    takes.service = serviceTake(Number($("quantity").value), "brew", drink);
    $("brew").textContent = drink === "water" ? "Fill again" : "Brew again";
    $("pass").textContent = drink === "water" ? "Offer Vesper water" : "Offer Vesper a cup";
  }
  if(id==="thankCook")takes.thankCook=thankCookTake(Number($("dishSender").value),$("dishReply").value);
  if(id==="lastPiece")takes.lastPiece=lastPieceTake(Number($("dishSender").value),$("dishReply").value);
  if(id==="raiseGlass")takes.raiseGlass=raiseGlassTake(Number($("dishSender").value),$("dishReply").value);
  if(id==="mealTalk")takes.mealTalk=mealTalkTake(Number($("dishSender").value),$("dishReply").value);
  if(id==="dishPass")takes.dishPass=passDishTake(Number($("dishSender").value),$("dishReply").value);
  if(id==="bite")takes.bite=biteTake($("portionKind").value);
  if(id==="packLeftovers")takes.packLeftovers=packLeftoversTake($("portionKind").value);
  if(id==="portion")takes.portion=portionTake($("portionKind").value);
  if(id==="refill")takes.refill=refillTake();
  if(id==="carryDishes")takes[id]=carryDishesTake(Number($("clearSide").value));
  if(id==="clearTable"||id==="stackPlates")takes[id]=(id==="stackPlates"?stackPlatesTake:clearTableTake)(Number($("clearSide").value));
  if(id==="setPlaces")takes.setPlaces=setPlacesTake(Number($("settingSize").value),Number($("settingSlot").value));
  if(id==="dinnerCall")takes.dinnerCall=dinnerCallTake(Number($("callSize").value),Number($("callHost").value),$("callReply").value);
  if(id==="cookTogether")takes.cookTogether=cookTogetherTake($("cookRoles").value==="swap",$("cookReply").value);
  basinHero.hidden=!standingTakes[id] && !tableTakes[id]?.solo;
  const take = takes[id], second = (standingTakes[id] || tableTakes[id]?.solo)?basinHero.value:id === "dap" ? $("partner").value : "Vesper";
  const bedroom = id==="bedside" || id==="sleep";
  choices.hidden=id!=="thankCook"&&id!=="lastPiece"&&id!=="raiseGlass"&&id!=="mealTalk"&&id!=="dishPass"&&id!=="bite"&&id!=="portion"&&id!=="packLeftovers"&&!lateTakes[id]&&id!=="cookTogether"&&id!=="setPlaces"&&id!=="carryDishes"&&id!=="clearTable"&&id!=="stackPlates"&&id!=="dinnerCall";
  $("dishControls").hidden=id!=="thankCook"&&id!=="lastPiece"&&id!=="raiseGlass"&&id!=="mealTalk"&&id!=="dishPass";
  $("dishSender").parentElement.firstChild.textContent=id==="mealTalk"||id==="raiseGlass"?"Lead ":id==="thankCook"?"Diner ":"Sender ";
  $("portionControls").hidden=id!=="portion"&&id!=="bite"&&id!=="packLeftovers";
  $("callControls").hidden=id!=="dinnerCall";
  $("clearControls").firstChild.textContent=id==="carryDishes"?"Sink ":"Collection tray ";
  $("clearControls").hidden=id!=="carryDishes"&&id!=="clearTable"&&id!=="stackPlates";
  $("settingControls").hidden=id!=="setPlaces";
  $("cookPairControls").hidden=id!=="cookTogether";
  $("party").hidden=id!=="supper";
  $("entry").hidden=!bedroom;
  reserved?.release();
  reserved=null;
  if(id==="supper"){
    take.places=Number($("places").value);
    const blocked=$("aisle").value==="blocked";
    const near=take.places>2 && blocked ? [0,1] : [];
    reserved=reserveEnd(take.places,occupied,new Set(near));
    if(!reserved)throw new Error("No available end seat");
    take.slot=reserved.index;
    take.entry=blocked?-1:1;
  }
  if(bedroom)take.side=Number($("edge").value);
  station.visible = id === "service";
  placeSofa();
  $("order").hidden = !station.visible && id!=="refill";
  for(const el of $("order").querySelectorAll("label,#brew"))el.hidden=id==="refill";
  for(const key of serviceButtons)$(key).hidden=true;
  $("available").textContent="";
  service.visible = !!cupTakes[id];
  service.getObjectByName("one").visible = !!take.solo;
  service.getObjectByName("two").visible = !take.solo;
  $("views").children[5].hidden = !!take.solo;
  $("views").children[6].textContent = second + " face";
  soloChair.visible = id === "chair";
  dinner.visible = !!diningTakes[id] && !take.solo;
  $("sound").hidden = id !== "dap";
  $("cast").textContent = take.solo ? second.toUpperCase() : "DORIAN + " + second.toUpperCase();
  $("title").textContent = take.title;
  setTimeline(take);
  $("match").hidden = id !== "showdown";
  $("newMatch").disabled = true;
  if (id === "showdown") updateScore();
  $("phase").textContent = "Loading the actors…";
  $("assets").textContent = "Checking installed models…";
  $("assets").className = "";
  $("play").disabled = $("again").disabled = true;
  for (const b of $("takes").children) b.setAttribute("aria-pressed", String(b.dataset.id === id));
  setView(0);
  try {
    if(id==="thankCook"){
      const offer=thankingCook.offer(take);
      reserved=offer?.[take.reply](thankCookHeroes[1-take.sender]);
      if(!reserved)throw new Error("Cook, diner or table unavailable");
    }
    if(id==="lastPiece"){
      const offer=lastPieces.offer(take);
      reserved=offer?.[take.reply](lastPieceHeroes[1-take.sender]);
      if(!reserved)throw new Error("Last piece, recipient, plate or table unavailable");
    }
    if(id==="raiseGlass"){
      const offer=raisingGlasses.offer(take);
      reserved=offer?.[take.reply](glassHeroes[1-take.lead]);
      if(!reserved)throw new Error("Glass, partner or table unavailable");
    }
    if(id==="mealTalk"){
      const offer=mealTalking.offer(take);
      reserved=offer?.[take.reply](mealHeroes[1-take.lead]);
      if(!reserved)throw new Error("Meal, partner or table unavailable");
    }
    if(id==="dishPass"){
      const offer=dishPassing.offer(take);
      reserved=offer?.[take.reply](dishHeroes[1-take.sender]);
      if(!reserved)throw new Error("Dish, recipient or table unavailable");
    }
    if(id==="napkin"){
      reserved=napkins.reserve(take,second);
      if(!reserved)throw new Error("Napkin, place setting or seat unavailable");
    } else if(id==="bite"){
      reserved=biting.reserve(take,second);
      if(!reserved)throw new Error("Personal plate, food or seat unavailable");
    } else if(id==="packLeftovers"){
      reserved=packing.reserve(take,second);
      if(!reserved)throw new Error("Leftover dish, open food box or seat unavailable");
    } else if(id==="portion"){
      reserved=portions.reserve(take,second);
      if(!reserved)throw new Error("Serving dish or seat unavailable");
    } else if(tableTakes[id]){
      reserved=pouring.reserve(id,id==="refill"?"Dorian":second);
      if(!reserved)throw new Error("Tea setting occupied or incomplete");
    }
    if(id==="unloadDishwasher"){
      // Starts after a completed cycle in this isolated preview, not in the live inventory.
      reserved=unloadingDishwasher.reserve(second,{clean:true,cycleComplete:true});
      if(!reserved)throw new Error("Clean cup, open rack or empty counter unavailable");
    }
    if(id==="loadDishwasher"){
      reserved=loadingDishwasher.reserve(second);
      if(!reserved)throw new Error("Used cup or open dishwasher slot unavailable");
    }
    if(id==="rinseCup"){
      reserved=rinsingCup.reserve(second);
      if(!reserved)throw new Error("Cup, sink or water unavailable");
    }
    if(id==="washDishes"){
      reserved=washingDishes.reserve(second);
      if(!reserved)throw new Error("Plate, sink, sponge or water unavailable");
    }
    if(id==="carryDishes"){
      reserved=carrying.reserve(take,second);
      if(!reserved)throw new Error("Used plate, sink, drainboard or route unavailable");
    }
    if(id==="scrapeScraps"){
      reserved=scraping.reserve(take,second);
      if(!reserved)throw new Error("Used plate, scraper or scrap caddy unavailable");
    }
    if(id==="clearTable"||id==="stackPlates"){
      reserved=clearing.reserve(take,second);
      if(!reserved)throw new Error("Used plate, collection tray or table unavailable");
    }
    if(id==="setPlaces"){
      reserved=settings.reserve(take,second);
      if(!reserved)throw new Error("Place setting or chair unavailable");
    }
    if(id==="dinnerCall"){
      const offer=dinnerCall.offer(take);
      reserved=offer?.[take.reply](dinnerHeroes[1-take.host]);
      if(!reserved)throw new Error("Dinner table or guest unavailable");
    }
    if(id==="cookTogether"){
      const offer=togetherCooking.offer("Dorian",take);
      reserved=offer?.[take.reply]("Vesper");
      if(!reserved)throw new Error("Shared island or utensils unavailable");
    }
    if(id==="burnt"){
      reserved=burntReaction.reserve(second);
      if(!reserved)throw new Error("Burnt meal or skillet unavailable");
    }
    if(id==="reheat"){
      reserved=reheating.reserve(second);
      if(!reserved)throw new Error("Microwave or meal unavailable");
    }
    if(id==="hotDish"){
      reserved=unloading.reserve(second);
      if(!reserved)throw new Error("Oven, tray, oven mitts or trivet unavailable");
    }
    if(id==="oven" || id==="ovenCheck"){
      reserved=(id==="oven"?oven:inspection).reserve(second);
      if(!reserved)throw new Error("Oven, rack or dish unavailable");
    }
    if(id==="plate"){
      reserved=plating.reserve(second);
      if(!reserved)throw new Error("Griddle, pancake or plate unavailable");
    }
    if(id==="drain"){
      reserved=draining.reserve(second);
      if(!reserved)throw new Error("Sink, rack or straining pot unavailable");
    }
    if(id==="boil"){
      reserved=boiling.reserve(second);
      if(!reserved)throw new Error("Cooktop, dial, pot or water unavailable");
    }
    if(id==="flip"){
      reserved=flipping.reserve(second);
      if(!reserved)throw new Error("Cooktop, pan or pancake unavailable");
    }
    if(id==="seal"){
      reserved=sealing.reserve(second);
      if(!reserved)throw new Error("Island, container or sealing lid unavailable");
    }
    if(id==="taste" || id==="season"){
      reserved=(id==="taste"?tasting:seasoning).reserve(second);
      if(!reserved)throw new Error(id==="taste"?"Tasting spoon, sample or seasoning station unavailable":"Island, dish or pepper mill unavailable");
    }
    if(id==="batter"){
      reserved=mixing.reserve(second);
      if(!reserved)throw new Error("Island, bowl, whisk or batter unavailable");
    }
    if(id==="measure"){
      reserved=weighing.reserve(second);
      if(!reserved)throw new Error("Island, scale or peppers unavailable");
    }
    if(id==="sandwich"){
      reserved=sandwiches.reserve(second);
      if(!reserved)throw new Error("Board occupied or sandwich ingredients missing");
    }
    if(id==="produce"){
      reserved=kitchen.reserve(second);
      if(!reserved)throw new Error("Island, tap, board or produce unavailable");
    }
    if (fridgeTakes[id]) {
      reserved=fridge.reserve(id,second);
      if(!reserved)throw new Error("Fridge unavailable or door blocked");
    }
    if (basinTakes[id]) {
      reserved=basin.reserve(id,second);
      if(!reserved)throw new Error("Basin occupied or accessory unavailable");
    }
    const [first, partner, sofa] = await Promise.all([take.solo ? null : actor("Dorian"), actor(second), sofaReady]);
    const guests=[];
    if(key==="supper") {
      for(let r=1;r<rowCount(take.places);r++) guests.push(...await Promise.all([actor("Dorian",r),actor("Vesper",r)]));
    }
    if(bedroom)evening.install(await loadBed());
    if (request !== serial) return;
    if (sofaTakes[id] && !couch) throw new Error(sofa);
    actors = first ? [first, partner,...guests] : [partner];
    for (const a of actors) room.add(a.stage);
    $("assets").textContent = (first ? "Dorian · Original 06   /   " : "") +
      (second === "Dorian" ? "Dorian · Original 06" : second === "Rook" ? "Rook · Night run" : "Vesper · High collar & Ribbon flares") + "   /   " +
      (id==="unloadDishwasher" ? "Clean cup, completed cycle and empty counter · preview fixtures" : id==="loadDishwasher" ? "Used cup and open upper dishwasher rack · preview fixtures" : id==="rinseCup" ? "Used cup, sensor tap and drainboard · preview fixtures" : id==="washDishes" ? "Plate, wash rack, sponge and sink · preview fixtures" : id==="carryDishes" ? "Used plate, sink drainboard and aisle · preview fixtures" : id==="scrapeScraps" ? "Used plate, scraper and scrap caddy · preview fixtures" : id==="stackPlates" ? "Three used plates, collection tray and table · preview fixtures" : id==="clearTable" ? "Used plate, empty collection tray and table · preview fixtures" : id==="thankCook" ? "Round table, two empty personal plates · preview fixtures" : id==="lastPiece" ? "Round table, one last roll and two personal plates · preview fixtures" : id==="raiseGlass" ? "Round table and two personal glasses · preview fixtures" : id==="mealTalk" ? "Round table and two personal servings · preview fixtures" : id==="dishPass" ? "Round table and shared serving dish · preview fixtures" : id==="napkin" ? "Round table, personal plate and folded linen · preview fixtures" : id==="bite" ? "Round table, personal plate and food · preview fixtures" : id==="packLeftovers" ? "Round table, leftover dish and open food box · preview fixtures" : id==="portion" ? "Round table, shared dish and personal plate · preview fixtures" : id==="dinnerCall" ? "Fully set table · preview fixtures; one guest response" : id==="setPlaces" ? "Table, pulled-back chair and single place setting · preview fixtures" : id==="cookTogether" ? "Two preview workspaces · Loft 13 island dimensions" : id==="burnt" ? "Preview burnt meal and skillet · Loft 13 island dimensions" : id==="reheat" ? "Preview microwave and meal · Loft 13 island dimensions" : id==="hotDish" ? "Preview open oven, baking tray, mitts and trivet · Loft 13 island dimensions" : id==="ovenCheck" || id==="oven" ? "Preview drawer oven and dish · Loft 13 island dimensions" : id==="plate" ? "Preview griddle and plate · Loft 13 island dimensions" : id==="drain" ? "Preview strainer pot and sink · Loft 13 island dimensions" : id==="boil" ? "Preview preheated water and induction hob · Loft 13 island dimensions" : id==="flip" ? "Preview induction hob and skillet · Loft 13 island dimensions" : id==="seal" ? "Preview pump canister · Loft 13 island dimensions" : id==="taste" ? "Preview tasting spoon, soup and mill · Loft 13 island dimensions" : id==="season" ? "Preview soup and pepper mill · Loft 13 island dimensions" : id==="batter" ? "Preview bowl and whisk · Loft 13 island dimensions" : id==="measure" ? "Preview kitchen scale (g) and peppers · Loft 13 island dimensions" : id==="sandwich" ? "Preview sandwich · Loft 13 island dimensions" : id==="produce" ? "Preview pepper and sink · Loft 13 island dimensions" : (id==="leftovers" || id==="groceries") ? "Fridge and island fixtures · Loft 13 dimensions" : fridgeTakes[id] ? "Fridge fixture · Loft 13 dimensions" : id==="wipe" ? "Preview cloth, cup and table" : id==="stir" ? "Preview spoon, cup and table" : tableTakes[id] ? "Preview jug, cup and table" : basinTakes[id]?.mirror ? "Practice mirror · preview fixture" : id==="brush" ? "Preview basin and toothbrush" : (id==="rinse" || id==="facewash") ? "Preview basin and sensor tap" : basinTakes[id] ? "Preview basin and linen" : key==="service" ? "Preview dispenser, tray and table" : bedroom ? "Gray House bed" : key==="supper" ? "Preview dining set" + (guests.length ? " · " + guests.length + " guest stand-ins" : "") : sofa);
    const missing = actors.flatMap((actor, i) => {
      const name = first && !i ? "Dorian" : second;
      return Object.entries(actor.rig.faceChannels).filter(([, count]) => !count).map(([key]) => name + " " + key);
    });
    if (missing.length) $("assets").textContent += "   /   Missing face controls • " + missing.join(", ");
    if (missing.length || (!standingTakes[id] && !lateTakes[id] && !tableTakes[id] && id!=="service" && id!=="cookTogether" && id!=="dinnerCall" && id!=="thankCook"&&id!=="lastPiece"&&id!=="raiseGlass"&&id!=="mealTalk"&&id!=="dishPass" && sofa.startsWith("Sofa unavailable"))) $("assets").className = "error";
    $("play").disabled = $("again").disabled = $("newMatch").disabled = false;
    if (!review) checks.ready();
    run(!review && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (error) {
    if (request !== serial) return;
    checks.unavailable();
    reserved?.release();
    $("phase").textContent = "Scene unavailable";
    $("assets").className = "error";
    $("assets").textContent = error.message;
  }
}
const serviceButtons = ["table","pass","toast","accept","decline"];
function serviceState(take) {
  const available=actors.length===2 && tray.parent===station && rack.parent===station && bench.parent===station && batch.length>=take.count &&
    batch.slice(0,take.count).every(({body})=>body.parent===station && body.visible);
  const occupied=batch.some(({body})=>body.visible && body.position.x>0);
  return {available,occupied};
}
function serviceMenu(t) {
  const take = takes.service;
  const actions = serviceChoices(take, t, serviceState(take));
  for (const key of serviceButtons) $(key).hidden = !actions.includes(key);
  const n = take.count;
  const unit = take.drink==="water" ? (n===1?" glass":" glasses") : (n===1?" cup":" cups");
  const label = actions.includes("decline") ? "Vesper’s answer" :
    t===take.duration && take.action==="decline" ? "No thanks · all on tray" :
    actions.length ? n + unit + (actions.includes("table") ? " ready" : " on the table") :
    t === take.duration && take.transfer === "pass" ? (n === 2 ? "One each" : "Vesper received one · " + (n-1) + " left") : "";
  if ($("available").textContent !== label) $("available").textContent = label;
}
$("drink").onchange = $("quantity").onchange = $("brew").onclick = () => select("service");
for (const key of serviceButtons) $(key).onclick = () => {
  if (actors.length!==2) return;
  if(id==="refill"){
    const next=reserved?.answer(takes.refill,time,key);
    if(!next)return;
    takes.refill=next;
    setTimeline(next);
    checks.ready();
    run(true);
    return;
  }
  if (id !== "service") return;
  const state=serviceState(takes.service);
  if (!serviceChoices(takes.service, time,state).includes(key)) return;
  takes.service = chooseService(takes.service, time, key==="pass"?"offer":key,state);
  setTimeline(takes.service);
  checks.ready();
  run(true);
};
$("partner").onchange = () => select("dap");
for (const [key, take] of Object.entries(takes)) {
  const b = document.createElement("button");
  b.textContent = take.title;
  b.dataset.id = key;
  b.onclick = () => select(key);
  $("takes").append(b);
}
Array.from($("views").children).forEach((b, i) => b.onclick = () => setView(i));
canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY, angle, tilt]; };
canvas.onpointermove = e => {
  if (!drag) return;
  angle = drag[2] + (drag[0] - e.clientX) * .008;
  tilt = Math.max(.015, Math.min(1.56, drag[3] + (e.clientY - drag[1]) * .008));
  dirty = true;
};
canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
$("play").onclick = () => { if (time >= takes[id].duration) time = 0; run(!playing); };
$("newMatch").onclick = () => {
  if (id !== "showdown" || actors.length !== 2) return;
  takes.showdown = createMatch();
  time = 0;
  setTimeline(takes.showdown);
  checks.ready();
  run(true);
};
$("again").onclick = () => { time = 0; run(true); };
$("seek").oninput = e => seek(+e.target.value);
$("speed").onclick = () => {
  speed = speed === 1 ? .5 : speed === .5 ? .25 : 1;
  $("speed").textContent = speed + "×";
};
$("sound").onclick = async () => {
  if (!audio) {
    audio = new AudioContext({ latencyHint: "interactive" });
    const wave = palmSlap(audio.sampleRate);
    buffer = audio.createBuffer(1, wave.length, audio.sampleRate);
    buffer.copyToChannel(wave, 0);
  }
  await audio.resume();
  sound = !sound;
  $("sound").textContent = sound ? "Sound on" : "Sound off";
  $("sound").setAttribute("aria-pressed", String(sound));
  if (sound && id === "dap" && time >= takes.dap.cues[0][0]) $("again").click();
};
document.addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || !actors.length) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    seek(time + (e.key === "ArrowLeft" ? -1 : 1) / 60);
  }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) run(false); });
function label(t) {
  if(id==="unloadDishwasher")return dishwasherUnloadState(t).label;
  if(id==="loadDishwasher")return dishwasherState(t).label;
  if(id==="rinseCup")return rinseCupState(t).label;
  if(id==="washDishes")return washDishesState(t).label;
  if(id==="carryDishes")return carryDishesState(t,takes[id]).label;
  if(id==="scrapeScraps")return scrapeState(t).label;
  if(id==="clearTable"||id==="stackPlates")return clearTableState(t,takes[id]).label;
  if (id==="dinnerCall" || id==="cookTogether" || lateTakes[id] || standingTakes[id]) return takes[id].cues.find(([at])=>at>=t)?.[1] ?? "Rest";
  if (sofaTakes[id]) return sofaPhase(id,t);
  if (id==="thankCook") return thankCookState(t,takes[id]).label;
  if (id==="lastPiece") return lastPieceState(t,takes[id]).label;
  if (id==="raiseGlass") return raiseGlassState(t,takes[id]).label;
  if (id==="mealTalk") return mealTalkState(t,takes[id]).label;
  if (id==="dishPass") return passDishState(t,takes[id]).label;
  if (id==="napkin") return napkinState(t,basinHero.value==="Vesper"?1:0,takes[id]).label;
  if (id==="bite") return biteState(t,basinHero.value==="Vesper"?1:0,takes[id]).label;
  if (id==="packLeftovers") return packLeftoversState(t,takes[id]).label;
  if (id==="portion") return portionState(t,takes[id]).label;
  if (id==="wipe") return wipeState(t).label;
  if (id==="stir") return stirState(t).label;
  if (id==="refill") return refillState(takes.refill,t).phase;
  if (tableTakes[id]) return pourState(id,t).phase;
  if (id === "service") return coffeeService(takes.service, t).phase;
  if (diningTakes[id]) return diningPhase(id, t);
  if (cupTakes[id]) return cupPhase(id, t);
  if (id === "dap") return t < 1.45 ? "Reach" : t < 1.57 ? "Clasp" : t < 2.4 ? "Shake"
    : t < 3.52 ? "Pull in" : t < 4.52 ? "Hug" : "Release";
  if (id === "five") return t < 1.3 ? "Lift" : t < 1.66 ? "Swing" : t < 1.76 ? "High five" : t < 2.25 ? "Recoil" : "Release";
  return updateScore();
}
function poseActor({model,rig,row}) {
  rig.seek(id, time, id === "dap" && $("partner").value === "Vesper", row ? {...takes[id],row} : takes[id]);
  model.detachedCorset?.updateShoulders?.();
}
function render(now) {
  if (playing) {
    const old = time;
    time = Math.min(takes[id].duration, time + speed * Math.max(0, Math.min(.08, (now - last) / 1000)));
    if (sound && id === "dap" && crossedClasp(old, time)) {
      const node = audio.createBufferSource();
      node.buffer = buffer;
      node.connect(audio.destination);
      node.start();
    }
    if (time >= takes[id].duration) run(false);
    dirty = true;
  }
  last = now;
  if (!dirty) return;
  dirty = false;
  const interrupted=(id==="unloadDishwasher" || id==="loadDishwasher" || id==="rinseCup" || id==="washDishes" || id==="carryDishes" || id==="scrapeScraps" || id==="clearTable" || id==="stackPlates" || id==="thankCook" || id==="lastPiece" || id==="raiseGlass" || id==="mealTalk" || id==="dishPass" || id==="napkin" || id==="bite" || id==="portion" || id==="packLeftovers" || id==="dinnerCall" || id==="setPlaces" || id==="cookTogether" || id==="burnt" || id==="reheat" || id==="hotDish" || id==="ovenCheck" || id==="oven" || id==="plate" || id==="drain" || id==="boil" || id==="flip" || id==="seal" || id==="taste" || id==="season" || id==="batter" || id==="measure" || fridgeTakes[id] || id==="sandwich" || id==="produce") && reserved?.draw(time)===false;
  if(interrupted){
    run(false);
    time=0;
    $("phase").textContent="Station unavailable";
  }
  for (const a of actors) poseActor(a);
  if (actors.length && !interrupted) $("phase").textContent = label(time);
  $("seek").value = time;
  $("clock").textContent = time.toFixed(2) + " / " + takes[id].duration.toFixed(2) + " s";
  const dusk = id === "sleep" ? Math.max(0, Math.min(1,(time-5.6)/1.51,(11.6-time)/1.65)) : 0;
  const dim = dusk*dusk*(3-2*dusk);
  sun.intensity=2.06-1.76*dim;
  sky.intensity=1.98-1.17*dim;
  sky.color.setHex(0xfffaf1).lerp(new Color(0x96bbff),dim);
  basin.draw(id,time,basinHero.value);
  evening.draw(id,time,takes[id],dim);
  sofaProps(sofaTakes[id] ? sofaAction(id,time) : null);
  if (service.visible) serve();
  if (tableTakes[id] && id!=="portion" && id!=="bite" && id!=="napkin" && id!=="packLeftovers") pouring.draw(id,time,takes[id]);
  if (id==="refill") {
    const {waiting,fill}=refillState(takes.refill,time);
    $("accept").hidden=$("decline").hidden=!waiting;
    const status=waiting?"Vesper’s answer":"Tea in Vesper’s cup · "+Math.round(100*fill)+"%";
    if($("available").textContent!==status)$("available").textContent=status;
  }
  if (station.visible) {
    updateService(coffeeService(takes.service, time));
    serviceMenu(time);
  }
  positionCamera();
  if(basinTakes[id]?.mirror && reserved && actors.length)basin.reflect(renderer,room,camera);
  renderer.render(room, camera);
}
const checks=jointPanel({
  takes, allowRook:true,
  current:()=>describe(id,takes[id],(standingTakes[id] || tableTakes[id]?.solo)?basinHero.value:id==="dap"?$("partner").value:"Vesper"),
  async prepare({id:key,take,partner}) {
    if(sofaTakes[key] && !couch) throw Error(await sofaReady);
    if(key==="bedside"||key==="sleep")await loadBed();
    const cast=[];
    const count=key==="supper"?rowCount(take.places):1;
    for(let r=0;r<count;r++){
      if(!take.solo)cast.push(await actor("Dorian",r));
      cast.push(await actor(partner,r));
    }
    return cast;
  },
  restore(cast) {
    for(const a of actors) if(cast.includes(a)) poseActor(a);
  },
  async jump({id:key,take,partner},index,finding) {
    if(key==="mealTalk"||key==="raiseGlass"){$("dishSender").value=String(take.lead);$("dishReply").value=take.reply;}
    if(key==="dishPass"||key==="lastPiece"||key==="thankCook"){$("dishSender").value=String(take.sender);$("dishReply").value=take.reply;}
    if(key==="portion"||key==="bite"||key==="packLeftovers")$("portionKind").value=take.kind;
    if(key==="carryDishes"||key==="clearTable"||key==="stackPlates")$("clearSide").value=String(take.side);
    if(key==="setPlaces"){
      $("settingSize").value=String(take.places);settingSlots(take.places,take.slot);
    }
    if(key==="dinnerCall"){
      $("callSize").value=String(take.places);$("callHost").value=String(take.host);$("callReply").value=take.reply;
    }
    if(key==="cookTogether"){
      $("cookRoles").value=take.swapped?"swap":"normal";
      $("cookReply").value=take.reply;
    }
    if(key==="supper"){
      $("places").value=String(take.places);
      $("aisle").value=take.entry===1?"open":"blocked";
    }
    if(take.side&&key!=="carryDishes"&&key!=="clearTable"&&key!=="stackPlates")$("edge").value=String(take.side);
    if(standingTakes[key] || tableTakes[key]?.solo)basinHero.value=partner;
    if(key==="dap")$("partner").value=partner;
    if(key==="service"){
      $("quantity").value=String(take.count);
      $("drink").value=take.drink;
    }
    if(key==="showdown")takes.showdown=take;
    const ticket=serial+1;
    await select(key,true);
    if(serial!==ticket || !actors[index])return false;
    if(key==="service" || key==="refill"){
      takes[key]=take;
      setTimeline(take);
    }
    setView(1);
    focusJoint={index,part:finding.part};
    seek(finding.time);
    return true;
  }
});
window.homeMotionQA={scanAll:checks.scanAll,scanCurrent:checks.scanCurrent,report:checks.report,
  scanDishwasherContact(){
    if(!["loadDishwasher","unloadDishwasher"].includes(id)||actors.length!==1||!reserved)throw Error("Load a fitted dishwasher actor first");
    run(false);
    const a=actors[0],unloading=id==="unloadDishwasher",station=room.getObjectByName(unloading?"unload dishwasher station":"dishwasher station"),cup=room.getObjectByName(unloading?"dishwasher clean cup":"dishwasher used cup");
    try{return scanDishwasherContact({hero:a.name,root:a.model.root,rig:a.rig,scene:room,ticket:reserved,station,cup,mode:unloading?"unload":"load"});}
    finally{reserved.draw(time);poseActor(a);dirty=true;}
  },
  scanRinseCupContact(){
    if(id!=="rinseCup"||actors.length!==1||!reserved)throw Error("Load a fitted Rinse a cup actor first");
    run(false);
    const a=actors[0],station=room.getObjectByName("cup rinse station"),cup=room.getObjectByName("used rinse cup");
    try{return scanRinseCupContact({hero:a.name,root:a.model.root,rig:a.rig,scene:room,ticket:reserved,station,cup});}
    finally{reserved.draw(time);poseActor(a);dirty=true;}
  },
  scanWashContact(){
    if(id!=="washDishes"||actors.length!==1||!reserved)throw Error("Load a fitted Wash dishes actor first");
    run(false);
    const a=actors[0],station=room.getObjectByName("wash station");
    try{return scanWashContact({hero:a.name,root:a.model.root,rig:a.rig,scene:room,ticket:reserved,station});}
    finally{reserved.draw(time);poseActor(a);dirty=true;}
  },
  scanCarryContact(){
    if(id!=="carryDishes"||actors.length!==1||!reserved)throw Error("Load a fitted Carry dishes actor first");
    run(false);
    const a=actors[0],take=takes[id],plate=room.getObjectByName("carry dishes "+take.side)?.getObjectByName("used plate");
    try{return scanCarryContact({hero:a.name,take,root:a.model.root,rig:a.rig,scene:room,ticket:reserved,plate});}
    finally{reserved.draw(time);poseActor(a);dirty=true;}
  },
  scanScrapeContact(){
    if(id!=="scrapeScraps"||actors.length!==1||!reserved)throw Error("Load a fitted Scrape scraps actor first");
    run(false);
    const a=actors[0],tool=room.getObjectByName("Scrape scraps")?.getObjectByName("scraper");
    try{return scanScrapeContact({hero:a.name,root:a.model.root,rig:a.rig,scene:room,ticket:reserved,tool});}
    finally{
      reserved.draw(time);
      poseActor(a);
      dirty=true;
    }
  }
};
resize();
const params = new URLSearchParams(location.search);
$("partner").value = params.get("partner") === "rook" ? "Rook" : "Vesper";
if(params.get("solo")==="Dorian")basinHero.value="Dorian";
const take = params.get("take");
if(take==="carryDishes"&&params.get("sink")==="-1")$("clearSide").value="-1";
select(Object.hasOwn(takes, take) ? take : "service");
renderer.setAnimationLoop(render);
