import type { V3 } from "../document/layoutDocument.ts";

type Trace={deck:boolean;points:number[][]};
const step = (a: number[], b: number[]) => Math.hypot(a[0]-b[0],a[1]-b[1]);

export function roadGuide(trace:Trace, crest:number, fit={peakFraction:.56,round:155,island:11,mainland:22}) {
  const xy=trace.points, stations=[0];
  for(let i=1;i<xy.length;i++) stations.push(stations[i-1]+step(xy[i],xy[i-1]));
  const length=stations.at(-1)!;
  if (!trace.deck) return {guide:xy.map(([x,z]):V3=>[x,0,z]),stations,length};
  // Resample the paired bridge by distance. A rounded parabolic crest
  // joins two uniform inclines without a slope discontinuity.
  const peak=length*fit.peakFraction, round=fit.round;
  const height=(d:number,run:number,end:number) =>
    crest-(crest-end)/(run-round/2)*(d<round?d*d/(2*round):d-round/2);
  const count=Math.ceil(length/10), guide:V3[]=[];
  let k=1;
  for(let i=0;i<=count;i++){
    const at=length*(i/count);
    while(k<xy.length-1 && stations[k]<at) k++;
    const a=xy[k-1], b=xy[k], t=(at-stations[k-1])/(stations[k]-stations[k-1]);
    const y=at<peak ? height(peak-at,peak,fit.island) : height(at-peak,length-peak,fit.mainland);
    guide.push([a[0]+t*(b[0]-a[0]),y,a[1]+t*(b[1]-a[1])]);
  }
  return {guide,stations,length};
}

// Fitted game-grade estimate for the westbound carriageway only. A longer
// vertical curve and later westbound crest match the installed high channel.
// Keep existing paired-deck recipes and their editable crest unchanged.
export function islandBoundDeck(points:number[][]) {
  return roadGuide({deck:true, points:points.slice().reverse()},72.9,
    {peakFraction:.538,round:320,island:14.2,mainland:23.6}).guide.reverse();
}
