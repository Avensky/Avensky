// Node 24. Use the same road generator as Real streets. The optional pieces
// are inputs to the editor, never a new game room or collision installation.
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {buildCoronadoCorridor} from "./src/worldBuilder/roads/coronadoCorridor.ts";
import {corridorPavement} from "./src/worldBuilder/roads/streetCorridor.ts";

const [description,folder,option,...rest]=process.argv.slice(2);
const match=/^i-?5 (north|south)(?:bound)? to imperial beach via coronado$/i.exec(description?.trim().replace(/\s+/g," "));
if (!match || !folder || (option && option!=="--pieces") || rest.length) {
  throw Error('Use "I-5 northbound to Imperial Beach via Coronado" or its southbound equivalent, a new directory and optionally --pieces.');
}
const route=buildCoronadoCorridor(match[1].toLowerCase()+"bound");
await mkdir(folder);
let pieces=0;
for (const {input,built} of corridorPavement(route)) {
  if (option) await writeFile(resolve(folder,input.id+".json"),JSON.stringify({input,...built})+"\n",{flag:"wx"});
  pieces++;
}
await writeFile(resolve(folder,"route.json"),JSON.stringify({...route,pieces})+"\n",{flag:"wx"});
console.log(route.approach,route.lengthM.toFixed(1)+" m,",pieces,"pieces,",route.holds.length,"holds. Native clearance required.");
