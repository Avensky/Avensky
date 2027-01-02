import type { DispatchBoard } from "../store/missions/dispatchModel.ts";
import { recoveryParts } from "./recoveryModel.ts";

export type LoadKind = "pumps" | "cable";

export const sharedLoadLimit = 32;
export function bedManifest(board: DispatchBoard | null, local: string | null) {
  const loads: Record<LoadKind,string[]> = { pumps: [], cable: [] };
  // Reserve a slot for the driver's own job even if the public list is full.
  for (const load of board?.loads.slice(0,sharedLoadLimit) ?? []) {
    if (load.player !== local && (load.offer === "pumps" || load.offer === "cable")) loads[load.offer].push(load.player);
  }
  const job = board?.freight.active;
  if (local && job?.loaded && (job.offer === "pumps" || job.offer === "cable")) loads[job.offer].push(local);
  return loads;
}

// Sierra chassis coordinates. The bed runs from z -2.65 to -.97, and the wheel
// housings protrude above the deck outside x ±.6. Keep runners between them.
export function freightModel(kind: LoadKind, skid: "standard" | "low" = "standard") {
  const { part, join, drum, dispose } = recoveryParts();
  const pumps = kind === "pumps", z = pumps ? -1.48 : -1.88;
  const w = pumps ? 1.14 : 1.30, d = pumps ? .94 : 1.18;
  const wood = "#bf9059", iron = "#283640", steel = "#b7c7c8", strap = "#ff981d";
  // Keep the deck and cargo at full size on a low-clearance pump skid.
  const runner = pumps && skid === "low" ? .11 : .21;
  for (const x of [-.49, 0, .49]) part(wood,x,.09-runner/2,z,.1,runner,d);
  for (let i=0; i<6; i++) part("#d4ac75",0,.11,z+(i-2.5)*d/6,w,.04,d/6-.008);

  if (pumps) {
    // Twin framed pumps with ribbed motors and hose fittings facing the tailgate.
    for (const side of [-1,1]) {
      const x = side*.275;
      part(iron,x,.19,z,.52,.12,.83);
      part("#178884",x,.45,z,.45,.57,.45,Math.PI/2,0,drum);
      for (let i=-2; i<=2; i++) part("#287574",x,.45,z+i*.074,.48,.024,.48,Math.PI/2,0,drum);
      part("#e9c066",x,.45,z-.285,.47,.13,.47,Math.PI/2,0,drum);
      part(steel,x,.45,z-.40,.22,.12,.22,Math.PI/2,0,drum);
      part(iron,x,.45,z-.463,.165,.012,.165,Math.PI/2,0,drum);
      part(steel,x,.695,z-.26,.14,.21,.14,0,0,drum);
      part(iron,x,.81,z-.26,.21,.05,.21,0,0,drum);
      part(iron,side*.54,.84,z,.06,.06,d);
      for (const end of [-1,1]) {
        part(iron,side*.54,.49,z+end*.435,.06,.7,.06);
        part(strap,side*.38,.49,z+end*.465,.061,.72,.018);
      }
      part(iron,0,.84,z+side*.435,w,.06,.06);
      part(strap,side*.38,.875,z,.061,.016,d);
    }
  } else {
    // A cross-bed cable reel on timber chocks. Its two bright tie-downs wrap
    // the arc of the drum, then angle down to the pallet at front and rear.
    for (const side of [-1,1]) {
      part(wood,0,.19,z+side*.32,1.27,.12,.17);
      part(wood,side*.59,.57,z,.88,.085,.88,0,Math.PI/2,drum);
      part(steel,side*.638,.57,z,.265,.024,.265,0,Math.PI/2,drum);
      part(iron,side*.652,.57,z,.124,.012,.124,0,Math.PI/2,drum);
    }
    for (let i=-9;i<=9;i++)
      part(i%2 ? "#293849" : "#425366",i*.058,.57,z,.783,.058,.783,0,Math.PI/2,drum);
    for (const x of [-.32,.32]) {
      part(strap,x,.57,z,.80,.06,.80,0,Math.PI/2,drum);
      for (const end of [-1,1]) part(strap,x,.40,z+end*.477,.06,.59,.022,-end*.35);
    }
  }
  const model = join();
  dispose();
  return model;
}
