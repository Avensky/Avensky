import { heroAppearanceForSave, type HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts.ts";

export type HeroSaveJob = {copy?:number;hero:string;vehicle:string;appearance:HeroAppearance;makeDefault:boolean};
export type HeroSaveStatus = "idle"|"pending"|"saving"|"saved"|"error";
type SaveListener = (status:HeroSaveStatus,message:string|undefined,drafts:Readonly<Record<string,HeroAppearance>>,hero:string) => void;

/** Serialize writes by chassis. The editor needs the complete applied look
 * until its last write is confirmed, even while a different car is selected. */
export class HeroSaveQueue<Result = void> {
 private jobs = new Map<string,HeroSaveJob>();
 private drafts = new Map<string,HeroAppearance>();
 private timer:ReturnType<typeof setTimeout>|undefined;
 private running:Promise<boolean>|null=null;
 private generation=0;
 private send:(job:HeroSaveJob)=>Promise<Result>;
 private ack:(job:HeroSaveJob,result:Result)=>void;
 private status:SaveListener;
 private delay:number;
 constructor(send:(job:HeroSaveJob)=>Promise<Result>,ack:(job:HeroSaveJob,result:Result)=>void,status:SaveListener,delay=300){
  this.send=send;this.ack=ack;this.status=status;this.delay=delay;
 }
 private notify(status:HeroSaveStatus,job:HeroSaveJob,message?:string){
  this.status(status,message,Object.fromEntries(this.drafts),job.hero);
 }
 pending(vehicle:string){return this.drafts.get(vehicle);}
 enqueue(job:HeroSaveJob){
  if(job.makeDefault)for(const pending of this.jobs.values())pending.makeDefault=false;
  const previous=this.jobs.get(job.vehicle);
  this.jobs.delete(job.vehicle);
  // Support heroes can share a chassis. A later style edit must keep the
  // hero explicitly chosen by the player, even if it came from another tile.
  this.jobs.set(job.vehicle,{
   ...job,hero:previous?.makeDefault?previous.hero:job.hero,
   appearance:heroAppearanceForSave(job.appearance,job.vehicle),
   makeDefault:job.makeDefault||Boolean(previous?.makeDefault),
  });
  this.drafts.set(job.vehicle,job.appearance);
  this.notify("pending",job);
  clearTimeout(this.timer);
  this.timer=setTimeout(()=>void this.flush(),this.delay);
 }
 resume(){if(this.jobs.size)void this.flush();}
 flush():Promise<boolean>{
  clearTimeout(this.timer);
  if(this.running)return this.running;
  if(!this.jobs.size)return Promise.resolve(true);
  const generation=this.generation;
  this.running=this.drain(generation).finally(()=>{if(generation===this.generation)this.running=null;});
  return this.running;
 }
 private async drain(generation:number){
  while(this.jobs.size){
   const [key,job]=this.jobs.entries().next().value!;
   this.jobs.delete(key);
   this.notify("saving",job);
   try{
    const result=await this.send(job);
    if(generation!==this.generation)return false;
    this.ack(job,result);
    if(!this.jobs.has(key))this.drafts.delete(key);
    if(!this.jobs.size)this.notify("saved",job);
   }catch(e){
    if(generation!==this.generation)return false;
    const latest=this.jobs.get(key)??job;
    if(job.makeDefault&&![...this.jobs.values()].some(p=>p.makeDefault)){
     latest.hero=job.hero;
     latest.makeDefault=true;
    }else if(latest===job)latest.makeDefault=false;
    this.jobs.set(key,latest);
    this.notify("error",job,e instanceof Error?e.message:"Unable to save your style.");
    return false;
   }
  }
  return true;
 }
 dispose(){
  this.generation++;
  clearTimeout(this.timer);
  this.jobs.clear();
  this.drafts.clear();
  this.running=null;
 }
}
