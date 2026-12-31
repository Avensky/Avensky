import { corridors, traces, surveyBounds, sampledStretch, freewayStudy, freewayStudySites, studyLaneCount, type CorridorId } from "../src/worldBuilder/roads/freewaySurvey";
import { geo } from "../src/worldBuilder/generation/miniSanDiegoProjection";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame";
import frame from "../src/worldBuilder/generation/miniSanDiegoFrame.json";
import { waterAt,ground } from "../src/worldBuilder/generation/miniSanDiegoGeo";

const select=document.querySelector<HTMLSelectElement>("#route")!, lanes=document.querySelector<HTMLSelectElement>("#lanes")!;
const section = document.querySelector<HTMLSelectElement>("#section")!;
const download = document.querySelector<HTMLButtonElement>("#download")!;
const status = document.querySelector<HTMLOutputElement>("#status")!;
const reach=document.querySelector<HTMLInputElement>("#reach")!, structure=document.querySelector<HTMLSelectElement>("#structure")!;
const canvas=document.querySelector("canvas")!, ctx=canvas.getContext("2d")!;
const {unproject}=geographicFrame(frame), [west,south,east,north]=surveyBounds;
const query=new URLSearchParams(location.search), route=()=>select.value as CorridorId;
for(const [id,label] of corridors)select.add(new Option(label,id));
if(corridors.some(([id])=>id===query.get("route")))select.value=query.get("route")!;
const site = () => freewayStudySites.find(s => s.route === route() && s.profile === section.value);
const choice = (): number | "reviewed" => lanes.value === "reviewed" ? "reviewed" : Number(lanes.value);

function setLaneChoices() {
  const selected = site();
  lanes.replaceChildren();
  if (selected) {
    const n = studyLaneCount(route(), "reviewed", selected.profile) / 2;
    lanes.add(new Option(`Reviewed · ${n} + ${n}`, "reviewed"));
  } else {
    lanes.add(new Option("Choose a lane count", ""));
  }
  for (let n = 2; n <= 8; n++) {
    lanes.add(new Option(`Custom · ${Math.ceil(n / 2)} + ${Math.floor(n / 2)}`, String(n)));
  }
  reach.value = selected?.profile === "i5Link" ? "0" : "50";
  refresh();
}

function setSections(useFirst = false) {
  section.replaceChildren();
  const choices = freewayStudySites.filter(s => s.route === route());
  for (const s of choices) section.add(new Option(s.name, s.profile));
  section.add(new Option("Longest survey run", ""));
  // Clicking a corridor alone cannot identify a particular lane profile.
  if (!useFirst) section.value = "";
  section.disabled = !choices.length;
  setLaneChoices();
}

function refresh() {
  download.disabled = !lanes.value;
  status.textContent = "";
  draw();
}

