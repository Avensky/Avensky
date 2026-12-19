import type {LayoutObject, V3} from '../document/layoutDocument.ts';
import {terrainPatch} from '../document/terrainGrid.ts';
import {landSurvey} from './landSurvey.ts';
import type {integrateSouthBayCorridors, SouthBayRoad, SouthBayRow} from './southBayCorridors.ts';

type Native = ReturnType<typeof integrateSouthBayCorridors>;
type Row = [V3, V3];
const length = (a:V3,b:V3) => Math.hypot(b[0]-a[0],b[2]-a[2]);
const move = (p:V3,d:V3,n:number):V3 => [p[0]+d[0]*n,p[1],p[2]+d[2]*n];
const unit = (a:V3,b:V3):V3 => [(b[0]-a[0])/length(a,b),0,(b[2]-a[2])/length(a,b)];
const right = ([dx,,dz]:V3):V3 => [-dz,0,dx];
const mid = ([a,b]:Row):V3 => a.map((v,k)=>(v+b[k])/2) as V3;
const cross = (p:V3,n:V3,half:number):Row => [move(p,n,-half),move(p,n,half)];

// Surveyed SR-905 and I-5 use right then left for their eastbound and
// northbound pavement edges respectively. Return the actual deck socket.
function deck(objects:LayoutObject[],id:string,i:number):Row {
  const item=objects.find(o=>o.id===id);
  if (!item?.terrain || item.terrain.columns!==2 || item.yaw!==0)
    throw Error('Otay missing its surveyed port at '+id);
  return [0,1].map(side=>item.terrain!.points[i*2+side].map((v,k)=>
    item.position[k]+item.size[k]*v)) as Row;
}

// The last two stations skirt an existing shoulder. Add only the extra
// pavement, then move the two guides onto the retained lanes across the
// taper. No second set of triangles overlays the receiving carriageway.
function landing(objects:LayoutObject[],id:string,i:number,east:boolean,half:number) {
  const step=east?1:-1,a=deck(objects,id,i),b=deck(objects,id,i+step);
  const side=east?0:1;
  const outward=unit(a[1-side],a[side]),axis=unit(mid(a),mid(b));
  const start=move(a[side],outward,half),node=mid(b);
  const rows:Row[]=[[a[side],move(a[side],outward,half*2)],
    [b[side],move(b[side],unit(b[1-side],b[side]),3)]];
  const normal=right(unit(node,mid(deck(objects,id,i+step*2))));
  const target=move(node,normal,id==='bi-i5-0-0'?9.925:6.275);
  if(id==='bi-i5-0-0'){
    // At this bend the guide follows the middle of the outer two lanes.
    // Share the small heading difference equally between their sockets.
    const delta=right(unit(start,target));
    target[0]+=(delta[0]-normal[0])*1.825;
    target[2]+=(delta[2]-normal[2])*1.825;
  }
  return {id,start,node,rows,axis,target};
}

function curve(points:V3[],b:V3,c:V3,d:V3,n:number) {
  const a=points.at(-1)!;
  for(let i=1;i<=n;i++){
    const t=i/n,u=1-t;
    points.push(a.map((x,k)=>u*u*u*x+3*t*u*u*b[k]+3*t*t*u*c[k]+t*t*t*d[k]) as V3);
  }
}

/** A southbound approach splits before Otay Mesa. The outside pair
 * climbs to the eastbound viaduct. Its outer lane also feeds a separate
 * westbound slip. The inside pair runs below SR-905, then over I-5. */
