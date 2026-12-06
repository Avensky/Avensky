import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { mountainPass, type PassRecipe } from "./mountainPass.ts";

// Replay the original scatter on the unrounded grid. Surveying the serialized
// terrain instead loses enough precision to mistake an untouched root for an edit.
export function legacySummit(recipe:PassRecipe):WorldLayout {
  const props:LayoutObject[]=[];
  const density=recipe.biome==="forest"?12:recipe.biome==="hills"?4:2;
  const sand=recipe.biome==="desert";
  const original=mountainPass({...recipe,ridgeLoop:false},(grid,crossing,rng)=>{
    for(let i=0;i<grid.length-1;i++) for(let n=0;n<density;n++) {
      const j=Math.floor(rng()*20),u=rng(),v=rng();
      const a=grid[i][j],b=grid[i+1][j],c=grid[i][j+1],d=grid[i+1][j+1];
      const p=a.map((x,l)=>u+v<=1?x*(1-u-v)+b[l]*u+c[l]*v:
        d[l]*(u+v-1)+b[l]*(1-v)+c[l]*(1-u)) as V3;
      if(p[1]<-3 || Math.abs(p[0])<32 || (Math.abs(p[2]-crossing)<13 && Math.abs(p[0])<68)) continue;
      const rock=sand || rng()<.14, h=rock?2+rng()*9:6+rng()*13, w=rock?h*1.45:h*.4;
      p[1]-=rock?h*.35:.28;
      props.push(colliderBox("pass-prop-"+props.length,rock?"scenic-rock":"scenic-pine",p,[w,h,w],
        rock?(sand?"#975f42":"#72776d"):["#224d39","#355934","#43673c"][n%3],rng()*360,false));
    }
  });
  const count=Math.min(props.length,1400);
  const scatter=Array.from({length:count},(_,i)=>props[Math.floor(i*props.length/count)]);
  original.objects=original.objects.filter(o=>!o.id.startsWith("pass-prop-")).concat(scatter);
  original.groups!.find(g=>g.id==="forest")!.objectIds=scatter.map(o=>o.id);
  return original;
}

// An export can reorder JSON keys. Object, group and membership arrays must
// still match exactly, as must every authored transform and terrain vertex.
function same(a:unknown,b:unknown):boolean {
  if(a===b) return true;
  if(!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length &&
    keys.every(key=>Object.hasOwn(b,key) && same(Reflect.get(a,key),Reflect.get(b,key)));
}

export function rebuildSummit(doc:WorldLayout):WorldLayout {
  const match=/^Summit Crossing · (\d{1,10})$/.exec(doc.title);
  if(!match || Number(match[1])>0xffffffff) {
    if(doc.title.endsWith(" · Ridge loop")) throw Error("This Summit Crossing already has a ridge loop.");
    throw Error("Open an original Summit Crossing project with its generated seed in the title.");
  }
  const byId=new Map(doc.objects.map(o=>[o.id,o]));
  const color=byId.get("slope-0-0")?.color;
  const biome=color==="#ae7d58"?"desert":color==="#779553"?"hills":color==="#577343"?"forest":null;
  if(!biome) throw Error("Summit terrain was edited or removed. Create a separate ridge loop to keep this draft.");
  const recipe:PassRecipe={
    seed:Number(match[1]),biome,levels:byId.has("garage-ramp")?2:1,
    flicker:byId.get("bore-light-0-1")?.piece==="pass-flicker",
  };
  const original=byId.get("pass-prop-0")?.name==="pass-prop-0"?legacySummit(recipe):mountainPass(recipe);
  if(!same(doc,original))
    throw Error("Summit pieces, groups or settings were edited, locked, added or removed. Create a separate ridge loop to keep this draft.");
  return mountainPass({...recipe,ridgeLoop:true});
}
