// Intact Gardens approach, independent of the panel-removal diagnostic.
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {gardensApproach} from "./gardens-approach.mjs";
import {checkGardensStops} from "./check-gardens-stops.mjs";

const root=fileURLToPath(new URL("../../",import.meta.url));
const server=join(root,"avenlab-server");
const bytes=readFileSync(join(server,"src/assets/blocks/american_three_cities_colliders.json"));
const {road,start,end,pose}=gardensApproach(JSON.parse(bytes));

using temp=mkdtempDisposableSync(join(tmpdir(),"gardens-braking-"));
const crate=join(temp.path,"avenlab-server");
mkdirSync(crate);
symlinkSync(join(root,"frontend"),join(temp.path,"frontend"),"dir");
symlinkSync(join(server,"src"),join(crate,"src"),"dir");
copyFileSync(join(server,"Cargo.lock"),join(crate,"Cargo.lock"));
copyFileSync(new URL("./gardens-braking.rs",import.meta.url),join(crate,"braking.rs"));
const manifest=join(crate,"Cargo.toml");
writeFileSync(manifest,readFileSync(join(server,"Cargo.toml"),"utf8")+
  '\n[[bin]]\nname="gardens-braking"\npath="braking.rs"\n');
const log=execFileSync("cargo",["test","--offline","--locked","--manifest-path",manifest,
  "--bin","gardens-braking","--","--exact","gardens_braking::matched_stops","--nocapture"],{
  cwd:root,encoding:"utf8",stdio:["ignore","pipe","inherit"],env:{...process.env,GARDENS_LANE:JSON.stringify(pose)}
});
const runs=JSON.parse(log.match(/^STOPS (.+)$/m)?.[1]??"null");
console.log(JSON.stringify({revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  entrySpeedMps:10,stopBelowMps:0.5,sha256:createHash("sha256").update(bytes).digest("hex"),road,start,end,pose,runs},null,2));
checkGardensStops(runs);
