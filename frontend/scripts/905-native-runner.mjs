import {execFileSync} from "node:child_process";
import {copyFileSync,mkdirSync,mkdtempDisposableSync,readFileSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

export function nativeReplay(testName, data, rails=false) {
  const root=fileURLToPath(new URL("../../",import.meta.url));
  const server=join(root,"avenlab-server");
  using temp=mkdtempDisposableSync(join(tmpdir(),"junction-"));
  const crate=join(temp.path,"avenlab-server");
  mkdirSync(crate);
  for (const dir of ["frontend","docs","packages"]) symlinkSync(join(root,dir),join(temp.path,dir),"dir");
  symlinkSync(join(server,"tests"),join(crate,"tests"),"dir");
  symlinkSync(join(server,"src"),join(crate,"src"),"dir");
  copyFileSync(join(server,"Cargo.lock"),join(crate,"Cargo.lock"));
  copyFileSync(new URL("./905-suspension.rs",import.meta.url),join(crate,"junction.rs"));
  copyFileSync(new URL("./905-moving.rs",import.meta.url),join(crate,"905-moving.rs"));
  const manifest=join(crate,"Cargo.toml");
  writeFileSync(manifest,readFileSync(join(server,"Cargo.toml"),"utf8")+
    '\n[[bin]]\nname="junction"\npath="junction.rs"\n');
  const input=join(crate,"input.json"), bytes=JSON.stringify(data);
  writeFileSync(input,bytes);
  const log=execFileSync("cargo",["test","--locked","--offline","--manifest-path",manifest,
    "--bin","junction","--","--exact",testName,"--nocapture"],{
    cwd:root,encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","inherit"],env:{...process.env,JUNCTION_INPUT:input,JUNCTION_RAIL_TRACE:rails?"1":undefined}
  });
  const reports=JSON.parse(log.match(/^JUNCTION (.*)$/m)?.[1]??"null");
  return {reports,bytes,root};
}