let hits:{x:number;y:number;u:number;v:number;id:CorridorId}[]=[];
function draw(){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const ratio=Math.min(2,devicePixelRatio);
  canvas.width=w*ratio;canvas.height=h*ratio;ctx.setTransform(ratio,0,0,ratio,0,0);
  const scale=Math.min((w-48)/((east-west)*Math.cos(33*Math.PI/180)),(h-60)/(north-south)),sx=scale*Math.cos(33*Math.PI/180);
  const left=(w-(east-west)*sx)/2,top=(h-(north-south)*scale)/2;
  const xy=(lon:number,lat:number)=>[left+(lon-west)*sx,top+(north-lat)*scale];
  ctx.fillStyle="#ecebe0";ctx.fillRect(0,0,w,h);
  const cell=6;
  for(let y=top;y<top+(north-south)*scale;y+=cell)for(let x=left;x<left+(east-west)*sx;x+=cell){
    const lon=west+(x+cell/2-left)/sx,lat=north-(y+cell/2-top)/scale;
    if(lon<frame.bounds[0]||lon>frame.bounds[2]||lat<frame.bounds[1]||lat>frame.bounds[3])continue;
    const p=geo(lon,lat),e=ground(p.x,p.z);
    ctx.fillStyle=waterAt(p.x,p.z)?"#a6cacf":e>90?"#bfcdaf":e>55?"#ced6bb":e>25?"#d8ddc6":"#e3e4d3";
    ctx.fillRect(x,y,cell+.3,cell+.3);
  }
  hits=[];const selected=route();
  const sorted=[...corridors].sort((a,b)=>Number(a[0]===selected)-Number(b[0]===selected));
  for(const [id] of sorted)for(const line of traces[id]){
    ctx.beginPath();let px=0,py=0;
    for(const [[lon,lat],i] of line.map((pair,i)=>[pair,i] as const)){
      const [x,y]=xy(lon,lat);
      if(!i)ctx.moveTo(x,y);else {ctx.lineTo(x,y);hits.push({x:px,y:py,u:x,v:y,id});}px=x;py=y;
    }
    ctx.lineJoin="round";ctx.lineCap="round";ctx.lineWidth=id===selected?5:id==="5"||id==="805"?3:1.8;
    ctx.strokeStyle=id===selected?"#226b49":id==="5"||id==="805"?"#667e6b":"#8b9889";ctx.stroke();
  }
  const stretch=sampledStretch(selected,Number(reach.value)/100,site()?.profile);
  ctx.beginPath();
  stretch.points.forEach((p,i)=>{const g=unproject(p.x,p.z),[x,y]=xy(g.longitude,g.latitude);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
  ctx.lineWidth=8;ctx.strokeStyle="#b95725";ctx.stroke();
  ctx.textBaseline="middle";ctx.lineWidth=3;ctx.strokeStyle="#eeeee4";ctx.font="600 12px system-ui";
  for(const [name,lon,lat] of [["La Jolla",-117.27,32.85],["Torrey Pines",-117.245,32.925],["Mission Valley",-117.16,32.77],["Downtown",-117.16,32.71],["Santee",-116.98,32.84],["Otay Mesa",-116.96,32.566]] as const){
    const [x,y]=xy(lon,lat);ctx.strokeText(name,x,y);ctx.fillStyle="#36483b";ctx.fillText(name,x,y);
  }
  ctx.font="italic 14px Georgia";ctx.fillStyle="#426670";
  const [ox,oy]=xy(-117.308,32.804);ctx.fillText("Pacific Ocean",ox,oy);
  ctx.font="600 12px system-ui";ctx.fillStyle="#284c39";ctx.fillText("N ↑",w-42,22);
  const split = lanes.value ? studyLaneCount(selected, choice(), site()?.profile) : 0;
  const summary = split ? `${Math.ceil(split / 2)} + ${Math.floor(split / 2)} lanes` : "Choose a lane count";
  const taper = lanes.value === "reviewed" && site()?.profile === "i5Link"
    ? " · Each carriageway widens from 14.3 to 17.9 m toward the through lanes" : "";
  document.querySelector("#detail")!.textContent=corridors.find(([id])=>id===selected)![2]+".";
  document.querySelector("#length")!.textContent=`Orange stretch · ${Math.round(stretch.length)} game m · ${summary}${taper}.`;
}
select.addEventListener("input", () => setSections());
section.addEventListener("input", setLaneChoices);
for (const el of [reach, structure, lanes]) el.addEventListener("input", refresh);
canvas.addEventListener("click",e=>{
  const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;let best=12,chosen:CorridorId|undefined;
  for(const h of hits){const dx=h.u-h.x,dy=h.v-h.y,t=Math.max(0,Math.min(1,((x-h.x)*dx+(y-h.y)*dy)/(dx*dx+dy*dy||1)));
    const distance=Math.hypot(x-h.x-t*dx,y-h.y-t*dy);if(distance<best){best=distance;chosen=h.id;}}
  if (chosen) { select.value=chosen; setSections(); }
});
download.addEventListener("click",()=>{
  try{
    const profile = site()?.profile;
    const count = studyLaneCount(route(), choice(), profile);
    const doc = freewayStudy(route(), Number(reach.value)/100, choice(), structure.value==="viaduct", "mini_san_diego", profile);
    const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=`san-diego-${profile ?? route()}-${count}-lane-${structure.value}.layout.json`;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);status.textContent="Layout exported for Mini San Diego in World Builder.";
  }catch(e){status.textContent=e instanceof Error?e.message:"Could not export this stretch.";}
});
setSections(!query.has("route"));
new ResizeObserver(draw).observe(canvas);
