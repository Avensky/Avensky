import {
  Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  MeshBasicMaterial, type BufferGeometry,
} from "three";
import { signalLayers } from "./bayColors.ts";

// Gameplay timing, in seconds. The same phase reaches consecutive westbound
// stop lines at about 35 mph. Always index by the junction, never by its mast.
export const palmSignalSites = { saturn:6506, south:6928, north:7160 } as const;
export const palmPeriod = 80;
export function palmOffset(x:number) {
  return Math.round((7458-x)/15.65);
}
export type SaturnMovement="through"|"left"|"right"|"north"|"south";
function localSecond(x:number,seconds:number) {
  return ((Math.floor(seconds)-palmOffset(x))%palmPeriod+palmPeriod)%palmPeriod;
}

// The paired left pockets turn into the same street as the opposing
// right. The two Saturn left-turn guides also cross each other. Protect
// Palm lefts together, and give each Saturn approach its own release.
const saturnGreen:Record<SaturnMovement,readonly [number,number]>={
  through:[0,26], right:[0,26], left:[32,41], north:[47,57], south:[63,74],
};
export function saturnAspect(movement:SaturnMovement,seconds:number,site:number=palmSignalSites.saturn) {
  if(!Number.isFinite(seconds))return "red";
  const t=localSecond(site,seconds);
  const [start,end]=saturnGreen[movement];
  return t<start?"red":t<end?"green":t<end+4?"amber":"red";
}

export function palmAspect(x:number,main:boolean,seconds:number) {
  if(!Number.isFinite(seconds))return "red";
  if(x===palmSignalSites.saturn) {
    if(main)return saturnAspect("through",seconds);
    const north=saturnAspect("north",seconds);
    return north==="red"?saturnAspect("south",seconds):north;
  }
  const t=localSecond(x,seconds);
  // A four-second amber and two seconds all red in each direction.
  if(main)return t<46?"green":t<50?"amber":"red";
  return t<52?"red":t<74?"green":t<78?"amber":"red";
}

type Lens = { x:number; main:boolean; movement?:SaturnMovement; k:number; start:number; end:number };
const lenses=new WeakMap<BufferGeometry,Lens[]>();
export function signalLenses(geometry:BufferGeometry):readonly Readonly<Lens>[] {
  return lenses.get(geometry)??[];
}
const aspects=["green","amber","red"] as const;
const colors={green:new Color(0x32ff99),amber:new Color(0xffbb23),red:new Color(0xff3425)};
const off=new Color(0x1b2629);

// Reuse the two existing signal batches. Other regional meshes can use
// the same palette slots without becoming controlled (notably Exit 4).
export function signalSchedule(groups:Map<number,number[]>) {
  const entries=new Map<number,Lens[]>();
  function lens(x:number,main:boolean,k:number,draw:(layer:number)=>void,movement?:SaturnMovement) {
    // In still views the protected left must be red during Palm green.
    const layer=main && movement!=="left"?signalLayers.green:signalLayers.red;
    let list=entries.get(layer);
    if(!list)entries.set(layer,list=[]);
    const start=(groups.get(layer)?.length??0)/3;
    draw(layer);
    list.push({x,main,movement,k,start,end:groups.get(layer)!.length/3});
  }
  function bind(layer:number,geometry:BufferGeometry) {
    const list=entries.get(layer);
    if(!list)return;
    // Single-frame and software views use the Palm-green reference phase.
    // The two real-time renderers show all lenses and color them separately.
    const index:number[]=[];
    for(const {k,start,end} of list)if(k===(layer===signalLayers.green?0:2))
      for(let i=start;i<end;i++)index.push(i);
    geometry.setIndex(index);
    lenses.set(geometry,list);
  }
  return {lens,bind};
}

function batch(geometry:BufferGeometry,list:Lens[]) {
  const attr=new Float32BufferAttribute(new Float32Array(geometry.getAttribute("position").count*3),3);
  geometry.setIndex(null);
  geometry.setAttribute("color",attr.setUsage(DynamicDrawUsage));
  const states=list.map(lens=>({...lens,lit:undefined as boolean|undefined}));
  return (seconds:number)=>{
    let changed=false;
    for(const lens of states) {
      const aspect=aspects[lens.k];
      const active=lens.movement ? saturnAspect(lens.movement,seconds,lens.x) : palmAspect(lens.x,lens.main,seconds);
      const lit=active===aspect;
      if(lit===lens.lit)continue;
      lens.lit=lit;
      const {r,g,b}=lit?colors[aspect]:off;
      for(let i=lens.start;i<lens.end;i++)attr.setXYZ(i,r,g,b);
      changed=true;
    }
    if(changed)attr.needsUpdate=true;
    return changed;
  };
}

// One shared unlit material for day and night, no timers per post, and no
// mesh or position changes as phases advance. The stream owns the geometry.
export function createPalmSignalCycle(signal:AbortSignal) {
  const material=new MeshBasicMaterial({vertexColors:true,toneMapped:false,side:DoubleSide});
  const sectors=new Map<string,ReturnType<typeof batch>[]>();
  let last:number|undefined;
  signal.addEventListener("abort",()=>{
    sectors.clear();
    material.dispose();
  },{once:true});
  return {
    replace(key:string,layers:readonly {geometry:BufferGeometry}[]) {
      if(signal.aborted)return;
      sectors.delete(key);
      for(const {geometry} of layers) {
        const list=lenses.get(geometry);
        if(!list)continue;
        let active=sectors.get(key);
        if(!active)sectors.set(key,active=[]);
        active.push(batch(geometry,list));
        last=undefined;
      }
    },
    materialFor(geometry:BufferGeometry) {
      return lenses.has(geometry)?material:undefined;
    },
    tick(seconds:number) {
      const now=Math.floor(seconds);
      if(Object.is(now,last))return false;
      last=now;
      let changed=false;
      for(const active of sectors.values())for(const update of active)
        if(update(now))changed=true;
      return changed;
    },
  };
}
