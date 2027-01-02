import { garageCopyKey, garageCopyNumber, subscribeGarageCopies } from "../../net/garageCopyContext.ts";
import { heroAppearanceForSave, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts.ts";

export type HeroSaveJob = {copy?:number;hero:string;vehicle:string;appearance:HeroAppearance;makeDefault:boolean;afterReset?:()=>void};
export type HeroSaveStatus = "idle"|"pending"|"saving"|"saved"|"error";
type SaveListener = (status:HeroSaveStatus,message:string|undefined,drafts:Readonly<Record<string,HeroAppearance>>,hero:string) => void;

// A server success for a newly inactive copy must not replay its appearance
// request or run local installation code on the now-selected car. Keep just
// the authorized completion in this tab, keyed by career, chassis and copy.
function receiptKey(vehicle:string) {
 const name="avensky.confirmed-reset.v1."+vehicle;
 const key=garageCopyKey(vehicle,name);
 // A device-wide key must never carry a reset to another account.
 return key===name ? undefined : key;
}
const receipts = new Set<string>();
const listeners = new Set<(key:string)=>void>();
function deferReset(key:string) {
 try { window.sessionStorage.setItem(key,"all"); }
 catch { receipts.add(key); }
 listeners.forEach(listener=>listener(key));
}
export function takeConfirmedReset(vehicle:string) {
 const key=receiptKey(vehicle);
 if(!key)return;
 let confirmed=receipts.delete(key);
 try {
  if(window.sessionStorage.getItem(key)==="all"){
   window.sessionStorage.removeItem(key);
   confirmed=true;
  }
 } catch { /* session memory */ }
 if(confirmed)return true;
}

// A reopened workshop may already be mounted when the previous save resolves.
// Only the new view of the matching copy can consume its completion.
export function watchConfirmedReset(vehicle:string, restore:()=>void) {
 const key=receiptKey(vehicle);
 if(!key)return;
 const resume=(saved:string)=>{
  if(saved===key && key===receiptKey(vehicle) && takeConfirmedReset(vehicle))restore();
 };
 listeners.add(resume);
 resume(key);
 return ()=>{listeners.delete(resume);};
}

const saveKey = (vehicle:string, copy = 1) => JSON.stringify([vehicle,copy]);
const selected = (job:HeroSaveJob) => job.copy === undefined || job.copy === garageCopyNumber(job.vehicle);

/** Serialize writes across the workshop, coalescing only edits to the same
 * copy. Keep the complete preview until that copy's last write is confirmed. */
export class HeroSaveQueue<Result = void> {
 private jobs = new Map<string,HeroSaveJob>();
 private drafts = new Map<string,HeroSaveJob>();
 private completed = new Map<string,HeroSaveJob>();
 private errors = new Map<string,string>();
 private unsubscribe:(()=>void)|undefined;
 private timer:ReturnType<typeof setTimeout>|undefined;
 private running:Promise<boolean>|null=null;
 private generation=0;
 private send:(job:HeroSaveJob)=>Promise<Result>;
 private ack:(job:HeroSaveJob,result:Result)=>void;
 private status:SaveListener;
 private delay:number;
 private adoptDetachedReset?: (job:HeroSaveJob,result:Result)=>void;
 constructor(send:(job:HeroSaveJob)=>Promise<Result>,ack:(job:HeroSaveJob,result:Result)=>void,status:SaveListener,
             delay=300,adoptDetachedReset?:(job:HeroSaveJob,result:Result)=>void){
  this.adoptDetachedReset=adoptDetachedReset;
  this.send=send;this.ack=ack;this.status=status;this.delay=delay;
 }
 private notify(saved?:HeroSaveJob){
  const visible=[...this.drafts].filter(([,job])=>selected(job));
  const looks=Object.fromEntries(visible.map(([,job])=>[job.vehicle,job.appearance]));
  const failed=visible.find(([key])=>this.errors.has(key));
  const pending=visible.find(([key])=>this.jobs.has(key));
  const active=failed??pending??visible[0];
  if(active){
   this.status(failed?"error":pending?"pending":"saving",this.errors.get(active[0]),looks,active[1].hero);
  }else{
   this.status(saved&&selected(saved)?"saved":"idle",undefined,looks,saved?.hero??"");
  }
  if(!this.drafts.size&&!this.completed.size)this.stopWatching();
 }
 private stopWatching(){
  this.unsubscribe?.();
  this.unsubscribe=undefined;
 }
 pending(vehicle:string){
  return [...this.drafts.values()].find(job=>job.vehicle===vehicle && selected(job))?.appearance;
 }
 enqueue(job:HeroSaveJob){
  if(job.copy!==undefined && !this.unsubscribe){
   this.unsubscribe=subscribeGarageCopies(changed=>{
    for(const [key,done] of this.completed){
     if(!changed(done.vehicle)||key!==receiptKey(done.vehicle)||!selected(done))continue;
     this.completed.delete(key);
     if(takeConfirmedReset(done.vehicle))done.afterReset?.();
    }
    if(!this.drafts.size&&!this.completed.size)this.stopWatching();
    if(![...this.drafts.values()].some(draft=>changed(draft.vehicle)))return;
    this.notify();
    // An applied edit can still be waiting for the debounce when the server
    // confirms a different copy. Resume it only on return to the original.
    if([...this.jobs].some(([key,next])=>changed(next.vehicle)&&selected(next)&&!this.errors.has(key)))this.schedule();
   });
  }
  if(job.makeDefault)for(const pending of this.jobs.values())pending.makeDefault=false;
  const key=saveKey(job.vehicle,job.copy);
  const previous=this.jobs.get(key);
  this.jobs.delete(key);
  this.errors.delete(key);
  // Support heroes can share a chassis. A later style edit must keep the
  // hero explicitly chosen by the player, even if it came from another tile.
  this.jobs.set(key,{
   ...job,hero:previous?.makeDefault?previous.hero:job.hero,
   // Coalescing a later paint edit must not lose an already confirmed reset.
   afterReset:job.afterReset ?? previous?.afterReset,
   appearance:heroAppearanceForSave(job.appearance,job.vehicle),
   makeDefault:job.makeDefault||Boolean(previous?.makeDefault),
  });
  this.drafts.set(key,job);
  this.notify();
  this.schedule();
 }
 private schedule(){
  clearTimeout(this.timer);
  this.timer=setTimeout(()=>void this.flush(),this.delay);
 }
 resume(){if(this.jobs.size)void this.flush();}
 private next(){return [...this.jobs].find(([,job])=>selected(job));}
 flush():Promise<boolean>{
  clearTimeout(this.timer);
  if(this.running)return this.running;
  if(!this.next())return Promise.resolve(true);
  const generation=this.generation;
  this.running=this.drain(generation).finally(()=>{if(generation===this.generation)this.running=null;});
  return this.running;
 }
 private async drain(generation:number){
  // A caller waiting to drive or leave must not proceed on a different copy's receipt.
  let confirmed=true;
  for(let entry=this.next();entry;entry=this.next()){
   const [key,job]=entry;
   this.jobs.delete(key);
   this.errors.delete(key);
   this.notify();
   try{
    const receipt=job.afterReset ? receiptKey(job.vehicle) : undefined;
    const result=await this.send(job);
    if(generation!==this.generation){
     // Disposal invalidates this view. The server still accepted the reset.
     if(receipt){
      if(selected(job) && receipt===receiptKey(job.vehicle))this.adoptDetachedReset?.(job,result);
      deferReset(receipt);
     }
     return false;
    }
    if(selected(job) && (!receipt || receipt===receiptKey(job.vehicle)))this.ack(job,result);
    else {
     confirmed=false;
     if(receipt) {
      deferReset(receipt);
      this.completed.set(receipt,job);
     }
    }
    if(!this.jobs.has(key))this.drafts.delete(key);
    if(!this.next())this.notify(job);
   }catch(e){
    if(generation!==this.generation)return false;
    const latest=this.jobs.get(key)??job;
    if(job.afterReset && !latest.afterReset)latest.afterReset=job.afterReset;
    if(job.makeDefault&&![...this.jobs.values()].some(p=>p.makeDefault)){
     latest.hero=job.hero;
     latest.makeDefault=true;
    }else if(latest===job)latest.makeDefault=false;
    this.jobs.set(key,latest);
    this.errors.set(key,e instanceof Error?e.message:"Unable to save your style.");
    this.notify();
    if(selected(job))return false;
    confirmed=false;
   }
  }
  return confirmed;
 }
 dispose(){
  this.generation++;
  clearTimeout(this.timer);
  this.stopWatching();
  this.jobs.clear();
  this.drafts.clear();
  this.completed.clear();
  this.errors.clear();
  this.running=null;
 }
}
