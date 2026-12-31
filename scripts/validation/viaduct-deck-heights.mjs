// Isolate the GPS height helpers from route search and vehicle simulation.
// Probe the four lane fractions on each generated panel, including its ends.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { threeCityViaductSections } from "../../frontend/src/worldBuilder/generation/threeCityViaduct.ts";
import { landSurvey } from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import { bindDeckPanel, deckBreak, onDeck } from "../../frontend/src/navigation/lanes/viaductLaneSurface.ts";

function mix(a,b,t) {
  return {x:a.x+t*(b.x-a.x), y:a.y+t*(b.y-a.y), z:a.z+t*(b.z-a.z)};
}

export function measureDeckHeights(sections = threeCityViaductSections()) {
  if (!sections.length) throw Error("No viaduct decks");
  let panels=0, samples=0, breaks=0, worst, worstUnsplit;
  for (const section of sections) {
    const {id,terrain,position,size,yaw}=section;
    if (!section.solid || terrain?.columns!==4 || terrain.points.length<8 || terrain.points.length%4)
      throw Error("Invalid deck "+id);
    const angle=yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    const point=([x,y,z])=>({
      x:position[0]+x*size[0]*c+z*size[2]*s,
      y:position[1]+y*size[1],
      z:position[2]+z*size[2]*c-x*size[0]*s,
    });
    for (let i=1;i+5<terrain.points.length;i+=4) {
      panels++;
      // Exclude the raised parapets. Survey only this cell so a higher
      // crossing never supplies a valid hit for the lower road.
      const points=[i,i+1,i+4,i+5].map(k=>terrain.points[k]);
      const ground=landSurvey([{...section,terrain:{...terrain,columns:2,points}}]);
      const panel=points.map(point);
      for (const track of [1,3,5,7]) {
        const row=(a,b)=>onDeck(mix(a,b,track/8),panel);
        const start=row(panel[0],panel[1]), end=row(panel[2],panel[3]);
        const lane={start,end};
        bindDeckPanel(lane,panel);
        const seam=deckBreak(lane,start,end);
        const where={id,row:(i-1)/4,track};
        if (!seam) throw Error("Missing diagonal "+JSON.stringify(where));
        breaks++;
        const total=Math.hypot(end.x-start.x,end.z-start.z);
        const t=Math.hypot(seam.x-start.x,seam.z-start.z)/total;
        const errorM=Math.abs(mix(start,end,t).y-seam.y);
        if (!Number.isFinite(errorM)) throw Error("Invalid lane "+JSON.stringify(where));
        if (!worstUnsplit || errorM>worstUnsplit.errorM) worstUnsplit={...where,errorM};
        for (const p of [start,mix(start,seam,.5),seam,mix(seam,end,.5),end]) {
          const supportY=ground(p.x,p.z), errorM=Math.abs(p.y-supportY);
          if (!Number.isFinite(errorM)) throw Error("Missing support "+JSON.stringify(where));
          if (!worst || errorM>worst.errorM) worst={...where,...p,supportY,errorM};
          samples++;
        }
      }
    }
  }
  return {sections:sections.length,panels,breaks,samples,worst,worstUnsplit};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))
  console.log(JSON.stringify(measureDeckHeights(),null,2));
