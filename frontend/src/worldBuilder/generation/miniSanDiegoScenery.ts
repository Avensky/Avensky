import type { LayoutGroup, LayoutObject, V3 } from "../document/layoutDocument.ts";
import { geiselLibrary, geiselSite } from "./geiselLibrary.ts";
import { aquariumSite, birchAquarium } from "./birchAquarium.ts";
import { geoLandmark } from "./geoLandmarks.ts";
import { ground, waterAt } from "./miniSanDiegoGeo.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad, type SanDiegoRoadPath } from "./miniSanDiegoRoads.ts";
import { airfield, catalogPiece, clearance, garage, garden, laidLot, local, museumQuay, type Rect, type Site } from "./miniSanDiegoDestinations.ts";
import { coastalHomes, hillsideHome } from "./laJollaHomes.ts";
import { landSurvey } from "./landSurvey.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { colliderBox } from "./excavation.ts";
import { fitTorreyGrove } from "./torreyPineGrove.ts";

type RoadNetwork = ReturnType<typeof miniSanDiegoRoads>;
type Station = {x:number; y:number; z:number; dx:number; dz:number};
function stations(path:SanDiegoRoadPath, spacing:number, start:number) {
  const result:Station[]=[];
  let progress=0, next=start;
  for(let i=1;i<path.points.length;i++){
    const a=path.points[i-1], b=path.points[i], dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);
    for(; next<progress+len; next+=spacing){
      const t=(next-progress)/len;
      result.push({x:a[0]+t*dx,y:a[1]+t*(b[1]-a[1]),z:a[2]+t*dz,dx:dx/len,dz:dz/len});
    }
    progress+=len;
  }
  return result;
}
const commercial=["retailtower","shop-03b-3x2-level-1","arcade","bookstore","flatiron","comedy","cafe","corneroffice","office","tower","laundry"];
const homes=["ridge-bungalow","suburbs-juniper-house","ridge-duplex","suburbs-willow-court","suburbs-maple-house","ridge-courtyard-house","suburbs-garden-row","suburbs-elm-apartments","suburbs-park-apartments","suburbs-linden-house"];
const workshops=["industrial-brick-commercial","industrial-yellow-brick-works","industrial-dockside-works","industrial-canal-works","eastbank-public-works","industrial-freight-court"];
const businesses=["Seaport Books","Bay City Cinema","Pacific Offices","Market Arcade","Civic Coffee","Indigo Apparel","Harbor Offices","Broadway Theater","Cedar & Union","Bluewater Hotel","Market Studios"];
const species=["stage-tree-acacia-2","stage-tree-oak-1","stage-tree-birch-1","stage-tree-sycamore","stage-tree-maple-2","stage-tree-juniper-1","stage-tree-pine-3"];
const hillTrees = ["stage-tree-oak-1", "stage-tree-juniper-1", "stage-tree-sycamore", "stage-tree-pine-3", "stage-tree-birch-1"];
const palm="coastal-feather-palm";
const toDegrees=180/Math.PI;
const cornerSigns=[[-1,-1],[-1,1],[1,-1],[1,1]];

