import { scanTake, suite, summary } from "./joint-audit.mjs";
import { titles } from "./joint-check.mjs";

const el=id=>document.getElementById(id);
export function jointPanel({takes,current,prepare,restore,jump,allowRook}) {
  const panel=document.createElement("section");
  panel.id="jointPanel";
  panel.innerHTML=`<style>
  #jointPanel{border:1px solid #354345;background:#152021;padding:8px 12px;border-radius:8px;margin:12px 0 0}
  #jointPanel header{gap:9px}#jointPanel strong{font-size:14px}
  #jointPanel label{display:inline-flex;align-items:center;gap:6px}
  #jointPanel input{width:17px;height:17px}#jointPanel button{min-height:34px;font-size:13px;padding:5px 9px}
  #jointPanel button:focus-visible,#jointPanel summary:focus-visible{outline:2px solid #ffca89}
  #jointPanel details{margin:5px 0 0;font-size:14px}
  #jointPanel summary{cursor:pointer;color:#a8d7c9;padding:4px 0}
  #jointPanel summary[data-level="1"]{color:#f9c989}
  #jointPanel summary[data-level="2"],#jointPanel summary[data-level="3"]{color:#ffac98}
  #jointPanel p{font-size:13px;color:#c6d3d2;margin:8px 0}
  #jointRows{max-height:235px;overflow:auto}
  #jointRows article{border-top:1px solid #3b4748;padding:8px 0;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
  #jointRows b{flex:1 1 100%;font-size:13px}#jointRows button{text-align:left;color:#ffcc89}
  #jointRows button[data-level="2"]{color:#ffac98;background:#432d2a}
  #jointRows span{font-size:13px;color:#accac4}
  #jointPanel progress{width:100%;accent-color:#93cbba;height:6px}
  </style><header><strong>Joint &amp; hand checks</strong>
  <nav><label><input id="jointAuto" type="checkbox" checked>Auto</label>
  <button id="jointOne">Check scene</button><button id="jointAll">Check all</button>
  <button id="jointStop" hidden>Stop</button><button id="jointExport" disabled>Save JSON</button></nav></header>
  <progress id="jointProgress" hidden max="1" aria-label="Check progress"></progress>
  <details id="jointDetails"><summary id="jointStatus">Waiting for the actors</summary>
  <p>60 samples per second · Select a finding to pause at its peak. Drag to rotate and use the arrow keys to step. Torso clearance uses a simplified body shape. Amber means review, red means a limit was exceeded or a check could not run.</p>
  <div id="jointRows"></div></details>`;
  el("stage").closest("figure").before(panel);
  const auto=el("jointAuto"), status=el("jointStatus"), progress=el("jointProgress");
  const one=el("jointOne"), all=el("jointAll"), stop=el("jointStop"), save=el("jointExport");
  let serial=0, last=null, timer, lastJobs=[];
  const cache=new Map();
  const show=(text,level=0)=>{status.textContent=text;status.dataset.level=String(level)};
  function busy(value){
    one.disabled=all.disabled=value;
    stop.hidden=progress.hidden=!value;
    save.disabled=value||!last;
  }
  function cancel(){
    ++serial;
    clearTimeout(timer);
    busy(false);
  }
  function display(report,jobs){
    last=report;
    lastJobs=jobs;
    const {rows,scanned,expected,review,failed,errors}=report;
    const level=Math.max(0,...rows.map(r=>r.level));
    const total=rows.flatMap(r=>r.actors.flatMap(a=>a.findings)).length;
    const label=expected===1?(errors?"Check unavailable":total?total+" flagged peak"+(total===1?"":"s")+" · inspect frames":"No flags · "+report.actorFrames+" actor frames"):
      scanned+" / "+expected+" variants · "+report.clear+" clear · "+review+" review · "+failed+" failed · "+errors+" unavailable";
    show((report.complete?"":"Stopped · ")+label,level);
    const list=el("jointRows");
    list.replaceChildren();
    const entries=rows.map((row,i)=>({row,job:jobs[i]})).sort((a,b)=>b.row.level-a.row.level);
    for(const {row,job} of entries){
      const article=document.createElement("article"),heading=document.createElement("b");
      heading.textContent=row.label+(row.error?" · "+row.error:"");
      article.append(heading);
      for(const [index,actor] of row.actors.entries()){
        const note=document.createElement("span");
        const max=actor.maxima;
        note.textContent=actor.name+" · peak twists "+max.wristRoll.toFixed(1)+"° wrist / "+max.forearmRoll.toFixed(1)+"° forearm";
        article.append(note);
        for(const f of actor.findings){
          const b=document.createElement("button");
          b.textContent=actor.name+" · "+f.part+" · "+titles[f.key]+" "+f.value.toFixed(1)+f.unit+" · "+f.time.toFixed(2)+" s";
          b.dataset.level=f.level;
          b.title=f.hits+" frames over the review limit";
          b.onclick=async()=>{
            const previous=last,previousJobs=lastJobs;
            if(await jump(job,index,f)){
              display(previous,previousJobs);
              busy(false);
              el("jointDetails").open=false;
              el("stage").scrollIntoView({block:"center"});
            }
          };
          article.append(b);
        }
      }
      list.append(article);
    }
  }
  async function run(jobs,fast=false) {
    cancel();
    const token=serial, rows=[];
    const cancelled=()=>serial!==token;
    last=null;
    el("jointRows").replaceChildren();
    busy(true);
    progress.value=0;
    const report=()=>summary(rows,jobs.length);
    stop.onclick=()=>{cancel();display(report(),jobs);busy(false)};
    for(const [i,job] of jobs.entries()){
      if(cancelled())break;
      show("Checking "+(i+1)+" / "+jobs.length+" · "+job.label);
      let row;
      try {
        const cast=await prepare(job);
        if(cancelled())break;
        row=await scanTake(job,cast,{cancelled,restore,fast,
          progress:f=>{progress.value=(i+f)/jobs.length}});
        if(!row || cancelled())break;
        if(cache.size>=90)cache.delete(cache.keys().next().value);
        cache.set(job.label,row);
      }catch(error){
        if(cancelled())break;
        row={id:job.id,label:job.label,level:3,error:String(error.message||error),actors:[]};
      }
      rows.push(row);
    }
    const result=report();
    if(!cancelled()){
      display(result,jobs);
      busy(false);
    }
    return result;
  }
  function reset(){
    cancel();
    last=null;
    one.disabled=all.disabled=save.disabled=true;
    el("jointRows").replaceChildren();
    show("Waiting for the actors");
  }
  function ready(){
    cancel();
    const job=current();
    last=null;
    el("jointRows").replaceChildren();
    if(cache.has(job.label))display(summary([cache.get(job.label)]),[job]);
    else {
      show(auto.checked?"Preparing motion check":"Scene unchecked");
      if(auto.checked)timer=setTimeout(()=>run([job]),100);
    }
    busy(false);
  }
  auto.onchange=ready;
  one.onclick=()=>run([current()]);
  const scanAll=({fast=false}={})=>run(suite(takes,allowRook),fast);
  all.onclick=()=>scanAll();
  save.onclick=()=>{
    if(!last)return;
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)],{type:"application/json"}));
    a.download="Avensky-joint-checks.json";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  };
  reset();
  return {reset,ready,scanAll,scanCurrent:()=>run([current()]),report:()=>last,
    unavailable:()=>{reset();all.disabled=false;show("Missing actor or prop · scene unchecked",3)}};
}
