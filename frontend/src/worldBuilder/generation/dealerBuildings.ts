import { makePieceObject, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { assembly } from "./courtGeometry.ts";
import { dealerPlans, serviceBay, terrace } from "./dealerPlans.ts";

const charcoal = "#24373c", stone = "#dfd5bc", copper = "#b68a50", white = "#f4ecd8";
const brick = "#a55a41", red = "#c9402d", timber = "#c5874b";
const catalog = (pieceId: string, id: string, position: V3, yaw = 0) => {
  const piece = pieceById(pieceId);
  if (!piece) throw Error("Missing dealer catalog piece " + pieceId);
  return makePieceObject(piece, id, piece.label, position, yaw);
};

// The commercial shells have closed wall colliders. Keep the gallery forward
// of their measured bounds. Never cut a hole into a shared licensed prefab.
export function dealerBuilding(siteId: string) {
  const plan = dealerPlans.find(p => p.site === siteId);
  if (!plan) throw Error("Choose a regional dealership.");
  const { width, depth, color } = plan;
  const left = -11 - width/2, right = -11 + width/2, back = 3 - depth;
  const pieces: LayoutObject[] = [];
  const ground = assembly("forecourt", "Dealer forecourt", "forecourt", [0, -.24, 0], [60, 1, 48], charcoal);
  const hall = assembly("hall", plan.name, "showroom", [-11, 0, 3-depth/2], [width, plan.height, depth], color);
  const trim = assembly("trim", "Canopies and service fascia", "canopies", [0, 0, 0], [60, 12, 48], color);
  pieces.push(ground.item, hall.item, trim.item);
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, tint: string, rise = 0) =>
    hall.box(x+11, y, z-3+depth/2, w, h, d, tint, true, rise);
  const pane = (x: number, y: number, z: number, w: number, h: number, yaw = 0, rise = 0) => {
    const glass = catalog("breakaway-glass", "pane-" + pieces.length, [x,y,z], yaw);
    glass.size = [w,h,.1];
    if (rise) glass.parts[0].rise = rise/h;
    pieces.push(glass);
  };
  const line = (x: number, z: number, w: number, d: number, tint: string) =>
    ground.box(x,.245,z,w,.022,d,tint,false);

  ground.box(0,0,0,60,.24,48,"#424f55");
  ground.box(-11,.24,3-depth/2,width,.06,depth,stone);
  ground.box(-16,.30,-1,6.8,.17,4.9,copper);
  line(-6,13.5,2.6,21,"#e0d8bc");
  for (const x of [-20.25,-15.75,-11.25,-6.75]) line(x,11,.11,6.2,white);
  for (const x of [-2.5,.7,3.9,7.1]) line(x,15,.11,6,white);
  for (const x of [-27.8,-22.2]) line(x,15,.16,17,"#76d8e1");
  for (const x of [10.5,17.5]) line(x,13,.16,22,"#ffbe53");
  for (let i=0; i<6; i++) {
    line(-25,8+i*2.8,.2,1.35,"#76d8e1");
    line(14,6+i*3,.2,1.45,"#ffbe53");
  }
  for (const z of [-11.5,-4.5]) line(26.5,z,7,.16,"#ffbe53");
  if (plan.rear) {
    pieces.push(catalog("prefab-" + plan.rear, "rear-shell", [-11,0,back-plan.rearDepth/2]));
  }

  // Keep a 3.2 m entry centred on the pedestrian spine. Each lower
  // window is a real transparent pane, with no opaque wall behind it.
  const eaves = siteId === "miramar" ? 8.7 : siteId === "friars" ? 6.35 : 5.15;
  for (const [a,b] of [[left,-7.6],[-4.4,right]]) {
    const n = Math.ceil((b-a)/4), w = (b-a)/n;
    for (let i=0; i<n; i++) {
      pane(a+(i+.5)*w, .06, 3, w-.08, eaves-.06);
      box(a+i*w, 0, 3, .14, eaves, .2, charcoal);
    }
    box(b,0,3,.14,eaves,.2,charcoal);
  }
  pane(-6,3.7,3,3.2,eaves-3.7);
  box(-11,3.55,3,width,.17,.18,charcoal);
  for (const x of [left,right]) {
    pane(x, .06, -.25, 6.5, eaves-.06, 90);
    box(x,0,back+(depth-6.5)/2,.28,eaves,depth-6.5,siteId === "convoy" ? brick : color);
    box(x,0,-.25,.2,eaves,.16,charcoal);
  }
  if (!plan.rear) box(-11,0,back+.16,width,eaves,.32,stone);
  box(-2.25,.06,-1.6,2.4,1.05,.85,timber);
  box(-2.25,1.11,-1.6,2.6,.09,1,white);
  if (depth > 10) {
    box(-15,.06,back+4,5,.52,1.2,color);
    box(-15,.58,back+3.5,5,.55,.2,color);
    box(-15,.06,back+6,3,.43,1,stone);
    box(-3,.06,back+2,5,1.12,1,timber);
  }

  if (siteId === "convoy") {
    box(-11,eaves,-1,width,1.5,8,brick);
    box(-11,5.28,3.13,width-.75,1.05,.2,color);
    trim.box(-6,3.7,4.35,5.6,.36,2.9,color);
    for (const x of [left+.27,right-.27]) box(x,0,3,.55,6.7,.56,brick);
  } else if (siteId === "miramar") {
    box(-11,8.7,-6,width,1,18,charcoal);
    box(-11,9.5,-5.45,width+1.6,.38,20,white,.7);
    box(-11,4.3,3.1,width,.44,.36,red);
    for (const x of [left+.16,right-.16]) box(x,0,3.08,.54,9.5,.58,red);
    const {x,z,width:w,depth:d,floor:y} = terrace;
    trim.box(x,y-.4,z,w,.4,d,white);
    for (const edge of [x-w/2+.2,x+w/2-.2]) {
      trim.box(edge,0,7.15,.32,y-.4,.32,charcoal);
      pane(edge,y,z,d,1.1,90);
    }
    pane(x,y,z+d/2,w,1.1);
    const exhibit = catalog("vehicle-ae86","roof-exhibit",[x,y+.02,z],90);
    exhibit.name = "Roof concept study · AE86 size reference";
    exhibit.vehicle!.lod = "full";
    pieces.push(exhibit);
  } else if (siteId === "friars") {
    // Two 12 m bays with a faceted vault over the eastern gallery.
    // This adapts the mall rhythm without loading its 280 × 360 m shell.
    box(-17,eaves,-7,12,.38,depth,stone);
    box(-17,eaves,3,12,1.05,.48,stone);
    for (const x of [-22.78,-11,.78]) box(x,0,3,.44,eaves+.35,.54,stone);
    const arch = (u: number) => eaves+4.3*Math.sqrt(Math.max(0,1-(u/6)**2));
    for (let i=0; i<12; i++) {
      const a = i-6, b = a+1, rise = arch(b)-arch(a);
      const mid = (arch(a)+arch(b))*.5, x = -5+a+.5;
      // Shallow panes are sheared across the span just like the ribs.
      const roof = assembly("vault-"+i, "Glass roof", "vault", [x,mid,-7], [1,4,20], "#a2cad1");
      roof.item.piece = "breakaway-glass";
      roof.box(0,-.06,0,1,.12,20,"#b9d5d9",true,rise);
      pieces.push(roof.item);
      for (let k=0; k<=5; k++) box(x,mid-.22,3-k*4,1,.22,.17,copper,rise);
    }
  } else {
    box(-11,5.15,-1,width,.85,8,color);
    box(-11,6.65,-.15,width+1,.35,10.2,timber,-1.6);
    for (let i=0;i<8;i++) {
      const u = (i+.5)/8-.5;
      box(-11+u*width,7-1.6*u,-.15,width/8-.12,.11,9.7,"#345061",-.2);
    }
    for (let i=0; i<10; i++) box(left-.2,0,-4.45+i*.81,.5,7.5,.16,timber);
    for (const x of [left,right]) box(x,0,3,.28,6.8,.31,timber);
  }

  const bay = catalog("repair-shop", "workshop", [serviceBay.x,0,serviceBay.z]);
  pieces.push(bay);
  trim.box((right+5)/2,3.8,.4,5-right,.25,3.2,stone);
  trim.box(14,5.25,2.1,18,.85,.36,charcoal);
  trim.box(14,5.13,2.12,18,.12,.39,color);
  for (const [code,z] of [[1103,-4],[1104,-6.5],[1106,-9],[1115,-12]]) {
    pieces.push(catalog("prefab-garage-workshop-"+code,"bench-"+code,[7,.05,z],90));
  }
  return pieces;
}
