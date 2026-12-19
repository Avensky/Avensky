// Project proposed control points into the existing map without writing any assets.
import {readFileSync} from 'node:fs';
import {geographicFrame} from '../frontend/src/worldBuilder/generation/geographicFrame.ts';
import {measureCorridor} from '../frontend/src/worldBuilder/generation/roadScale.mjs';
const frame=JSON.parse(readFileSync(new URL('../frontend/src/worldBuilder/generation/binationalFrame.json',import.meta.url)));
const [lon,lat]=frame.origin;
const input=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):{
  points:[[lon,lat],[lon,lat-1000/110574]],through:4,auxiliary:2,
};
const result=measureCorridor(frame,geographicFrame(frame),input);
console.log(JSON.stringify({example:!process.argv[2],...result},null,2));
if(result.spans.some(s=>s.addRun>0))process.exitCode=2;
