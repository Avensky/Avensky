import {readFileSync,writeFileSync} from 'node:fs';
import {buildSweetwaterOwnership,planSweetwaterRoadSwap,compileSweetwaterGuideProfiles,inspectSweetwaterBaseline} from '../frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs';
const load=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const option=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1];};
const candidate=buildSweetwaterOwnership(),layout=load('../avenlab-server/src/assets/blocks/binational_practice_colliders.json').authored_layout,
 catalog=load('../frontend/src/worldBuilder/roads/southBayRoadSections.json'),
 result=compileSweetwaterGuideProfiles(candidate,planSweetwaterRoadSwap(candidate,layout,catalog));
const baselineLayout=option('--baseline-layout'),baselineCatalog=option('--baseline-catalog');
if(Boolean(baselineLayout)!==Boolean(baselineCatalog))throw Error('Specify both comparison baseline files');
const other=baselineLayout?JSON.parse(readFileSync(baselineLayout)):undefined;
const comparison=other?inspectSweetwaterBaseline(candidate,other.authored_layout??other,JSON.parse(readFileSync(baselineCatalog))):undefined;
const {profiles,...receipt}=result;
const profileFile=option('--profiles');
if(profileFile)writeFileSync(profileFile,JSON.stringify({activation:false,nativeReplayReady:false,profiles}));
console.log(JSON.stringify({...receipt,comparison,profiles:profiles.map(({contact,navigation,tracks,...p})=>({...p,contact:contact.receipt,navigation:navigation.receipt,tracks}))},null,2));
