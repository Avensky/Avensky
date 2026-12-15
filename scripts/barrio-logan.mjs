// One residential court on the dry side of the Barrio approach. All distances
// are metres in the road's local frame. Rebuild via build-binational-practice.
import catalog from "../avenlab-server/src/assets/models/tricity-buildings.json" with { type: "json" };
import fixtures from "../avenlab-server/src/assets/barrio-fixtures.json" with { type: "json" };
import scenery from "../frontend/src/worldBuilder/props/stagingScenery.json" with { type: "json" };
import harbor from "../frontend/src/worldBuilder/props/harborStreetProps.json" with { type: "json" };
import { guardrail } from "../frontend/src/worldBuilder/generation/harborPieces.ts";
import { newModel } from "../frontend/src/worldBuilder/models/modelCatalog.ts";

export const deck = 2.9051;
const yaw = -67.859837, c = Math.cos(yaw*Math.PI/180), s = Math.sin(yaw*Math.PI/180);
export function at(u, v, y = deck) {
  return [87.8852 + c*u + s*v, y, 134.74215 - s*u + c*v];
}
export function barrioLogan() {
  const objects = [];
  const block = (solid = true) => [{shape:"box", position:[0,.5,0], size:[1,1,1], solid}];
  function add(id, name, piece, u, v, size, color, parts = block(), turn = 0, y = deck, solid = true) {
    const o = { id:"logan-court-"+id, name, piece, position:at(u,v,y), size,
      yaw:((yaw+turn+540)%360)-180, color, locked:false, solid, parts };
    objects.push(o);
    return o;
  }
  function prop(id, name, key, u, v, turn=0) {
    const def = scenery.find(p => p.id === "stage-prop-"+key);
    return add(id, name, def.id, u, v, def.size, "#798982", structuredClone(def.parts), turn);
  }
  function street(id, name, node, piece, u, v, turn=0) {
    const def = harbor.find(p => p.node === node);
    return add(id, name, piece, u, v, def.size, "#596f70", block(), turn);
  }
  function home(id, name, key, u, v, turn, tint) {
    const asset = catalog.assets.find(a => a.id === "tricities-"+key);
    const o = add(id, name, "prefab-"+asset.id, u,v,asset.size,tint,[],turn);
    o.model = newModel(asset);
  }
  // The approach drops 15 cm across the 6 m opening. The two road vertices
  // match its measured cross section, blending to the flat courtyard deck.
  add("deck","Logan Court · shared foundation","parcel-foundation",20,34,[72,4.0551,48],"#c6b79e",block(),0,-1.15);
  const throat = add("walk-in","Logan Court · shared entrance","terrain-grid",0,7.245,[6,.2,5.51],"#777878",[],0,2.8051);
  throat.terrain = {columns:2,surface:"firm",points:[
    [-.5,.87512193,-.5],[.5,.12487807,-.5],[-.5,.5,.5],[.5,.5,.5]]};
  // Independent retaining walls stay solid throughout both walls of the storm.
  for (const [side,u,v,w,d] of [["west",-15.8,34,.4,48],["east",55.8,34,.4,48],
    ["rear",20,57.8,71.2,.4],["entry-west",-9.3,10.2,12.6,.4],["entry-east",29.3,10.2,52.6,.4]])
    add("wall-"+side,"Logan Court · retaining wall","wall",u,v,[w,1.08,d],"#b98065");
  function finish(id,u,v,w,d,color,y=deck+.003) {
    add(id,"Logan Court · surface finish","court-finish",u,v,[w,.02,d],color,block(false),0,y-.02,false);
  }
  finish("drive",0,19.75,6,19.5,"#656668");
  finish("lane",20,32.45,70,5.9,"#656668");
  finish("promenade",29,26.9,51,5.2,"#d89f78");
  finish("garden",20,47.5,25,19.6,"#7b985f");
  finish("pool-paving",14,44.5,10,10,"#e6cd9d",deck+.01);
  finish("patio",26,44.5,10,10,"#d08c65",deck+.01);
  finish("gym-mat",21,53.6,15,5.4,"#54787a",deck+.01);
  for (const [i,u] of [-11.5,-5.7, .1, 5.9,36.1,41.9,47.7,53.5].entries())
    finish("stall-line-"+i,u,36.58,.09,2.32,"#faf0d9",deck+.01);
  home("casa-1","Laurel bungalow","ridge-bungalow",-9.35,17,0,"#d8af85");
  home("casa-2","Azul courtyard house","ridge-courtyard-house",11.2,17,0,"#759ca6");
  home("casa-3","Nopal duplex","ridge-duplex",27.8,17,0,"#8daa89");
  home("casa-4","Coral bungalow","ridge-bungalow",44,17,0,"#d58770");
  home("palmas","Las Palmas · pool court","suburbs-park-apartments",-4.6,47.9,180,"#d7b895");
  home("jacaranda","Jacaranda · fitness court","suburbs-elm-apartments",44,47.8,180,"#bb836a");
  prop("pool","Las Palmas · plunge pool",59,14,44.5);
  prop("fitness","Jacaranda · outdoor fitness",24,21,53.6,180);
  prop("rack-west","Las Palmas · bike racks",219,8,36.65);
  prop("rack-east","Jacaranda · bike racks",219,31.8,36.65);
  prop("bench-west","Pool terrace bench",166,14,48.5,180);
  prop("bench-east","Garden bench",166,29.5,51,180);
  prop("grill","Jacaranda · shared grill",90,29.5,47,90);
  prop("table","Jacaranda · picnic table",156,25,44.5);
  for(const [i,u] of [11,17,23,29].entries())
    prop("planter-"+i,"Courtyard planter",180,u,38.35);
  for(const [i,[u,v]] of [[-14,26],[53.8,23],[8.4,50.8],[31.6,49.2],[20,41.1],[20,48]].entries())
    add("palm-"+i,"Court palm","coastal-feather-palm",u,v,[5.3,8+i%3,5.3],"#426944",
      [{shape:"box",position:[0,.3,0],size:[.057,.6,.057],solid:true}],i*71);
  for(const [i,[u,v]] of [[-4,24],[54,26],[10,50.5],[30.5,54.7]].entries()) {
    const o=street("lamp-"+i,"Courtyard light","StreetLamp","harbor-lamp",u,v,i%2?180:0);
    o.parts=[{shape:"box",position:[0,.5,.43],size:[.74,1,.1]}];
  }
  // Three service bays, each with a bin, mailbox, bag and a replaceable
  // parking rail. Structural parapets above are deliberately a different piece.
  for (const {id,u,v,kind} of fixtures) {
    const label = id.slice("logan-court-".length);
    if (kind === "rail") {
      const [x1,,z1]=at(u-1.4,v), [x2,,z2]=at(u+1.4,v);
      const rail=guardrail(id,x1,z1,x2,z2,deck);
      rail.name="Logan Court · replaceable parking rail";
      objects.push(rail);
    } else if (kind === "mail") {
      const box=prop(label,"Logan Court · mailbox",220,u,v);
      box.parts=[
        {shape:"box",position:[0,.337,0],size:[.35,.674,.14],color:"#775446",solid:true},
        {shape:"box",position:[0,.837,0],size:[1,.326,1],color:"#427b9e",solid:true},
        {shape:"box",position:[.525,.92,.18],size:[.1,.25,.23],color:"#ef593f",solid:false}];
    } else if(kind==="bin") street(label,"Logan Court · street bin","Bin","harbor-bin",u,v);
    else street(label,"Logan Court · loose refuse","AlleyBags","harbor-bags",u,v);
  }
  return objects;
}
