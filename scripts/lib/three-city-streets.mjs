import { makePieceObject, pieceById } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { railChord } from "../../frontend/src/worldBuilder/generation/roadEdges.ts";

// Rebuild the owned groups on the supplied map draft. Other groups, object IDs,
// and editor edits outside these corridors are independent of this dressing.
export function applyThreeCityStreets(layout) {
  const groups = [
    ["west-gateway-rails", "West Ridge viaduct approach", "city-2"],
    ["east-gateway-rails", "Eastbank viaduct approach", "city-3"],
    ["orchard-signals", "Orchard Street × West Ridge Boulevard", "city-2"],
    ["assembly-signals", "Assembly Street × Eastbank Boulevard", "city-3"],
    ["railway-utilities", "Railway Avenue distribution line", "city-3"],
  ];
  const owned = new Set(groups.map(([id]) => id));
  const old = new Set(layout.groups.filter(g => owned.has(g.id)).flatMap(g => g.objectIds));
  layout.objects = layout.objects.filter(o => !old.has(o.id));
  layout.groups = layout.groups.filter(g => !owned.has(g.id));
  const members = new Map();
  for (const [id, name, parentId] of groups) {
    const group = {id, name, parentId, kind:"block", objectIds:[]};
    layout.groups.push(group);
    members.set(id, group.objectIds);
  }
  function add(group, item) {
    members.get(group).push(item.id);
    layout.objects.push(item);
  }
  for (const [city, group] of [[2, "west-gateway-rails"], [3, "east-gateway-rails"]]) {
    const road = layout.objects.find(o => o.id === `drivable-city-${city}-gateway-0`);
    const points = road.terrain.points;
    const c = Math.cos(road.yaw*Math.PI/180), s = Math.sin(road.yaw*Math.PI/180);
    const world = p => {
      const [x,y,z] = p.map((v,i) => v*road.size[i]);
      return [road.position[0]+x*c+z*s, road.position[1]+y, road.position[2]-x*s+z*c];
    };
    for (const side of [0,1]) {
      const edge = [];
      for (let i=0; i<points.length; i+=2) {
        const a=world(points[i+side]), b=world(points[i+1-side]);
        const inset=.25/Math.hypot(b[0]-a[0],b[2]-a[2]);
        edge.push(a.map((v,j) => v+(b[j]-v)*inset));
      }
      // Stop before either intersection's turning envelope. Clip by metres so
      // the Eastbank and West Ridge curves can use different station spacing.
      const lengths = edge.slice(1).map((b,i) => Math.hypot(b[0]-edge[i][0],b[2]-edge[i][2]));
      const total = lengths.reduce((a,b) => a+b,0);
      let distance=0;
      lengths.forEach((length,i) => {
        const start=Math.max(0,(10-distance)/length), end=Math.min(1,(total-10-distance)/length);
        if (end>start && (end-start)*length>.05) {
          const at = t => edge[i].map((v,j) => v+(edge[i+1][j]-v)*t);
          const rail=railChord(`${group}-${side}-${i}`,at(start),at(end));
          rail.name = road.name+" · shoulder rail";
          add(group,rail);
        }
        distance+=length;
      });
    }
  }
  const fixture=(group,id,piece,name,position,yaw) =>
    add(group,makePieceObject(pieceById(piece),id,name,position,yaw));
  const freight=layout.objects.filter(o=>/^freight-(east|west|north|south)bound-(post|head)$/.test(o.id));
  if(freight.length!==8) throw Error("Missing surveyed Freight Street signal assembly");
  for(const [group,x,name] of [["orchard-signals",-1220,"Orchard Street"],["assembly-signals",1570,"Assembly Street"]]) {
    for(const source of freight) {
      const item=structuredClone(source);
      item.id=group+source.id.slice("freight".length);
      item.name=name+" · "+source.id.slice("freight-".length).replace("-"," ");
      item.position[0]+=x-1310;
      add(group,item);
    }
  }
  // Place the shafts along the north sidewalk, between junctions and off the
  // service aprons. Each span has three wires and a modest catenary sag.
  const group="railway-utilities", z=-71.9, y=.205;
  const stations=Array.from({length:12},(_,i)=>1199+43*i);
  stations.forEach((x,i)=>{
    fixture(group,`railway-pole-${i}`,"utility-pole","Railway Avenue · distribution pole",[x,y,z],0);
    if(i===0)return;
    const run=x-stations[i-1], sag=.9, pieces=6, parts=[];
    const height=t=>sag*(1-4*t*(1-t));
    for(const offset of [-1.232,0,1.232]) {
      for(let j=0;j<pieces;j++) {
        const a=j/pieces,b=(j+1)/pieces, ya=height(a),yb=height(b);
        parts.push({shape:"box",position:[(a+b)/2-.5,.05+(ya+yb)/2,offset/2.8],
          size:[1/pieces,.04,.04/2.8],rise:yb-ya,solid:false});
      }
    }
    add(group,{id:`railway-wires-${i}`,name:"Railway Avenue · overhead conductors",piece:"utility-wires",
      position:[x-run/2,y+9.76-sag-.05,z],size:[run,1,2.8],yaw:0,color:"#393b3a",locked:false,solid:false,parts});
  });
}
