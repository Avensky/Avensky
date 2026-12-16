#!/usr/bin/env node
// Source-safe receipt runner for the inactive GE02 fixture. No upload or activation.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, resolve, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";

function validate(log) {
  const expected = new Map();
  const routeLegs = {checkout:4,"stock-shelf":4,"art-display":4,"stock-cabinet":3,"rear-aisle":3};
  for (const yaw of [0,0.71,-1.2]) {
    for (const [name,legs] of Object.entries(routeLegs)) {
      for (const direction of ["forward","reverse"]) expected.set(`${yaw}/${name}-${direction}`, [legs,12]);
    }
    for (const name of ["closed-entry","closed-exit"]) expected.set(`${yaw}/${name}`,[0,12]);
    expected.set(`${yaw}/blocked-checkout-aisle`,[2,13]);
  }
  const check = (ok,reason) => { if (!ok) throw new Error(reason); };
  const received = new Map();
  for (const line of log.split(/\r?\n/)) {
    const marker = line.indexOf("GE02_NATIVE_ROUTE ");
    if (marker < 0) continue;
    const row = JSON.parse(line.slice(marker+"GE02_NATIVE_ROUTE ".length));
    const yaw = [0,0.71,-1.2].find(x => typeof row.yaw === "number" && Math.abs(x-row.yaw)<1e-6);
    const key = `${yaw}/${row.case}`;
    check(expected.has(key) && !received.has(key),"unexpected or duplicate route");
    const [legs,colliders] = expected.get(key);
    const ints = ["expectedLegs","completedLegs","ticks","hubStepNs","maxHubStepNs","unsupportedTicks","maxUnsupportedStreak","bodies","colliders"];
    check(ints.every(k => Number.isSafeInteger(row[k]) && row[k]>=0),"invalid integer diagnostic");
    check(row.expectedLegs===legs && row.completedLegs===legs,"route or obstruction expectation failed");
    check(row.bodies===2 && row.colliders===colliders,"unexpected native physics census");
    check(row.ticks>0 && row.maxHubStepNs<=row.hubStepNs && row.maxHubStepNs>=row.hubStepNs/row.ticks,"invalid controller timing");
    check(row.unsupportedTicks<=row.ticks && row.maxUnsupportedStreak<=row.unsupportedTicks && (row.unsupportedTicks===0 || row.maxUnsupportedStreak>0),"invalid unsupported movement count");
    check(["maxStepM","maxLateralM","minFeetY","maxFeetY"].every(k=>Number.isFinite(row[k])),"nonfinite movement diagnostic");
    check(row.maxStepM>=0 && row.maxStepM<0.20 && row.maxLateralM>=0 && row.maxLateralM<=0.20000001,"movement guard failed");
    check(row.minFeetY>=-0.04000001 && row.maxFeetY<=0.16000001 && row.minFeetY<=row.maxFeetY,"floor/threshold guard failed");
    check(row.evidence==="isolated Hub controller fixture; not installed or staging","wrong evidence class");
    received.set(key,{case:row.case,yaw,...Object.fromEntries([...ints,"maxStepM","maxLateralM","minFeetY","maxFeetY"].map(k=>[k,row[k]]))});
  }
  check(received.size===expected.size,"incomplete native route matrix");
  check(/^test result: ok\. 1 passed; 0 failed; 0 ignored; 0 measured;/m.test(log),"missing successful single-test cargo summary");
  return [...expected.keys()].map(key=>received.get(key));
}