export function installOtayFork(native:Native) {
  const objects=native.layout.objects,ground=landSurvey(objects.filter(o=>o.id.startsWith('binational-land-')));
  const parent=native.roads.find(r=>r.id==='i805-south-11')!;
  const row=parent.rows.at(-2)!,cap=parent.rows.at(-1)!,p=row.slice(0,3) as V3;
  const n:V3=[row[3],0,row[4]],axis:V3=[row[4],0,-row[3]],node=move(p,n,5.475);
  const trunk=landing(objects,'bi-i5-0-0',2,false,5.4);
  const east=landing(objects,'bi-sr905-2',0,true,5.4);
  const west=landing(objects,'bi-sr905-0',4,false,3.6);

  const sb=[move(p,n,-3.65)],eb=[move(p,n,3.65)];
  curve(sb,move([sb[0][0],23,sb[0][2]],axis,47),[1542,22,1751],[1525,19.5,1800],6);
  curve(sb,[1502,16,1866],[1437,9.5,1953],[1396,9.5,2005],5);
  curve(sb,[1333,9.5,2085],[1269,14.2,2143],[1250,13.7,2204],5);
  curve(sb,[1229,13.1,2273],[1305,7.2,2263],trunk.start,6);
  curve(eb,move([eb[0][0],22.8,eb[0][2]],axis,52),[1496,25.7,1730],[1485,29,1775],6);
  const split=eb.length-1;
  curve(eb,[1464,35.3,1861],[1466,39.5,1981],[1512,43.2,2048],7);
  curve(eb,[1569,47.8,2131],[1637,46.8,2120],[1696,45.3,2101],8);
  curve(eb,[1720,44.7,2093],[1748,44.4,2091],east.start,2);
  const splitRight=right(unit(eb[split-1],eb[split+1]));
  const wb=[move(eb[split],splitRight,1.825)];
  const edge=move(eb[split+1],right(unit(eb[split],eb[split+2])),5.4);
  wb.push(move(edge,splitRight,3.6));
  curve(wb,[1445,34,1863],[1457,29,1897],[1448,25.5,1948],4);
  curve(wb,[1439,22,2000],[1422,20,2029],west.start,5);
  const eastId='otay-905-east',westId='otay-905-west';
  const splitId='otay:west-exit';
  native.source={...native.source,connections:[...native.source.connections,{
    from:eastId,to:westId,fromEdge:eastId,toEdge:westId,via:splitId,kind:'exit'}]};

  function install(id:string,name:string,points:V3[],end:ReturnType<typeof landing>,piers:number[]) {
    const slip=id===westId,count=slip?1:2,width=slip?7.2:10.8,from=slip?splitId:parent.to,to='native:'+end.id;
    const normals=points.map((_,i)=>i===0?(slip?splitRight:n):right(
      i===points.length-1?end.axis:unit(points[i-1],points[i+1])));
    const mesh=points.map((q,i)=>cross(q,normals[i],width/2));
    if (!slip) {
      const base=cap.slice(0,3) as V3;
      mesh[0]=id===eastId?[base,move(base,n,cap[7])]:[move(base,n,-cap[6]),base];
      mesh[1]=cross(points[1],normals[1],4.1);
    } else {
      // Extend only the outside edge, leaving the guide on the parent
      // lane through the first panel of the branching taper.
      const first=move(eb[split],splitRight,5.4);
      mesh[0]=[first,move(first,splitRight,2.5)];
      mesh[1]=[edge,move(edge,splitRight,7.2)];
    }
    mesh.pop();
    mesh.push(...end.rows);
    const guides=points.map((q,i)=>move(q,normals[i],slip?0:1.825));
    guides.push(end.target);
    // Retain the low point under SR-905 as the through route chunk boundary.
    let station=0;
    const rows:SouthBayRow[]=points.map(([x,y,z],i)=>{
      if(i)station+=length(points[i-1],points[i]);
      return [x,y,z,normals[i][0],normals[i][2],station,width/2,width/2];
    });
    station+=length(points.at(-1)!,end.target);
    rows.push([...end.target,normals.at(-1)![0],normals.at(-1)![2],station,width/2,width/2]);
    const road:SouthBayRoad={id,name,kind:'transition',lanes:{forward:count,backward:0},width,
      from,to,oneWay:true,rows,length:station,points:[...points,end.target]};
    native.roads.push(road);
    const cuts=end===trunk?[0,11,rows.length-1]:[0,rows.length-1];
    for(let i=1;i<cuts.length;i++){
      const start=cuts[i-1],stop=cuts[i],first=start===0,last=stop===rows.length-1;
      const item=terrainPatch('south-bay-'+id+(first?'':'-merge'),name,mesh.slice(start,stop+1),'#515961','terrain-grid','firm');
      item.terrain!.traffic='one-way';
      objects.push(item);
      native.sectionCatalog[item.id]={roadId:id,name,kind:road.kind,lanes:road.lanes,oneWay:true,
        first,last,fromNode:from,toNode:to,startStation:rows[start][5],endStation:rows[stop][5],
        sourceStartRow:start,sourceEndRow:stop,retainedSourceRows:rows.slice(start,stop+1).map((_,k)=>k+start),
        guideRows:guides.slice(start,stop+1),navStart:guides[start],navEnd:guides[stop],
        ...(first&&{nativeStartNode:slip?wb[0]:node}),...(last&&{nativeEndNode:end.node}),
        externalRoadPrefixes:last?[end.id]:[],allowedNextRoads:id===eastId?[westId]:[],
        sourceTransform:{position:item.position,size:item.size,yaw:item.yaw}};
    }
    for(const k of piers){
      const [x,y,z]=points[k],floor=(ground(x,z)??0)-.35;
      objects.push({id:'south-bay-'+id+'-pier-'+k,name:name+' · pier',piece:'bridge-support',
        position:[x,floor,z],size:[2.4,y-floor-.18,2.4],yaw:0,color:'#b9af98',solid:true,locked:false,
        parts:[{shape:'box',position:[0,.5,0],size:[1,1,1],solid:true}]});
    }
  }
  install('otay-i5-south','I-805 south · San Ysidro',sb,trunk,[3,6,8,10,14,18,21]);
  install(eastId,'I-805 south to SR-905 east',eb,east,[5,7,10,12,15,18,21]);
  install(westId,'I-805 south to SR-905 west',wb,west,[3,7]);
}
