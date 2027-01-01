// Node 24. Fit Palm's two freeway approaches together. Keep the cycle crossing,
// soil, guide and both acceleration lanes tied to the same pavement edges.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {buildPalmSeats} from "../src/worldBuilder/roads/bridgeSeat.ts";
import {samplePalm} from "../src/world/palmAvenue.ts";
import {gradePalmSouth,southRampFill} from "../src/worldBuilder/roads/palmSouth.ts";
import {buildPalmCycle} from "../src/worldBuilder/roads/palmCycle.ts";
import {buildPalmLoop} from "../src/worldBuilder/roads/palmLoop.ts";
import {i5NorthGrade} from "../src/worldBuilder/roads/i5NorthGrade.ts";
import {i5NorthX} from "../src/worldBuilder/roads/i5NorthAlignment.ts";
import {ease} from "../src/worldBuilder/roads/exitApproach.ts";

const out=process.argv[2]??"--check";
const read=name=>readFileSync(new URL("../../avenlab-server/src/world/"+name+".json",import.meta.url),"utf8");
const source=read("palmCrossing"), inventory=read("palmNorth");
const p=JSON.parse(source), n=JSON.parse(inventory);
const snap=v=>+v.toFixed(4);
const point=(...xyz)=>xyz.map(snap);
const previous=southRampFill(p.low,p.lowJoin,p.south);
const fillIndex=p.banks.findIndex(t=>JSON.stringify(t)===JSON.stringify(previous[0]));
assert.ok(fillIndex>=0,"Missing south ramp fill");
assert.deepEqual(p.banks.slice(fillIndex,fillIndex+previous.length),previous);

// Preserve the shared landing north of Palm and the marked southbound
// shoulder. Interpolate its small crown offset down to zero before the bend.
p.south=p.south.map(([z,x,y])=>z<=14605?[z,x,y]:
  point(z,x,i5NorthGrade(z)+.12*ease(14796,14609,z)));
p.north=[...p.north.filter(([z])=>z<14884).map(([z,x,y])=>z<=14609?[z,x,y]:point(z,x,i5NorthGrade(z))),
  ...[14884,14915,14950,14980,15010,15035,15060,15090].map(z=>point(z,i5NorthX(z),i5NorthGrade(z)))];
for(const row of p.lowJoin) if(row[2]>=14820)
  row[1]=snap(samplePalm(p.south,row[2])[2]);
Object.assign(p,gradePalmSouth(p.low,p.lowJoin));
p.banks.splice(fillIndex,previous.length,...southRampFill(p.low,p.lowJoin,p.south));

// Palm's exit leaves the freeway at the tapered shoulder. Interpolate
// to the retained signal landing rather than sampling the roadside bank.
const grade=new Map([[14740,8.56],[14765,7.55],[14790,6.63],[14810,6.05],
  [14830,5.6],[14850,5.3],[14865,5.25],[14875,5.32]]);
n.exit=n.exit.map(([z,l,r,y,h])=>{
  if (z>=14884) {
    const [,x,level]=samplePalm(p.north,z);
    return point(z,x+8.95,x+8.95+(r-l),level,level);
  }
  return [z,l,r,grade.get(z)??y,grade.get(z)??h];
});
n.routes.diverge=[[0,0,15080],...n.routes.diverge.filter(([, ,z])=>z<15080)].map(([x,,z])=>{
  if(z<14884)return point(x,samplePalm(n.exit,z)[3],z);
  const [,center,level]=samplePalm(p.north,z);
  return point(center+5.475+6.675*ease(14950,14884,z),level,z);
});

// Replace only the two strips under the freeway bend and the exit.
// Locate them by their seam vertices so repeat builds remain identical.
function strip(rows,profile) {
  return rows.slice(1).flatMap((row,i)=>{
    const a=profile(rows[i]),b=profile(row);
    return a.slice(1).flatMap((_,j)=>[[a[j],b[j],b[j+1]],[a[j],b[j+1],a[j+1]]]);
  });
}
function replaceBank(start,end,faces,after=0) {
  const anchor=n.banks.findIndex(([[x,,z]])=>z===start[1] && x===start[0]);
  const a=anchor+after;
  const b=n.banks.findIndex(([[x,,z]],i)=>i>a && z===end[1] && x===end[0]);
  assert.ok(anchor>=0 && b>a,"Missing Palm road bank");
  n.banks.splice(a,b-a,...faces);
}
replaceBank([7139,14671.5],[7053.29,14105.387],strip(n.exit,([z,l,r,y,h])=>{
  const [,cx,level]=samplePalm(p.north,z);
  const left=z===14671.5?7139:Math.max(l-12,cx+8.45);
  return [point(left,level-.45,z),point(l,y-.25,z),point(r,h-.25,z),point(r+12,level-.45,z)];
}));
// Start after the last pair beneath the Main Street landing. Hold the
// center of the fill 47 cm below the pavement and taper each outside toe.
replaceBank([7061,14520],[7091,14575.387],strip(p.north.filter(([z])=>z>=14609),
  ([z,x,h])=>[point(x-17,h-1.7,z),point(x-9,h-.47,z),
    point(x+9,h-.47,z),point(x+21,h-1.7,z)]),2);

function save(name,data,keys,raw) {
  if(out==="--check")return assert.deepEqual(data,JSON.parse(read(name)),name+" is stale");
  mkdirSync(out,{recursive:true});
  if(!keys)raw=JSON.stringify(data,null,2)+"\n";
  for(const key of keys??[]) {
    const indent=key==="diverge"?"    ":"  ";
    const rows=key==="diverge"?data.routes.diverge:data[key];
    const start=indent+'"'+key+'": [\n',end="\n"+indent+"]";
    const a=raw.indexOf(start),b=raw.indexOf(end,a);
    assert.ok(a>=0 && b>a,key);
    raw=raw.slice(0,a+start.length)+rows.map(row=>indent+"  "+JSON.stringify(row)).join(",\n")+raw.slice(b);
  }
  assert.deepEqual(JSON.parse(raw),data);
  writeFileSync(resolve(out,name+".json"),raw);
}
const loop=buildPalmLoop(p);
const cycle=buildPalmCycle(p,n.span);
save("palmLoop",loop,["rows","deck","soil","route"],read("palmLoop"));
save("palmCycle",cycle);
const seats=buildPalmSeats(p);
save("palmSeats",seats,[],JSON.stringify(seats).replace(/\],\[/g,"],\n[")+"\n");
save("palmNorth",n,["exit","banks","diverge"],inventory);
save("palmCrossing",p,["north","south","low","lowJoin","banks"],source);
