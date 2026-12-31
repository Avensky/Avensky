import assert from "node:assert/strict";
import test from "node:test";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import { palmWest } from "../src/world/palmWest.ts";
import { westSection } from "../src/world/palmWestSurface.ts";
import { palmDivider } from "../src/worldBuilder/roads/palmMedians.ts";
import { palmSection } from "../src/worldBuilder/roads/streetSection.ts";

test("Thermal and 18th serve eastbound Palm without painting through the raised bed",t=>{
  const layers=palmWest();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  for(const name of ["Thermal","18th"]) {
    const {x,half}=west.junctions.find(j=>j.name===name);
    const stop=westSection(x+half)[4]+5.3;
    const sides=new Set(), arrow=[];
    for(const {layer,geometry} of layers) {
      if(![3,4,8,18].includes(layer)) continue;
      const p=geometry.attributes.position;
      for(let i=0;i<p.count;i+=3) {
        if(Math.abs(p.getX(i)-x)>30) continue;
        const triangle=[i,i+1,i+2].map(k=>[p.getX(k),p.getY(k),p.getZ(k)]);
        // Check whole triangles so a solid bar spanning the bed cannot slip through.
        if(triangle.every(([u,y])=>y>westSection(u)[1]+4)) continue;
        assert.ok([-1,1].some(d=>triangle.every(([u,,v])=>
          d*(v-palmDivider(u,westSection(u)[2],d))>0)),name+" median");
        if(layer!==3) continue;
        if(triangle.every(([u,,v])=>u>x && u<x+half && v>stop+3 && v<stop+9))
          arrow.push(...triangle);
        const lateral=triangle.map(([u,,v])=>v-westSection(u)[2]);
        if(name==="Thermal") {
          if(triangle.every(([u])=>Math.abs(u-x)>half+1 && Math.abs(u-x)<half+5)
            && Math.max(...lateral)-Math.min(...lateral)>.4)
            sides.add(Math.sign(lateral[0]));
        } else if(Math.abs(p.getX(i)-x)<half && Math.abs(Math.abs(lateral[0])-palmSection.edge(1))<.1)
          sides.add(Math.sign(lateral[0]));
      }
    }
    assert.deepEqual(sides,new Set([-1,1]),name==="Thermal"?"split crosswalk":"through dashes");
    // The northbound arrowhead points east, with no corresponding left head.
    const tail=arrow.filter(([,,v])=>v>stop+7.5).map(([u])=>u);
    const center=(Math.min(...tail)+Math.max(...tail))/2;
    assert.ok(arrow.some(([u])=>u>center+1),name+" right turn");
    assert.ok(arrow.every(([u])=>u>center-.3),name+" no left turn");
  }
});
