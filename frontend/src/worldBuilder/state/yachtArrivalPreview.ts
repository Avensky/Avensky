import { create } from "zustand";
import type { WorldLayout } from "../document/layoutDocument";
import { arrivalSampleAt, type YachtArrivalSite } from "../generation/yachtArrivalRehearsal.ts";

type Preview = {
  session: { doc: WorldLayout; site: YachtArrivalSite; clock: { seconds:number } } | null;
  status: string;
  seekPosition: number;
  seekRevision: number;
  start(doc: WorldLayout, site: YachtArrivalSite): void;
  seek(seconds: number): void;
  stop(): void;
};

/** Rehearsing and scrubbing never writes to the layout, history, or playable world. */
export const useYachtArrivalPreview = create<Preview>((set,get) => ({
  session:null, status:"", seekPosition:0, seekRevision:0,
  start(doc,site) {
    set(s=>({session:{doc,site,clock:{seconds:0}},status:arrivalSampleAt(site,0).status,seekPosition:0,seekRevision:s.seekRevision+1}));
  },
  seek(seconds) {
    const session=get().session;
    if (!session || !Number.isFinite(seconds)) return;
    const position=Math.min(session.site.duration,Math.max(0,seconds));
    session.clock.seconds=position;
    set(s=>({seekPosition:position,seekRevision:s.seekRevision+1,status:arrivalSampleAt(session.site,position).status}));
  },
  stop() { set({session:null,status:"",seekPosition:0}); },
}));
