// Keep the test-only steering inputs out of the client and production room.
// The native driver resamples at 0.5 m and gets wheel contact from the room.
import { palmTurns } from "../src/worldBuilder/roads/palmTurns.ts";

export function palmTurnGuides() {
  const guides={};
  for (const {name,from,to,lane,route} of palmTurns(1)) {
    const key=[name,from,to,lane].join("/");
    if (key in guides) throw new Error("Duplicate Palm movement "+key);
    // Only collapse straight stretches. Keep every turn and crest within
    // 1 cm of the same sampled line that the four-tire check exercises.
    const points=[route[0]];
    let start=0;
    for(let i=1;i<route.length-1;i++) {
      const a=route[start], b=route[i+1];
      const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if (length>8 || route.slice(start+1,i+1).some(p=>{
        const t=Math.hypot(p[0]-a[0],p[2]-a[2])/length;
        return Math.hypot(...p.map((v,k)=>v-a[k]-t*(b[k]-a[k])))>.009;
      })) {
        points.push(route[i]);
        start=i;
      }
    }
    points.push(route.at(-1));
    guides[key]=points.map(p=>p.map(v=>+v.toFixed(3)));
  }
  return guides;
}
