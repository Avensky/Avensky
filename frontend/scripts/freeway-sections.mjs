import {readFileSync} from "node:fs";
import {describeStreet} from "../src/worldBuilder/generation/streetDescription.ts";
import {streetFlow} from "../src/worldBuilder/roads/streetSection.ts";
import {freewaySections} from "../src/worldBuilder/roads/freewaySections.mjs";

import {gardenSpecies} from "../src/world/palmVegetation.ts";

const read=file=>JSON.parse(readFileSync(file,"utf8"));
const [studyFile,surveyFile]=process.argv.slice(2);
const study=read(studyFile), survey=read(surveyFile);
if (!study.source?.trim() || !study.segment?.trim() || survey.segment!==study.segment ||
    survey.frame!=="regional-metres" || !survey.source?.trim()) throw Error("Check survey identity");
const {recipe,yaw}=describeStreet(study.description);
const counts=streetFlow(recipe.lanes);
if(yaw!==undefined && yaw!==study.yaw) throw Error("Check travel direction");
for(const key of ["forward","backward"]){
  const {through,auxiliary}=study[key];
  if(counts[key]!==through || !Number.isSafeInteger(auxiliary) || auxiliary<0)
    throw Error("Description conflicts with study for "+key);
  const observed=survey.rows.map(r=>r[key]);
  if(observed.some(v=>!v || v.through!==through || !Number.isSafeInteger(v.auxiliary) ||
      v.auxiliary<0 || v.auxiliary>auxiliary) ||
      !observed.some(v=>v.auxiliary===auxiliary)) throw Error("Check auxiliary lane extent for "+key);
}
const plan=freewaySections({...survey,shoulder:study.shoulder});
for(const band of plan.bands) {
  band.plants=band.plants.flatMap(p=>{
    const model=gardenSpecies(p);
    return model ? [{...p,model}] : [];
  });
}
console.log(JSON.stringify({study,survey:survey.source,...plan}));
