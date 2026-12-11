import test from "node:test";
import assert from "node:assert/strict";
import {compareStructureRoads} from "../../scripts/gis/review-structure-roads.mjs";
const data=(geometryType,features)=>({geometryType,features,spatialReference:{wkid:6340}});
const markers=data("esriGeometryPoint",[{attributes:{BRIDGE:"fake",NAME:"ROUTE 905/5 SEPARATION",FAC:"WB"},
  geometry:{x:0,y:0}}]);
const road=(id,paths,level)=>({attributes:{roadsegid:id,rd20full:"synthetic-"+id,segstat:"M",
  f_level:level,t_level:level},geometry:{paths}});
const roads=data("esriGeometryPolyline",[road(1,[[[-8,0],[8,0]]],2),road(2,[[[0,0],[0,8]]],0),
  road(3,[[[-20,0],[-15,0]],[[15,0],[16,0]]],1)]);
test("two stacked lines at a marker stay separate; a multipart gap supplies no road",()=>{
  const result=compareStructureRoads(markers,roads);
  assert.equal(result.deckMatched,false);
  assert.equal(result.turnsVerified,false);
  const row=result.structures[0];
  assert.deepEqual(row.withinRadius.map(r=>[r.id,r.distanceM,r.endpointLevels]),[[1,0,[2,2]],[2,0,[0,0]]]);
  assert.deepEqual(compareStructureRoads(markers,{...roads,features:[roads.features[2]]}).structures[0].withinRadius,[]);
});
test("incompatible frames, partial results, repeated roads and degenerate paths fail",()=>{
  for (const bad of [{...roads,spatialReference:{wkid:4326}},{...roads,exceededTransferLimit:true},
    {...roads,features:[roads.features[0],roads.features[0]]},{...roads,features:[road(1,[[[0,0],[0,0]]],0)]}])
    assert.throws(()=>compareStructureRoads(markers,bad));
});