/** District frontages, ship, gardens, airport and B1 garage share the surveyed road sockets. */
export function miniSanDiegoScenery({paths,junctions}: RoadNetwork) {
  const objects:LayoutObject[]=[],groups:LayoutGroup[]=[], cutouts:Rect[]=[], reserved:Site[]=[], terraces:Site[]=[];
  reserved.push(aquariumSite,geiselSite);
  const rims:Site[]=[];
  const parcels: {item: LayoutObject; group: string; title: string; maxRelief: number}[] = [];
  const planting: LayoutObject[] = [];
  const wards=new Map<string,LayoutGroup>();
  function add(id:string,name:string,items:LayoutObject[]) {
    if(!items.length)return;
    let g=wards.get(id);
    if(!g){g={id:"sd-places-"+id,name,kind:"district",parentId:null,objectIds:[]};groups.push(g);wards.set(id,g);}
    g.objectIds.push(...items.map(o=>o.id));objects.push(...items);
  }
  const ramp=garage(junctions.garage);
  cutouts.push(ramp.cutout);reserved.push(ramp.site);rims.push(ramp.site);
  add("market","Market Street underground parking",ramp.objects);
  const terminal=airfield(junctions.airport);
  terraces.push(...terminal.sites);reserved.push(...terminal.sites);
  add("lindbergh","Lindbergh Field · airport and short stay",terminal.objects);
  const quay=museumQuay(junctions.midway,0);
  add("museum","Embarcadero · museum berth",quay);
  reserved.push(...quay.slice(0,2).map(o=>({x:o.position[0],z:o.position[2],y:o.position[1],w:o.size[0],d:o.size[2],yaw:o.yaw})));
  function space(s:Site,margin=1.5) {
    if(waterAt(s.x,s.z))return false;
    // Sample every parcel edge, including concave bends where its corner
    // distances alone would miss a road running through the middle of a side.
    for(const [u,v] of [...cornerSigns,[-1,0],[1,0],[0,-1],[0,1],[0,0]]) {
      const [x,z]=local(s,u*s.w/2,v*s.d/2);
      const nearest=nearestSanDiegoRoad(paths,x,z);
      if(waterAt(x,z)||nearest.distance<nearest.width/2+margin)return false;
    }
    // Separating axes avoid discarding adjacent oblong sites along a shared curb.
    return reserved.every(other=>{
      const t=(s.yaw-other.yaw)*Math.PI/180,c=Math.abs(Math.cos(t)),q=Math.abs(Math.sin(t));
      function apart(a:Site,b:Site) {
        const rot=a.yaw*Math.PI/180,dx=b.x-a.x,dz=b.z-a.z;
        return Math.abs(dx*Math.cos(rot)-dz*Math.sin(rot))>(a.w+c*b.w+q*b.d)/2+1 ||
          Math.abs(dx*Math.sin(rot)+dz*Math.cos(rot))>(a.d+q*b.w+c*b.d)/2+1;
      }
      return apart(s,other)||apart(other,s);
    });
  }
  function makeGarden(id:string,kind:"duck"|"park",site:Site) {
    const park=garden(id,kind,site);
    reserved.push(site); rims.push(site); cutouts.push(park.cutout);
    add("parks","Bay parks and canyon gardens",park.objects);
  }
  const park=junctions.park;
  // The east end of Park Terrace opens onto the reflecting pond.
  makeGarden("terrace","park",{x:park[0]+24,z:park[2]-3,y:park[1],w:40,d:40,yaw:0});
  const shores=junctions.shores;
  const coveCandidates=[[33,-15],[-33,2],[16,32],[35,18]];
  for(const [dx,dz] of coveCandidates){
    const site={x:shores[0]+dx,z:shores[2]+dz,w:18,d:18,y:ground(shores[0]+dx,shores[2]+dz),yaw:0};
    if(space(site)){makeGarden("shores","duck",site); break;}
  }
  const downtown=paths.filter(p=>p.id.startsWith("sd-city-"));
  const districtPaths=[...downtown,...paths.filter(p=>["sd-harbor","sd-island","sd-strand","sd-mission","sd-foothills","sd-summit","sd-valley","sd-torrey"].includes(p.id))];
  function frontage(s:Station,path:SanDiegoRoadPath,side:number,w:number,d:number,gutter=2.8):Site{
    const offset=side*(path.width/2+gutter+d/2);
    return {x:s.x+s.dz*offset,z:s.z-s.dx*offset,y:s.y,w,d,yaw:-Math.atan2(s.dz,s.dx)*toDegrees+(side>0?0:180)};
  }
  function boundsFloor(s:Site) {
    const corners=cornerSigns.map(([u,v])=>ground(...local(s,u*s.w/2,v*s.d/2)));
    return {high:Math.max(...corners),low:Math.min(...corners)};
  }
  // Anchor the skyline and a public forecourt first. The crown and its podium
  // stay together at every distance in the municipal core.
  const core=paths.find(p=>p.id==="sd-city-broadway")!;
  const priority=stations(core,14,25);
  for(const [kind,w,d] of [["tower",23,24],["museum",20,19],["plaza",18,17]] as const){
    let placed=false;
    for(const station of priority){
      for(const side of [-1,1]){
        const site=frontage(station,core,side,w,d,3.6);
        if(!space(site))continue;
        site.y=boundsFloor(site).high;
        const landmark=geoLandmark(kind,"sd-landmark-"+kind,[site.x,site.y,site.z],w,d,site.yaw);
        if(kind!=="plaza")landmark.destruction={enabled:true,hp:2300,smallArms:0,cannon:1,bomb:1.5,rubble:"clear"};
        else terraces.push(site);
        reserved.push(site);add("civic","Civic Center and skyline",[landmark]);placed=true;break;
      }
      if(placed)break;
    }
  }
  const shopping = new Map([["sd-city-ballpark", "north-market-galleria"], ["sd-city-cedar", "west-arcade-hall"]]);
  const parkingRoads=["sd-city-union","sd-city-ballpark","sd-city-cedar","sd-harbor","sd-island","sd-foothills"];
  for(const id of parkingRoads){
    const road=paths.find(p=>p.id===id)!;
    let placed=false;
    for(const station of stations(road,19,20)){
      for(const side of [1,-1]){
        // Parked cars face the rear boundary, leaving a full-depth open aisle
        // against the curb. Drivers can turn directly in from the public road.
        const site=frontage(station,road,side,29,15,0.38);
        if(!space(site,0)||boundsFloor(site).high-boundsFloor(site).low>4)continue;
        site.y=station.y+.08;
        const hallKey=shopping.get(id);
        if(hallKey) {
          const hall=catalogPiece(id+"-shopping",hallKey,[0,0,0],site.yaw,.72);
          const [x,z]=local(site,0,-(site.d+hall.size[2])/2-1.5);
          const pad={...site,x,z,w:hall.size[0],d:hall.size[2]};
          if(!space(pad)||Math.abs(boundsFloor(pad).high-site.y)>3.5)continue;
          hall.position=[x,site.y,z]; reserved.push(pad);terraces.push(pad);
          add("retail","Apparel and shopping halls",[hall]);
        }
        reserved.push(site);terraces.push(site);
        const name=road.name.split(" · ")[0]+" public lot";
        add("parking","Public lots and shopping forecourts",laidLot(id+"-parking",name,site,1));
        placed=true;break;
      }
      if(placed)break;
    }
  }
  let seq=0;
  // Infill existing residential streets away from the restored campus and bluff.
  const residential = districtPaths.filter(path => ["sd-mission","sd-island","sd-foothills"].includes(path.id));
  const frontages = [...districtPaths.map(path => ({path,infill:false})), ...residential.map(path => ({path,infill:true}))];
  let extraHomes = 0;
  for(const {path,infill} of frontages){
    const city=downtown.includes(path),harbor=path.id==="sd-harbor", canyon=path.id==="sd-valley";
    const choices=city?commercial:harbor?workshops:homes;
    const spacing=city?12:harbor?34:canyon?170:path.id==="sd-foothills"?95:63;
    const group=city?"downtown":harbor?"docklands":"neighborhood";
    for(const station of stations(path,spacing,infill ? 12+spacing/2 : 12)){
      for(const side of [-1,1]){
        if (infill && extraHomes >= 6) break;
        seq++;
        // UC San Diego and the bluff are a campus and an open coastal mesa.
        // Keep the public vista west and the library sightline east of the drive.
        if (path.id === "sd-torrey" && station.z < -2110 && station.z > -2490) continue;
        const index=(seq*7+Math.floor(station.z/71))%choices.length;
        const key=choices[(index+choices.length)%choices.length];
        const item=catalogPiece("sd-parcel-"+seq,"prefab-tricities-"+key,[0,0,0]);
        const scale=city?.88:harbor?.85:.83;
        item.size=item.size.map(n=>n*scale) as V3;
        const site=frontage(station,path,side,item.size[0],item.size[2],city?3.2:harbor?4:9+seq%6);
        if(!space(site))continue;
        const {high,low}=boundsFloor(site);
        if(high-low>(city?4.6:5.4))continue;
        site.y=high-.09;
        if(city && (key==="tower" || key==="retailtower" || key==="corneroffice" || key==="office"))item.size[1]*=1.12+seq%5*.12;
        item.position=[site.x,site.y,site.z];item.yaw=site.yaw;
        if(city)item.name=businesses[(seq+choices.indexOf(key))%businesses.length];
        item.destruction={enabled:true,hp:city?1650:950,smallArms:0,cannon:1,bomb:1.5,rubble:"clear"};
        reserved.push(site);
        if (infill) extraHomes++;
        parcels.push({item, group, title:city?"Downtown storefronts and towers":harbor?"North Harbor workshops":"Hillside and island neighborhoods", maxRelief: city ? 4.6 : 5.4});
      }
    }
  }
  let n=0;
  for(const path of districtPaths){
    const city=downtown.includes(path), waterfront=path.id==="sd-harbor"||path.id==="sd-city-embarcadero"||path.id==="sd-strand";
    const canyon=path.id==="sd-foothills"||path.id==="sd-valley"||path.id==="sd-summit";
    for(const station of stations(path,city?16:waterfront?27:canyon?35:40,8)){
      for(const side of [-1,1]){
        n++;
        const verge = city ? 1.45 : canyon ? 7 + (n*11)%25 : 3 + n%7;
        const isPalm = (city || waterfront || path.id === "sd-island") && n%5 !== 0;
        const treePiece = isPalm ? palm : canyon ? hillTrees[n % hillTrees.length] : species[n % species.length];
        const tree = catalogPiece("scene-sd-tree-"+n, treePiece, [0,0,0], n*137.51%360,
          isPalm ? .84+(n%8)*.065 : .30+(n%7)*.047);
        // High palm crowns can shade the curb. Keep lower branches beyond the
        // carriageway and try a second planting pocket where two roads converge.
        const crown = isPalm && tree.size[1]*.60 > 4.5 ? .55 : Math.max(tree.size[0], tree.size[2]) / 2;
        const setback = Math.max(verge, crown + .46);
        for (const along of [0, -2.5, 2.5]) {
          const offset = side * (path.width/2 + setback);
          const x = station.x + station.dz*offset + station.dx*along;
          const z = station.z - station.dx*offset + station.dz*along;
          const near = nearestSanDiegoRoad(paths,x,z);
          if (near.distance < near.width/2 + crown + .45 || waterAt(x,z) ||
              reserved.some(site => clearance(site,x,z) < 1.25)) continue;
          tree.position = [x, station.y, z];
          planting.push(tree);
          break;
        }
      }
    }
    if(!city&&!waterfront)continue;
    for(const [i,s] of stations(path,46,27).entries()){
      const side=i%2?-1:1,offset=side*(path.width/2+1.7);
      const x=s.x+offset*s.dz,z=s.z-offset*s.dx;
      if(waterAt(x,z)||nearestSanDiegoRoad(paths,x,z).distance<path.width/2+1 || reserved.some(site=>clearance(site,x,z)<.6))continue;
      add("lighting","Street lamps and traffic signals",[catalogPiece(path.id+"-lamp-"+i,"harbor-lamp",[x,s.y+.08,z],Math.atan2(s.dz,-s.dx)*toDegrees+(side>0?0:180))]);
    }
  }
  for(const key of ["midway","plaza","civic","market","balboa"] as const) {
    const j=junctions[key];
    // Head mesh faces local -X. Perpendicular approaches have complementary timed phases.
    for(const [i,yaw] of [0,90,180,270].entries()){
      const a=yaw/toDegrees,dx=9.3*Math.cos(a)-8.5*Math.sin(a),dz=-9.3*Math.sin(a)-8.5*Math.cos(a);
      const x=j[0]+dx,z=j[2]+dz;
      if(waterAt(x,z)||reserved.some(s=>clearance(s,x,z)<.5))continue;
      const y=ground(x,z)+.05;
      const post=catalogPiece("sd-light-"+key+"-"+i+"-post","downtown-signal-post",[x,y,z],yaw+90);
      const head=catalogPiece("sd-light-"+key+"-"+i+"-head","downtown-signal-head",
        [x-1.14*Math.sin(a),y+6.22,z-1.14*Math.cos(a)],yaw);
      add("lighting","Street lamps and traffic signals",[post,head]);
    }
  }
  function terrainHeight(x:number,z:number,raw:number) {
    let height=raw;
    for(const site of terraces){
      const d=clearance(site,x,z);
      if(d>7)continue;
      const t=Math.min(1,d/7);
      height=(site.y-.20)*(1-t)+height*t;
    }
    // Exact elevation at excavation boundaries keeps the original banks and
    // the garage opening stitched to the surrounding terrain on steep sites.
    for(const site of rims){
      const t=Math.min(1,clearance(site,x,z)/14);
      height=site.y*(1-t)+height*t;
    }
    return height;
  }
  function settle(land: LayoutObject[], sidewalks: LayoutObject[], water: LayoutObject[]) {
    const surface = landSurvey(land);
    const levels = surface.footprint(aquariumSite.x,aquariumSite.z,aquariumSite.w,aquariumSite.d,aquariumSite.yaw);
    if (!levels) throw Error("The Birch Aquarium site needs surveyed ground.");
    add("scripps", "Scripps bluff and aquarium", [birchAquarium(levels)]);
    const campus = surface.footprint(geiselSite.x,geiselSite.z,geiselSite.w,geiselSite.d,geiselSite.yaw);
    if (!campus) throw Error("The Geisel Library site needs surveyed ground.");
    add("ucsd", "UC San Diego campus", [geiselLibrary(campus)]);
    const summit = paths.find(path => path.id === "sd-summit")!;
    const sites: Site[] = [];
    for (const [index, station] of stations(summit, 8, 6).entries()) {
      const plan = coastalHomes[sites.length];
      if (!plan) break;
      for (const side of index % 2 ? [1, -1] : [-1, 1]) {
        const lot = frontage(station, summit, side, plan.width, plan.depth, 10 + sites.length * 2);
        if (!space(lot, 4) || sites.some(s => Math.hypot(s.x-lot.x, s.z-lot.z) < 115)) continue;
        const levels = surface.footprint(lot.x, lot.z, lot.w, lot.d, lot.yaw);
        if (!levels || levels.high - levels.low > 3.8 || Math.abs(levels.high - station.y) > 5) continue;
        lot.y = levels.high - .025;
        const home = hillsideHome(plan, "sd-summit-home-" + sites.length, lot);
        const base = colliderBox(home.id + "-foundation", "building-footing", [lot.x, levels.low - .14, lot.z],
          [lot.w, lot.y - levels.low + .14, lot.d], "#b0a18d", lot.yaw);
        base.name = "Hillside retaining wall";
        add("summit-homes", "La Jolla hillside homes", [home, base]);
        sites.push(lot);
        reserved.push(lot);
        // Frame a terrace from its corners and leave a gap through the middle
        // for the downhill view. Trees take root on the actual garden slope.
        for (const [index, [u,v]] of [[-.62,.22], [.67,-.26], [-.25,-.88]].entries()) {
          const [x,z] = local(lot, lot.w*u, lot.d*v);
          const species = index === 1 ? "stage-tree-sycamore" : palm;
          const tree = catalogPiece("scene-sd-tree-garden-"+sites.length+"-"+index, species, [x,0,z],
            lot.yaw + index*113, index === 1 ? .45 : .97 + sites.length*.05);
          const near = nearestSanDiegoRoad(paths,x,z);
          const crown = species === palm ? .55 : Math.max(tree.size[0], tree.size[2])/2;
          if (waterAt(x,z) || near.distance < near.width/2+crown+.45 ||
              reserved.some(site => clearance(site,x,z) < (species === palm ? 1.6 : crown)) ||
              planting.some(other => Math.hypot(other.position[0]-x,other.position[2]-z) < 4)) continue;
          planting.push(tree);
        }
        break;
      }
    }
    const summitCanopy: LayoutObject[] = [];
    // Coastal scrub grows in pockets along the summit. Short cover keeps an
    // ocean view open where a second row of full-height trees would hide it.
    for (const [i, s] of stations(summit, 28, 12).entries()) {
      const side = i%4 < 2 ? 1 : -1;
      const edge = frontage(s, summit, side, 22+i%4*3.2, 5.8+i%3, 1.5+i%2*1.2);
      const y = surface(edge.x, edge.z);
      const nearest = nearestSanDiegoRoad(paths, edge.x, edge.z);
      if (y === undefined || waterAt(edge.x,edge.z) || nearest.distance <= nearest.width/2+1.5 ||
          reserved.some(site => clearance(site,edge.x,edge.z) < 1)) continue;
      const patch = colliderBox("sd-summit-verge-"+i, "scenic-grass-grid-light", [edge.x,y,edge.z],
        [edge.w,.31+i%3*.07,edge.d], ["#85975d","#8d995e","#778956"][i%3], edge.yaw, false);
      patch.name = "La Jolla coastal grasses";
      add("verges", "La Jolla roadside gardens", [patch]);
      if (i%2) continue;
      // A few mature, animated trees anchor the upper bank at bends among the
      // hillside homes. Use the same saved trunk slot a smaller shrub occupied.
      if (i%4===0) {
        const kind=i%8===0 ? "stage-tree-oak-1" : "stage-tree-sycamore";
        const tree=catalogPiece("scene-sd-tree-summit-canopy-"+i,kind,[0,0,0],i*67%360,1.03+i%3*.09);
        const crown=Math.max(tree.size[0],tree.size[2])/2;
        const options=[-1,1].flatMap(hand=>[crown+2,crown+6,crown+11].map(verge=>{
          const offset=hand*(summit.width/2+verge), x=s.x+s.dz*offset, z=s.z-s.dx*offset;
          return {x,z,h:surface(x,z)};
        })).filter(p=>p.h!==undefined).sort((a,b)=>b.h!-a.h!);
        const candidate=options.find(({x,z})=>{
          const road=nearestSanDiegoRoad(paths,x,z);
          return !waterAt(x,z) && road.distance>=road.width/2+crown+.5 &&
            reserved.every(site=>clearance(site,x,z)>crown+.4) &&
            planting.every(p=>Math.hypot(x-p.position[0],z-p.position[2])>crown*.66+1) &&
            summitCanopy.every(p=>Math.hypot(x-p.position[0],z-p.position[2])>36);
        });
        if (candidate) {
          tree.position=[candidate.x,0,candidate.z];
          tree.name=(kind==="stage-tree-oak-1" ? "Mature hillside oak" : "Mature hillside sycamore");
          planting.push(tree);
          summitCanopy.push(tree);
          continue;
        }
      }
      const [x,z] = local(edge,edge.w*.21,-edge.d*.30);
      const shrub = catalogPiece("scene-sd-tree-scrub-"+i, "stage-tree-juniper-1", [x,0,z], i*67%360);
      shrub.size = [2.1+i%5*.25, 1.25+i%3*.18, 1.9+i%4*.30];
      const c = Math.max(shrub.size[0],shrub.size[2])/2;
      const r = nearestSanDiegoRoad(paths,x,z);
      if (!waterAt(x,z) && r.distance >= r.width/2 + c + .46 &&
          reserved.every(site => clearance(site,x,z) > c) && planting.every(t => Math.hypot(x-t.position[0],z-t.position[2]) > 2))
        planting.push(shrub);
    }
    fitTorreyGrove(planting,paths,reserved,surface);
    for (const tree of planting) {
      const [x, , z] = tree.position;
      if (sites.some(site => clearance(site, x, z) < 1.5)) continue;
      const root = surface(x, z, authoredSurfaceHeight(sidewalks, x, z));
      if (root === undefined || root <= (authoredSurfaceHeight(water, x, z) ?? -Infinity)) continue;
      tree.position[1] = root - .03;
      add("planting", "Palm avenues and canyon stands", [tree]);
    }
    for (const {item, group, title, maxRelief} of parcels) {
      const [x, , z] = item.position, [width, , depth] = item.size;
      const levels = surface.footprint(x, z, width, depth, item.yaw);
      if (!levels || levels.high - levels.low > maxRelief) continue;
      const waterY = authoredSurfaceHeight(water, x, z) ?? -Infinity;
      if (levels.high <= waterY) continue;
      item.position[1] = levels.high - .03;
      const items = [item];
      if (levels.high - levels.low > .03) {
        const bottom = levels.low - .10;
        const base = colliderBox(item.id + "-foundation", "building-footing", [x, bottom, z],
          [width, item.position[1] - bottom, depth], "#968d81", item.yaw);
        base.name = "Terraced building foundation";
        items.push(base);
      }
      add(group, title, items);
      if (group !== "downtown") continue;
      const cafe = item.piece === "prefab-tricities-cafe";
      if (!cafe && item.piece !== "prefab-tricities-bookstore") continue;
      const site = {x, z, y: item.position[1], w: width, d: depth, yaw: item.yaw};
      const detail: LayoutObject[] = [];
      const prop = (piece: string, u: number, angle: number) => {
        const [px, pz] = local(site, width * .24 + u, depth / 2 + .87);
        const obj = catalogPiece(item.id + "-front-" + detail.length, piece, [px, 0, pz], item.yaw + angle);
        const radius = Math.hypot(obj.size[0], obj.size[2]) / 2;
        const road = nearestSanDiegoRoad(paths, px, pz);
        const level = surface(px, pz, authoredSurfaceHeight(sidewalks, px, pz));
        if (level === undefined || Math.abs(level - site.y) > .65 || road.distance < road.width/2 + 1.35 + radius ||
            reserved.some(other => clearance(other, px, pz) < radius) ||
            planting.some(tree => Math.hypot(tree.position[0]-px, tree.position[2]-pz) < radius + .38)) return false;
        obj.position[1] = level;
        detail.push(obj);
        return true;
      };
      if (cafe) {
        if (prop("harbor-table", 0, 0)) {
          const seat = detail[0].size[0] * 325.6 / 340;
          if (prop("harbor-chair", -seat, -90) && prop("harbor-chair", seat, 90))
            add("street-furniture", "Café terraces and newsstands", detail);
        }
      } else if (prop("harbor-news", 0, 0)) add("street-furniture", "Café terraces and newsstands", detail);
    }
  }
  return {objects,groups,cutouts,terrainHeight,settle};
}