function selfTest() {
  const assert=(ok)=>{if(!ok)throw new Error("self-test failed");};
  const rows=[];
  const add=(yaw,name,legs,colliders=12)=>rows.push({case:name,yaw,expectedLegs:legs,completedLegs:legs,ticks:100,hubStepNs:1000,maxHubStepNs:12,unsupportedTicks:0,maxUnsupportedStreak:0,maxStepM:0.05,maxLateralM:0.01,minFeetY:0.02,maxFeetY:0.03,bodies:2,colliders,evidence:"isolated Hub controller fixture; not installed or staging"});
  for(const yaw of [0,0.7099999785423279,-1.2000000476837158]){
    for(const [name,legs] of Object.entries({checkout:4,"stock-shelf":4,"art-display":4,"stock-cabinet":3,"rear-aisle":3}))for(const d of ["forward","reverse"])add(yaw,name+"-"+d,legs);
    add(yaw,"closed-entry",0);add(yaw,"closed-exit",0);add(yaw,"blocked-checkout-aisle",2,13);
  }
  const summary="test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 100 filtered out";
  const log=(rs,tail=summary)=>rs.map(r=>"GE02_NATIVE_ROUTE "+JSON.stringify(r)).join("\n")+"\n"+tail;
  assert(validate(log(rows)).length===39);
  const patch=(p)=>[{...rows[0],...p},...rows.slice(1)];
  const negatives=[
    log(rows.slice(1)),log([...rows,rows[0]]),log(patch({case:"synthetic-forward"})),log(patch({yaw:3})),
    log(patch({completedLegs:2})),log(patch({colliders:11})),log(patch({ticks:0})),
    log(patch({maxHubStepNs:1001})),log(patch({maxHubStepNs:1})),log(patch({unsupportedTicks:101})),
    log(patch({unsupportedTicks:1,maxUnsupportedStreak:0})),log(patch({maxStepM:0.25})),
    log(patch({minFeetY:-1})),log(patch({maxLateralM:0.21})),log(patch({maxStepM:null})),
    log(rows,"test result: FAILED. 0 passed; 1 failed; 0 ignored; 0 measured;"),log(patch({evidence:"staging"})),
    log(rows).replace("GE02_NATIVE_ROUTE {","GE02_NATIVE_ROUTE !{"),
    log(rows.map(r=>r.case==="blocked-checkout-aisle"?{...r,completedLegs:0}:r))
  ];
  for(const bad of negatives){let rejected=false;try{validate(bad)}catch{rejected=true}assert(rejected);}
  return {positiveRecords:39,negativeCasesRejected:negatives.length};
}

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const digests = {
  AVENSKY_GE02_ASSEMBLY_RECEIPT: "4495ec23257cbc329e6e41a2845e7df4293f8067d40f9b918ddc7e5a3155c17a",
  AVENSKY_GE02_RUNTIME_MANIFEST: "8cd6e9728bba706b3d39a7a99c26b0e477eec1e1b4de5183113a29e479ac4395"
};
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const requireCondition = (ok, message) => { if (!ok) throw new Error(message); };
const outside = path => {
  const rel = relative(repo, path);
  return rel === ".." || rel.startsWith(".."+sep) || isAbsolute(rel);
};
function git(...args) {
  const result=spawnSync("git",args,{cwd:repo,encoding:"utf8"});
  requireCondition(result.status===0,"Git checkout verification failed");
  return result.stdout.trim();
}
function run(output) {
  const parent=realpathSync(dirname(resolve(output)));
  const receiptPath=resolve(parent,resolve(output).split(sep).pop());
  requireCondition(outside(receiptPath),"receipt must be outside public checkout");
  const head=git("rev-parse","HEAD");
  requireCondition(git("status","--porcelain","--untracked-files=no")==="","tracked worktree changes must be committed first");
  requireCondition(git("rev-parse","HEAD:avenlab-server/src/world/shopping_mall_door_routes.rs")==="df046c507fe7d3b9c4980a6010e550958d254b41","route harness revision changed; re-review matrix");
  const env={...process.env};
  for(const name of ["AVENSKY_GE02_PRIVATE_ROOT",...Object.keys(digests)]){
    requireCondition(env[name],"missing explicit private runner input");
    env[name]=realpathSync(env[name]);
    requireCondition(outside(env[name]),"private input must be outside public checkout");
    if(digests[name])requireCondition(sha(readFileSync(env[name]))===digests[name],"private receipt hash mismatch");
  }
  const sourceManifest=sha(readFileSync(resolve(env.AVENSKY_GE02_PRIVATE_ROOT,"output/GE02-Door-Manifest.json")));
  requireCondition(sourceManifest==="69b3b15167e5f97b249ec2d8fd949a4716ee71ec7675eb3f672b71d2017d6a29","source manifest hash mismatch");
  const args=["test","--release","--locked","--manifest-path","avenlab-server/Cargo.toml","--bin","avenlab-server","ge02_door_private_furnished_routes","--","--ignored","--nocapture","--test-threads=1"];
  const rust=spawnSync("rustc",["--version"],{cwd:repo,encoding:"utf8"});
  requireCondition(rust.status===0,"authorized private runner needs rustc");
  const result=spawnSync("cargo",args,{cwd:repo,env,encoding:"utf8",maxBuffer:16*1024*1024,timeout:1800000});
  requireCondition(result.status===0&&!result.error,"private native command failed; inspect locally without publishing raw logs");
  requireCondition(git("rev-parse","HEAD")===head && git("status","--porcelain","--untracked-files=no")==="","checkout changed during test");
  const records=validate(result.stdout);
  const receipt={evidence:"native isolated route/state fixture, not installed gameplay",repositoryRevision:head,routeHarnessBlob:"df046c507fe7d3b9c4980a6010e550958d254b41",sourceManifestSha256:sourceManifest,staticCollisionSha256:"0d6efc874aa8b04611b8b62f86b7761c8b37fdc19fdafe17c8d2faf6128e98c6",leafCollisionSha256:"5239498b02b00d46431ec0015a31bd804d7712ade3879ee8e0c35f9efc4318d2",assemblyReceiptSha256:digests.AVENSKY_GE02_ASSEMBLY_RECEIPT,runtimeManifestSha256:digests.AVENSKY_GE02_RUNTIME_MANIFEST,rustc:rust.stdout.trim(),node:process.version,command:["cargo",...args],nativeCommandExit:result.status,routeRecords:records,positiveTraversals:30,obstructionControls:9,nativeInstalledAccepted:false,stagingAccepted:false,active:false};
  writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log("Validated 39 isolated native records; private receipt written outside checkout.");
}
if(process.argv.length===3&&process.argv[2]==="--self-test") console.log(JSON.stringify(selfTest()));
else if(process.argv.length===4&&process.argv[2]==="--run") run(process.argv[3]);
else {console.error("Use --self-test or --run /private/path/receipt.json");process.exitCode=2;}
