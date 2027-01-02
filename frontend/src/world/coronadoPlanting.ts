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
  // Set larger crowns back 8–10 m on full-width sections. Leave breaks
  // between groups and stagger heights across the two sides of the road.
  function verge(rows:number[][][], skyline:[number, "tree"|"palm", number][]) {
    for(const [i,kind,height] of skyline) {
      const [,,a,b]=rows[i];
      const t=.38+.32*random();
      plant(a[0]+t*(b[0]-a[0]),a[2]+t*(b[2]-a[2]),kind,height);
    }
    for(let i=6;i<rows.length-6;i++) {
      if(i%11>=8)continue;
      const [,a,b]=rows[i];
      const t=.14+.57*random();
      const x=a[0]+t*(b[0]-a[0]),z=a[2]+t*(b[2]-a[2]);
      plant(x,z,i%4===0?"bush":"flower",.7+.48*random());
      // A second ribbon of low flowering shrubs, with open soil between beds.
      if(i%11<5) {
        const [,next]=rows[i+1];
        plant(a[0]*.56+next[0]*.44,a[2]*.56+next[2]*.44,"flower",.62+.26*random());
      }
    }
  }
  verge(bankRows(bend),[
    [7,"tree",10.8],[11,"palm",12.4],[13,"palm",8.2],[18,"tree",9.6],
    [22,"tree",11.3],[28,"palm",13.1],[30,"palm",10.2],[35,"tree",10.4],
    [40,"tree",8.6],
  ]);
  verge(exitBankRows(),[
    [6,"palm",9],[9,"tree",10.2],[14,"tree",11.6],[20,"palm",12.4],
    [22,"palm",8.3],[27,"tree",9.8],[31,"tree",10.6],[37,"palm",11.9],
  ]);
  return sites;
}
