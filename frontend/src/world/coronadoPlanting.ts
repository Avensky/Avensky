import {bankRows,exitBankRows} from "../worldBuilder/roads/i5BendBank.ts";
import bend from "../worldBuilder/roads/i5BendBank.json" with {type:"json"};
import {gardenSequence} from "./palmGarden.ts";
import {exit4PlantHeight} from "./palmExit4Surface.ts";
import type {PlantKind} from "./palmPlacements.ts";
import type {palmStreetSites} from "./palmStreetSites.ts";

type Point = [number,number,number];

// Mature crowns sit well inside the return curves. Keep both ramp mouths,
// the sidewalks and the green bike crossings open all the way to the signals.
export function coronadoPlanting() {
  const sites: ReturnType<typeof palmStreetSites> = [];
  const {random} = gardenSequence(415475);
  function plant(x:number,z:number,kind:PlantKind,size:number) {
    const seed=Math.floor(random()*2**32);
    const y=exit4PlantHeight(x,z);
    if(y===undefined)return;
    const root:Point=[x,y,z];
    sites.push({x,z,draw(_g,garden,instances) {
      garden.replay(seed,instances,()=>{
        if(kind==="flower" || kind==="bush")garden.bush(root,size,kind==="flower");
        else garden[kind](root,size);
      });
    }});
  }

  // Vary the skyline, with a shorter date palm beside each tall group.
  for(const [x,z,h] of [
    [7417,15445,10.8],[7422,15442,7.1],[7443,15449,12.7],[7450,15447,9.7],
    [7631,15508,11.6],[7636,15511,7.2],[7654,15539,13.1],[7665,15542,10.3],
    [7675,15515,12.2],[7681,15518,7.1],[7680,15525,9.8],
  ])plant(x,z,"palm",h);
  for(const [x,z,h] of [
    [7431,15447,6.6],[7442,15438,5.7],
    [7644,15506,6.2],[7653,15512,7.5],[7668,15524,6.6],[7673,15535,5.9],
  ])plant(x,z,"tree",h);

  // Taper the outer margins with low laurel and cluster flowers in the
  // interior. Each root has its own approved species before loading starts.
  function drift(x:number,z:number,count:number) {
    const phase=random()*2*Math.PI;
    for(let i=0;i<count;i++) {
      const angle=phase+i*2.4, radius=1.32*Math.sqrt(i);
      const u=x+1.35*radius*Math.cos(angle), v=z+radius*Math.sin(angle);
      const margin=i>count*.63 && random()<.72;
      const kind=!margin && random()<.38 ? "flower":"bush";
      const size=margin ? .74+random()*.46 : 1.16+random()*.78;
      if(sites.some(p=>(p.x-u)**2+(p.z-v)**2<1.6**2))continue;
      plant(u,v,kind,size);
    }
  }
  drift(7418,15447,15);
  drift(7428,15451,14);
  drift(7435,15442,18);
  drift(7448,15449,19);
  drift(7632,15505,17);
  drift(7645,15509,22);
  // Leave the north–south line over the crest open to a car in both directions.
  drift(7668,15504,15);
  drift(7674,15512,18);
  drift(7681,15524,17);
  drift(7671,15534,24);
  drift(7649,15536,16);
  drift(7645,15526,12);
  // Keep roots in the measured bank, on the same triangles as the tyres.
  // Append after the ramp beds so their seeded placements stay unchanged.
  const rows=bankRows(bend);
  const trees=new Set([7,12,20,27,32,40]);
  for(let i=5;i<rows.length-5;i++) {
    const [,near,middle,far]=rows[i];
    if(trees.has(i)){
      const x=middle[0]*.55+far[0]*.45,z=middle[2]*.55+far[2]*.45;
      plant(x,z,"tree",5.6+random()*1.7);
    }
    if(i%9===0 || i%9===1)continue;
    const t=.18+.46*random();
    const x=near[0]+(middle[0]-near[0])*t,z=near[2]+(middle[2]-near[2])*t;
    plant(x,z,i%4===0?"bush":"flower",.77+random()*.48);
  }
  // The freeway exit diverges here. Keep trees beyond the ramp toe
  // and leave clear stretches between groups for approaching drivers.
  const west=exitBankRows();
  for(const i of [6,9,15,21,27,34,38]){
    const [, ,a,b]=west[i];
    plant((a[0]+b[0])/2,a[2],"tree",5.4+random()*1.4);
  }
  for(let i=5;i<west.length-5;i++){
    if(i%8===2 || i%8===3)continue;
    const [,a,b]=west[i];
    plant(a[0]+(b[0]-a[0])*(.24+.38*random()),a[2],
      i%3===0?"bush":"flower",.82+random()*.42);
  }
  return sites;
}
